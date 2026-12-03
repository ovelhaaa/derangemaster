import { DEFAULT_PICKUP } from '../state/pickups';
import { LAB_LATENCY, readAligned } from '../audio/LatencyAlignment';
import {
  applyFullConfigToHandle,
  instantiateRangemasterWasm,
  RangemasterWasmModule,
  readConditioning,
  readDcOpFromPtr,
  readDiagnosticsFromPtr,
  readThermalState,
} from '../wasm/rangemasterWasm';
import { DspSlotConfig, PerformancePhase, PerformancePhases, SlotId, ablationToMask } from '../state/types';
import { NOMINAL_DEFAULT_CONFIG } from '../state/presets';

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean;
}
declare function registerProcessor(name: string, processorCtor: typeof AudioWorkletProcessor): void;
declare const sampleRate: number;

const MAX_QUANTUM = 1024;
const RING_SIZE = 65536;
const RING_MASK = RING_SIZE - 1;
const SCOPE_LEN = 512;
const WARMUP_SAMPLES = 16384;
const XFADE_SAMPLES = 256;
const BYPASS_XFADE_SAMPLES = 64;

function nowMicros(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now() * 1000.0;
  }
  return Date.now() * 1000.0;
}

const phaseNames: PerformancePhase[] = ['active', 'prepare', 'replay', 'catchUp', 'secondInstance', 'crossfadeMix', 'confirm', 'telemetry'];
function emptyPhases(): PerformancePhases {
  return Object.fromEntries(phaseNames.map(name => [name, { count: 0, totalUs: 0, maxUs: 0 }])) as PerformancePhases;
}

function cloneConfig(c: DspSlotConfig): DspSlotConfig {
  return { ...c, pickup: c.pickup ? { ...c.pickup } : undefined, gpAblation: { ...c.gpAblation } };
}

function pickupStructure(c: DspSlotConfig): string {
  const g={...(c.pickup ?? DEFAULT_PICKUP),volume:(c.pickup?.volume ?? 1)===0?0:(c.pickup?.volume ?? 1)===1?1:.5,tone:(c.pickup?.tone ?? 1)===0?0:1}; return JSON.stringify(g);
}
function isStructuralChange(a: DspSlotConfig, b: DspSlotConfig): boolean {
  const storage = b.storage;
  const activeStorage = storage && b.gpAblation.enableJunctionCaps &&
    (((storage.model & 1) !== 0 && storage.tfSeconds !== 0) || ((storage.model & 2) !== 0 && storage.trSeconds !== 0));
  return (
    pickupStructure(a)!==pickupStructure(b) ||
    (a.emitterCapUf ?? 47) !== (b.emitterCapUf ?? 47) ||
    ((a.bypassOhms ?? 0) === 0) !== ((b.bypassOhms ?? 0) === 0) ||
    (a.emitterBypassEnabled ?? true) !== (b.emitterBypassEnabled ?? true) ||
    a.engine !== b.engine ||
    a.transistorId !== b.transistorId ||
    JSON.stringify(a.customTransistor?.parameters) !== JSON.stringify(b.customTransistor?.parameters) ||
    a.oversampling !== b.oversampling ||
    a.rangeNf !== b.rangeNf ||
    JSON.stringify(a.junctions) !== JSON.stringify(b.junctions) ||
    JSON.stringify(a.storage) !== JSON.stringify(b.storage) ||
    (Boolean(activeStorage) && JSON.stringify(a.thermal) !== JSON.stringify(b.thermal)) ||
    ablationToMask(a.gpAblation) !== ablationToMask(b.gpAblation)
  );
}

function isCategoryAOnly(a: DspSlotConfig, b: DspSlotConfig): boolean {
  return (
    !isStructuralChange(a, b) &&
    JSON.stringify(a.pickup ?? DEFAULT_PICKUP)===JSON.stringify(b.pickup ?? DEFAULT_PICKUP) &&
    (a.bypassOhms ?? 0) === (b.bypassOhms ?? 0) &&
    a.optimizationPolicy === b.optimizationPolicy &&
    a.boost === b.boost &&
    a.potTaper === b.potTaper &&
    a.boostLinearApprox === b.boostLinearApprox &&
    a.biasTrim === b.biasTrim &&
    JSON.stringify(a.thermal) === JSON.stringify(b.thermal) &&
    a.supplyVolts === b.supplyVolts &&
    a.sourceOhms === b.sourceOhms &&
    a.loadOhms === b.loadOhms
  );
}

class RangemasterWorkletProcessor extends AudioWorkletProcessor {
  private M: RangemasterWasmModule | null = null;
  private ready = false;
  private capture = new Float32Array(Math.round(sampleRate * 5));
  private captureLength = 0;
  private capturePosition = 0;

  private hActive = 0;
  private hCand = 0;
  private inPtr = 0;
  private outActivePtr = 0;
  private outCandPtr = 0;
  private diagPtr = 0;
  private dcPtr = 0;
  private condPtr = 0;

  private inView: Float64Array | null = null;
  private outActiveView: Float64Array | null = null;
  private outCandView: Float64Array | null = null;

  private activeConfig: DspSlotConfig = cloneConfig(NOMINAL_DEFAULT_CONFIG);
  private candConfig: DspSlotConfig = cloneConfig(NOMINAL_DEFAULT_CONFIG);
  private pendingConfig: { config: DspSlotConfig; slot: SlotId; gain: number; id: number } | null = null;
  private state: 'IDLE' | 'REQUEST_PENDING' | 'PREPARE_CANDIDATE' | 'WARMUP' | 'CROSSFADE' | 'COMMIT' | 'REJECTED' = 'IDLE';
  private requestId = 0;
  private activeRequestId = 0;
  private candidateRequestId = 0;
  private historyTotal = 0;
  private warmupCursor = 0;
  private warmupEnd = 0;
  private warmupDeadline = 0;
  private budgetedReplay = false;
  private replayRestarted = false;
  private replayUs = 0;
  private replaySamples = 0;
  private warmPtr = 0;
  private warmOutPtr = 0;
  private warmView: Float64Array | null = null;
  private warmOutView: Float64Array | null = null;
  private validationHandle = 0;
  private physicalNextSample = 0;
  private physicalUpdateHz = 20;
  private researchPolicy = {microseconds:0,theta:1,slew:false,hz:20};
  private pendingResearch: typeof this.researchPolicy | null = null;
  private coalescedRequests = 0;
  private structuralTransitions = 0;
  private parametricApplications = 0;

  private activeSlot: SlotId = 'A';
  private candSlot: SlotId = 'A';
  private bypassed = false;
  private bypassMix = 0.0; // 0 = wet, 1 = dry

  private targetLevelMatchGain = 1.0;
  private currentLevelMatchGain = 1.0;
  private candLevelMatchGain = 1.0;
  private currentCandLevelMatchGain = 1.0;

  private activeLatency = 0.0;
  private candLatency = 0.0;

  // Fractional latency alignment rings (pre-allocated, zero-GC)
  private dryRing = new Float32Array(RING_SIZE);
  private dryWrite = 0;
  private activeDelayRing = new Float32Array(RING_SIZE);
  private activeDelayWrite = 0;
  private candDelayRing = new Float32Array(RING_SIZE);
  private candDelayWrite = 0;
  private warmupInputRing = new Float32Array(RING_SIZE);
  private warmupWrite = 0;

  // Crossfade state for Category C & A/B switches
  private xfadeActive = false;
  private xfadePos = 0;

  // Scope ring (pre-allocated)
  private scopeInRing = new Float32Array(SCOPE_LEN);
  private scopeOutRing = new Float32Array(SCOPE_LEN);
  private scopeWrite = 0;
  private scopeInSnap = new Array<number>(SCOPE_LEN).fill(0);
  private scopeOutSnap = new Array<number>(SCOPE_LEN).fill(0);

  // Telemetry accumulators
  private samplesSinceTelemetry = 0;
  private telemetryIntervalSamples = 4096;
  private blockPeakIn = 0.0;
  private blockSqIn = 0.0;
  private circuitPeak = 0;
  private circuitSq = 0;
  private blockPeakOut = 0.0;
  private blockSqOut = 0.0;
  private blockCountStats = 0;
  private phases = emptyPhases();
  private phaseTiming = false;
  private telemetryDetail: 'off' | 'summary' | 'electrical' | 'full' = 'full';
  private timingRing = new Float64Array(4096);
  private timingCount = 0;
  private timingWrite = 0;
  private timingHistogram = new Uint32Array(1024); // 100 us bins; final bin is overflow
  private wholeRunUs = 0;
  private wholeRunMaxUs = 0;
  private clockResolutionUs = Infinity;
  private previousClock = 0;
  private procUsSum = 0.0;
  private procUsMax = 0.0;
  private deadlineOverruns = 0;
  private lastError: string | null = null;

  constructor() {
    super();
    this.telemetryIntervalSamples = Math.max(2048, Math.round(sampleRate * 0.08));
    this.port.onmessage = (ev: MessageEvent) => {
      this.handleMessage(ev.data);
    };
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = msg?.type;
    if (type === 'init-wasm') {
      const wasmBinary = msg.wasmBinary as ArrayBuffer;
      const initialConfig = (msg.config as DspSlotConfig) || NOMINAL_DEFAULT_CONFIG;
      const initialSlot = (msg.slot as SlotId) || 'A';
      void this.initWasm(wasmBinary, initialConfig, initialSlot);
      return;
    }
    if (!this.ready || !this.M) {
      return;
    }
    if (type === 'research-integration') {
      const us=Number(msg.microseconds),theta=Number(msg.theta),hz=Number(msg.hz);
      if(Number.isFinite(us)&&us>=0&&us<=1000&&Number.isFinite(theta)&&theta>=.5&&theta<=1&&[20,30,60,100].includes(hz))
        this.pendingResearch={microseconds:us,theta,slew:msg.slew===true,hz};
      else this.port.postMessage({type:'research-rejected',reason:'Invalid research integration policy; retained the valid policy.'});
      return;
    }
    if (type === 'set-transition-policy') {
      if (!this.xfadeActive && this.state !== 'WARMUP') this.budgetedReplay = msg.policy === 'budgeted';
      return;
    }
    if (type === 'performance-instrumentation') {
      this.phaseTiming = msg.phases === true;
      if (msg.detail === 'off' || msg.detail === 'summary' || msg.detail === 'electrical' || msg.detail === 'full')
        this.telemetryDetail = msg.detail;
      return;
    }
    if (type === 'reset-performance-metrics') {
      this.phases = emptyPhases();
      this.timingRing.fill(0);this.timingHistogram.fill(0);this.timingCount=0;this.timingWrite=0;
      this.wholeRunUs=0;this.wholeRunMaxUs=0;this.deadlineOverruns=0;
      this.procUsSum=0;this.procUsMax=0;this.blockCountStats=0;
      return;
    }
    if (type === 'cancel-capture') {
      this.captureLength = 0; this.capturePosition = 0;
    } else if (type === 'capture-reference') {
      this.captureLength = Math.min(this.capture.length, Math.round(sampleRate * Math.max(3, Math.min(5, Number(msg.seconds) || 4))));
      this.capturePosition = 0;
    } else if (type === 'set-config') {
      const cfg = msg.config as DspSlotConfig;
      const slot = (msg.slot as SlotId) || this.activeSlot;
      const matchGain = typeof msg.levelMatchGain === 'number' && Number.isFinite(msg.levelMatchGain)
        ? msg.levelMatchGain
        : 1.0;
      const id = Number(msg.requestId);
      if (!Number.isSafeInteger(id) || id <= this.requestId) return;
      this.requestId = id;
      // The validation-only handle is unprepared (48 kHz default); include the
      // actual browser rate before allowing a request to replace pending work.
      if (sampleRate * cfg.oversampling > 2000000) {
        this.rejectUpdate('oversampling exceeds the core internal sample-rate limit at this browser rate', id);
        return;
      }
      const checked = applyFullConfigToHandle(this.M, this.validationHandle, cfg);
      if (!checked.ok || !Number.isFinite(matchGain) || matchGain < 0.01 || matchGain > 100) {
        this.rejectUpdate(checked.error || 'Invalid match gain', id);
        return;
      }
      if (this.pendingConfig) ++this.coalescedRequests;
      this.pendingConfig = { config: cloneConfig(cfg), slot, gain: matchGain, id };
      if (this.state === 'IDLE' || this.state === 'REJECTED') this.state = 'REQUEST_PENDING';
    } else if (type === 'set-bypass') {
      this.bypassed = Boolean(msg.bypassed);
    } else if (type === 'set-level-match') {
      const gainA = Number(msg.gainA ?? msg.gain), gainB = Number(msg.gainB ?? msg.gain);
      if ([gainA, gainB].every(g => Number.isFinite(g) && g >= 0.01 && g <= 100.0)) {
        const gain = (slot: SlotId) => slot === 'A' ? gainA : gainB;
        this.targetLevelMatchGain = gain(this.activeSlot);
        this.candLevelMatchGain = gain(this.candSlot);
        if (this.pendingConfig) this.pendingConfig.gain = gain(this.pendingConfig.slot);
      }
    } else if (type === 'reset-diagnostics') {
      this.M._rangemaster_reset_diagnostics(this.hActive);
      this.procUsSum = 0;
      this.procUsMax = 0;
      this.blockCountStats = 0;
      this.deadlineOverruns = 0;
    } else if (type === 'reset-circuit') {
      this.M._rangemaster_reset(this.hActive);
    }
  }

  private async initWasm(wasmBinary: ArrayBuffer, initialConfig: DspSlotConfig, slot: SlotId): Promise<void> {
    try {
      const M = await instantiateRangemasterWasm(wasmBinary);
      const hA = M._rangemaster_create();
      const hB = M._rangemaster_create();
      if (!hA || !hB) {
        throw new Error('Failed to create WASM RangemasterHandle');
      }

      // Use RealTime solver profile in browser AudioWorklet
      M._rangemaster_set_solver_profile(hA, 0);
      M._rangemaster_set_solver_profile(hB, 0);

      const resA = applyFullConfigToHandle(M, hA, initialConfig);
      const resB = applyFullConfigToHandle(M, hB, initialConfig);
      if (!resA.ok || !resB.ok) {
        throw new Error(resA.error || resB.error || 'Initial config rejected');
      }
      if (M._rangemaster_prepare(hA, sampleRate, MAX_QUANTUM) !== 1 ||
          M._rangemaster_prepare(hB, sampleRate, MAX_QUANTUM) !== 1) {
        throw new Error('Failed to prepare WASM RangemasterEngine');
      }

      const inPtr = M._malloc(MAX_QUANTUM * 8);
      const outActivePtr = M._malloc(MAX_QUANTUM * 8);
      const outCandPtr = M._malloc(MAX_QUANTUM * 8);
      const diagPtr = M._malloc(256);
      const dcPtr = M._malloc(128);
      const condPtr = M._malloc(32);

      this.validationHandle = M._rangemaster_create();
      this.warmPtr = M._malloc(MAX_QUANTUM * 2 * 8);
      this.warmOutPtr = M._malloc(MAX_QUANTUM * 2 * 8);
      if (![hA, hB, inPtr, outActivePtr, outCandPtr, diagPtr, dcPtr, condPtr, this.validationHandle, this.warmPtr, this.warmOutPtr].every(Boolean)) {
        throw new Error('WASM allocation failed');
      }
      this.warmView = new Float64Array(M.HEAPF64.buffer, this.warmPtr, MAX_QUANTUM * 2);
      this.warmOutView = new Float64Array(M.HEAPF64.buffer, this.warmOutPtr, MAX_QUANTUM * 2);
      this.M = M;
      this.hActive = hA;
      this.hCand = hB;
      this.inPtr = inPtr;
      this.outActivePtr = outActivePtr;
      this.outCandPtr = outCandPtr;
      this.diagPtr = diagPtr;
      this.dcPtr = dcPtr;
      this.condPtr = condPtr;

      this.inView = new Float64Array(M.HEAPF64.buffer, inPtr, MAX_QUANTUM);
      this.outActiveView = new Float64Array(M.HEAPF64.buffer, outActivePtr, MAX_QUANTUM);
      this.outCandView = new Float64Array(M.HEAPF64.buffer, outCandPtr, MAX_QUANTUM);

      this.activeConfig = cloneConfig(initialConfig);
      this.candConfig = cloneConfig(initialConfig);
      this.activeSlot = slot;
      this.activeLatency = M._rangemaster_get_latency_samples(hA);
      this.candLatency = this.activeLatency;
      this.ready = true;
      this.lastError = null;

      this.port.postMessage({
        type: 'wasm-ready',
        sampleRate,
        latencySamples: LAB_LATENCY,
        internalLatencySamples: this.activeLatency,
        transitionState: this.state,
        requestedId: this.requestId, activeRequestId: this.activeRequestId, candidateRequestId: this.candidateRequestId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.port.postMessage({ type: 'wasm-error', error: msg });
    }
  }

  private acknowledge(kind: string, id: number): void {
    this.port.postMessage({ type: 'config-applied', kind, requestId: id,
      activeConfig: cloneConfig(this.activeConfig), activeSlot: this.activeSlot });
  }

  // Called only at the beginning of a quantum. Message handlers only validate/coalesce.
  private advanceBoundary(n: number): void {
    if (!this.M) return;
    if(this.pendingResearch && !this.xfadeActive && !['WARMUP','PREPARE_CANDIDATE','COMMIT'].includes(this.state)) {
      const p=this.pendingResearch,previous=this.researchPolicy;this.pendingResearch=null;
      // Preflight the inaudible handle first. A failed active transaction leaves
      // active physical/history state intact; restore only the inactive policy.
      const candidateOk=this.M._rangemaster_set_research_integration(this.hCand,1,p.microseconds,p.theta)===1;
      const activeOk=candidateOk && this.M._rangemaster_set_research_integration(this.hActive,1,p.microseconds,p.theta)===1;
      if(activeOk) {
        this.researchPolicy=p;this.physicalUpdateHz=p.hz;
        this.port.postMessage({type:'research-applied',policy:p});
      } else {
        if(candidateOk)this.M._rangemaster_set_research_integration(this.hCand,1,previous.microseconds,previous.theta);
        this.port.postMessage({type:'research-rejected',reason:'Research matrix policy rejected; retained the active policy.'});
      }
    }
    if (this.state === 'COMMIT') {
      const start = this.phaseStart();
      this.finishCrossfade();
      this.phaseEnd('confirm', start);
    }
    if (this.budgetedReplay && this.state === 'WARMUP' && this.pendingConfig && !this.replayRestarted) {
      // Discard at most one superseded candidate before letting a validated request finish.
      this.replayRestarted = true;
      this.state = 'REQUEST_PENDING';
      ++this.coalescedRequests;
    }
    if ((this.state === 'IDLE' || this.state === 'REQUEST_PENDING' || this.state === 'REJECTED') && this.pendingConfig) {
      let p = this.pendingConfig;
      const target=p;
      // A queued physical ramp must not throttle the independent digital gains.
      // Keep the currently applied physical circuit and the pending final ID.
      if(this.researchPolicy.slew && p.slot===this.activeSlot && !isStructuralChange(this.activeConfig,p.config) &&
         (p.config.inputVolts!==this.activeConfig.inputVolts || p.config.outputRefVolts!==this.activeConfig.outputRefVolts || p.config.outputTrimDb!==this.activeConfig.outputTrimDb)) {
        const digitalConfig={...this.activeConfig,inputVolts:p.config.inputVolts,outputRefVolts:p.config.outputRefVolts,outputTrimDb:p.config.outputTrimDb};
        const result=applyFullConfigToHandle(this.M,this.hActive,digitalConfig);
        if(!result.ok){this.pendingConfig=null;this.rejectUpdate(result.error || 'Digital gain update failed',p.id);return;}
        this.activeConfig=digitalConfig;this.targetLevelMatchGain=p.gain;
      }
      let rampPending=false;
      if(this.researchPolicy.slew && p.slot===this.activeSlot && !isStructuralChange(this.activeConfig,p.config)) {
        const current=this.activeConfig.bypassOhms ?? 0,wanted=p.config.bypassOhms ?? 0;
        const maxStep=3*1000/this.physicalUpdateHz; // 3 ohm/ms, bounded updates
        if(Math.abs(wanted-current)>maxStep) {
          p={...p,config:{...p.config,bypassOhms:current+Math.sign(wanted-current)*maxStep}};
          rampPending=true;
        }
      }
      const digital = isCategoryAOnly(this.activeConfig, p.config);
      if (!digital && this.historyTotal < this.physicalNextSample) return;
      this.pendingConfig = null;
      this.state = 'PREPARE_CANDIDATE';
      if (!digital) this.physicalNextSample = this.historyTotal + Math.round(sampleRate / this.physicalUpdateHz);
      if (JSON.stringify(p.config) === JSON.stringify(this.activeConfig) ||
          (p.slot === this.activeSlot && !isStructuralChange(this.activeConfig, p.config))) {
        const result = applyFullConfigToHandle(this.M, this.hActive, p.config);
        if (!result.ok) { this.rejectUpdate(result.error || 'Update failed', p.id); return; }
        this.activeConfig = cloneConfig(p.config);
        if (!digital) ++this.parametricApplications;
        this.activeSlot = p.slot;
        if(!rampPending)this.activeRequestId = p.id;
        this.targetLevelMatchGain = p.gain;
        if(rampPending)this.pendingConfig=target;
        this.state = this.pendingConfig ? 'REQUEST_PENDING' : 'IDLE';
        if (!rampPending) {
          this.replayRestarted = false;
          this.acknowledge(digital ? 'digital' : 'physical', p.id);
        }
        return;
      }
      const start = this.phaseStart();
      const result = applyFullConfigToHandle(this.M, this.hCand, p.config);
      const prepared = result.ok && this.M._rangemaster_reset(this.hCand) === 1;
      this.phaseEnd('prepare', start);
      if (!prepared) {
        this.replayRestarted = false;
        this.rejectUpdate(result.error || 'Candidate reset failed', p.id); return;
      }
      if (p.config.customTransistor) this.M._rangemaster_reset_diagnostics(this.hCand);
      this.candConfig = cloneConfig(p.config);
      this.candSlot = p.slot;
      this.candidateRequestId = p.id;
      this.candLevelMatchGain = p.gain;
      this.currentCandLevelMatchGain = p.gain;
      this.candLatency = this.M._rangemaster_get_latency_samples(this.hCand);
      this.warmupEnd = this.historyTotal;
      this.warmupCursor = Math.max(0, this.warmupEnd - WARMUP_SAMPLES);
      this.warmupDeadline = this.historyTotal + Math.round(sampleRate * 2);
      this.replayUs = this.replaySamples = 0;
      this.candDelayRing.fill(0); // inactive candidate only; fully populated before fade
      this.candDelayWrite = 0;
      this.state = 'WARMUP';
      ++this.structuralTransitions;
      this.port.postMessage({ type: 'transition-start', requestId: p.id });
    }
    if (!this.budgetedReplay && this.state === 'WARMUP')
      this.replayHistory(n + Math.ceil(n / 4), this.historyTotal);
  }

  private replayHistory(limit: number, end: number): void {
    if (!this.M || !this.warmView || !this.warmOutView) return;
    const start = this.phaseTiming || this.budgetedReplay ? nowMicros() : 0;
    const count = Math.min(limit, end - this.warmupCursor);
    if (count > 0) {
      const phase = this.warmupCursor < this.warmupEnd ? 'replay' : 'catchUp';
      for (let i = 0; i < count; ++i) this.warmView[i] = this.warmupInputRing[(this.warmupCursor + i) & RING_MASK];
      for (let off = 0; off < count; off += MAX_QUANTUM) {
        this.M._rangemaster_process_f64(this.hCand, this.warmPtr + off * 8, this.warmOutPtr + off * 8, Math.min(MAX_QUANTUM, count - off));
      }
      for (let i = 0; i < count; ++i) {
        this.candDelayRing[this.candDelayWrite] = this.warmOutView[i];
        this.candDelayWrite = (this.candDelayWrite + 1) & RING_MASK;
      }
      this.warmupCursor += count;
      if (this.budgetedReplay) {
        this.replayUs += Math.max(0, nowMicros() - start);
        this.replaySamples += count;
      }
      this.phaseEnd(phase, start);
    }
    if (this.warmupCursor !== end) return;
    if (this.candConfig.customTransistor) {
      this.M._rangemaster_get_diagnostics(this.hCand, this.diagPtr);
      const offset = this.diagPtr >>> 2;
      const d = this.M.HEAPU32;
      // u64 convergenceFailures and nonFiniteEvents in the diagnostics ABI.
      if (d[offset + 18] || d[offset + 19] || d[offset + 20] || d[offset + 21]) {
        this.rejectWarmup('Custom transistor rejected during candidate replay');
        return;
      }
    }
    this.state = 'CROSSFADE'; this.xfadeActive = true; this.xfadePos = 0;
  }

  private rejectWarmup(reason: string): void {
    this.state = 'IDLE';
    this.replayRestarted = false;
    this.rejectUpdate(reason, this.candidateRequestId);
    if (this.pendingConfig) this.state = 'REQUEST_PENDING';
  }

  private replayWithinBudget(n: number, callbackStart: number): void {
    if (this.historyTotal >= this.warmupDeadline || this.historyTotal - this.warmupCursor > RING_SIZE) {
      this.rejectWarmup('Candidate replay could not catch up within the experimental audio budget');
      return;
    }
    const targetUs = .8 * n * 1e6 / sampleRate;
    const spareUs = Math.max(0, targetUs - Math.max(0, nowMicros() - callbackStart));
    const estimatedUs = this.replaySamples >= n * 8 && this.replayUs > 0 ? this.replayUs / this.replaySamples : targetUs / n;
    // Bounds allow catch-up while containing clock outliers and guaranteeing that
    // both replay scratch buffers cover every request.
    this.replayHistory(Math.min(2 * n, Math.floor(spareUs / estimatedUs)), this.historyTotal);
  }

  private phaseStart(): number {
    return this.phaseTiming ? nowMicros() : 0;
  }

  private phaseEnd(phase: PerformancePhase, start: number): void {
    if (!this.phaseTiming) return;
    const elapsed = Math.max(0, nowMicros() - start);
    const values = this.phases[phase];
    ++values.count;
    values.totalUs += elapsed;
    values.maxUs = Math.max(values.maxUs, elapsed);
  }

  private rejectUpdate(reason: string, id: number): void {
    this.lastError = reason;
    if (!this.xfadeActive && this.state !== 'WARMUP') this.state = 'REJECTED';
    this.port.postMessage({ type: 'param-rejected', requestId: id, reason,
      activeConfig: cloneConfig(this.activeConfig), activeSlot: this.activeSlot });
  }

  private readDelayed(ring: Float32Array, writeIdx: number, delaySamples: number): number {
    return readAligned(ring, writeIdx, delaySamples);
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const outL = out[0];
    const n = outL.length;

    const inGroup = inputs[0];
    const inL = inGroup && inGroup.length > 0 ? inGroup[0] : null;
    const inR = inGroup && inGroup.length > 1 ? inGroup[1] : null;

    if (!this.ready || !this.M || !this.inView || !this.outActiveView || !this.outCandView || n > MAX_QUANTUM) {
      for (let i = 0; i < n; ++i) {
        const s = inL ? inL[i] : 0.0;
        outL[i] = Number.isFinite(s) ? s : 0.0;
      }
      for (let ch = 1; ch < out.length; ++ch) {
        out[ch].set(outL);
      }
      return true;
    }

    const t0 = nowMicros();
    this.advanceBoundary(n);
    const M = this.M;

    // 1. Mix mono/stereo input safely & populate warmup/dry rings
    for (let i = 0; i < n; ++i) {
      let s = 0.0;
      if (inL && inR) {
        s = 0.5 * (inL[i] + inR[i]);
      } else if (inL) {
        s = inL[i];
      }
      if (!Number.isFinite(s)) {
        s = 0.0;
      }
      this.inView[i] = s;
      if (this.captureLength && this.capturePosition < this.captureLength) this.capture[this.capturePosition++] = s;
      this.warmupInputRing[this.warmupWrite] = s;
      this.warmupWrite = (this.warmupWrite + 1) & RING_MASK;
      ++this.historyTotal;
      this.dryRing[this.dryWrite] = s;
      this.dryWrite = (this.dryWrite + 1) & RING_MASK;

      const absS = Math.abs(s);
      if (absS > this.blockPeakIn) this.blockPeakIn = absS;
      this.blockSqIn += s * s;
    }

    // 2. Process active WASM circuit (and candidate if crossfading)
    const activeStart = this.phaseStart();
    M._rangemaster_process_f64(this.hActive, this.inPtr, this.outActivePtr, n);
    this.phaseEnd('active', activeStart);
    if (this.xfadeActive) {
      const start = this.phaseStart();
      M._rangemaster_process_f64(this.hCand, this.inPtr, this.outCandPtr, n);
      this.phaseEnd('secondInstance', start);
    }
    const fading = this.xfadeActive;
    const mixStart = fading ? this.phaseStart() : 0;
    const collectScope = this.telemetryDetail === 'full';

    // 3. Latency alignment, crossfade, level match, bypass crossfade & scope ring
    const targetBypass = this.bypassed ? 1.0 : 0.0;
    const bypassStep = 1.0 / BYPASS_XFADE_SAMPLES;
    const maxLat = LAB_LATENCY;
    const extraActiveDelay = Math.max(0.0, maxLat - this.activeLatency);
    const extraCandDelay = Math.max(0.0, maxLat - this.candLatency);

    for (let i = 0; i < n; ++i) {
      this.currentLevelMatchGain += 0.01 * (this.targetLevelMatchGain - this.currentLevelMatchGain);
      this.currentCandLevelMatchGain += 0.01 * (this.candLevelMatchGain - this.currentCandLevelMatchGain);
      const wetActRaw = this.outActiveView[i];
      this.circuitPeak = Math.max(this.circuitPeak, Math.abs(wetActRaw)); this.circuitSq += wetActRaw * wetActRaw;
      this.activeDelayRing[this.activeDelayWrite] = wetActRaw;
      this.activeDelayWrite = (this.activeDelayWrite + 1) & RING_MASK;

      let wetSample = wetActRaw;
      if (this.xfadeActive) {
        const wetCandRaw = this.outCandView[i];
        this.candDelayRing[this.candDelayWrite] = wetCandRaw;
        this.candDelayWrite = (this.candDelayWrite + 1) & RING_MASK;

        const aAligned = this.readDelayed(this.activeDelayRing, this.activeDelayWrite, extraActiveDelay) *
          this.currentLevelMatchGain;
        const cAligned = this.readDelayed(this.candDelayRing, this.candDelayWrite, extraCandDelay) *
          this.currentCandLevelMatchGain;

        const t = Math.min(1.0, this.xfadePos / XFADE_SAMPLES);
        const wCand = 0.5 * (1.0 - Math.cos(Math.PI * t));
        wetSample = (1.0 - wCand) * aAligned + wCand * cAligned;
        ++this.xfadePos;
        if (this.xfadePos >= XFADE_SAMPLES) {
          this.state = 'COMMIT';
        }
      } else {
        wetSample = this.readDelayed(this.activeDelayRing, this.activeDelayWrite, extraActiveDelay) * this.currentLevelMatchGain;
      }

      if (this.bypassMix < targetBypass) {
        this.bypassMix = Math.min(targetBypass, this.bypassMix + bypassStep);
      } else if (this.bypassMix > targetBypass) {
        this.bypassMix = Math.max(targetBypass, this.bypassMix - bypassStep);
      }

      const dryReadBase = (this.dryWrite - (n - 1 - i) + RING_SIZE * 2) & RING_MASK;
      const dryAligned = this.readDelayed(this.dryRing, dryReadBase, LAB_LATENCY);
      const outSample = (1.0 - this.bypassMix) * wetSample + this.bypassMix * dryAligned;
      outL[i] = Number.isFinite(outSample) ? outSample : 0.0;

      const absOut = Math.abs(wetSample);
      if (absOut > this.blockPeakOut) this.blockPeakOut = absOut;
      this.blockSqOut += wetSample * wetSample;

      if (collectScope) {
        this.scopeInRing[this.scopeWrite] = this.inView[i];
        this.scopeOutRing[this.scopeWrite] = wetSample;
        this.scopeWrite = (this.scopeWrite + 1) & (SCOPE_LEN - 1);
      }
    }

    for (let ch = 1; ch < out.length; ++ch) {
      out[ch].set(outL);
    }

    if (fading) this.phaseEnd('crossfadeMix', mixStart);
    // The active output and its history are ready before the experimental
    // scheduler uses the remaining callback budget.
    if (this.budgetedReplay && this.state === 'WARMUP') this.replayWithinBudget(n, t0);

    if (this.captureLength && this.capturePosition >= this.captureLength) {
      const samples = this.capture.slice(0, this.captureLength);
      this.captureLength = 0;
      this.port.postMessage({ type: 'capture-complete', samples }, [samples.buffer]);
    }
    // 4. Timing & periodic telemetry
    const quantumBudgetUs = (n / sampleRate) * 1e6;
    this.samplesSinceTelemetry += n;
    if (this.samplesSinceTelemetry >= this.telemetryIntervalSamples) {
      if (this.telemetryDetail !== 'off') {
        const start = this.phaseStart();
        this.emitTelemetry(quantumBudgetUs);
        this.phaseEnd('telemetry', start);
      } else {
        this.resetTelemetryWindow();
      }
    }

    const elapsedUs = Math.max(0.0, nowMicros() - t0);
    this.timingRing[this.timingWrite++ & 4095] = elapsedUs;
    ++this.timingCount;
    ++this.timingHistogram[Math.min(1023, Math.floor(elapsedUs / 100))];
    this.wholeRunUs += elapsedUs;
    this.wholeRunMaxUs = Math.max(this.wholeRunMaxUs, elapsedUs);
    const clockNow = nowMicros();
    const delta = clockNow - this.previousClock;
    if (delta > 0) this.clockResolutionUs = Math.min(this.clockResolutionUs, delta);
    if (elapsedUs > 0) this.clockResolutionUs = Math.min(this.clockResolutionUs, elapsedUs);
    this.previousClock = clockNow;
    this.procUsSum += elapsedUs;
    if (elapsedUs > this.procUsMax) this.procUsMax = elapsedUs;
    ++this.blockCountStats;
    if (elapsedUs > quantumBudgetUs) {
      ++this.deadlineOverruns;
    }

    return true;
  }

  private finishCrossfade(): void {
    const tmpH = this.hActive;
    this.hActive = this.hCand;
    this.hCand = tmpH;

    this.activeConfig = cloneConfig(this.candConfig);
    this.activeSlot = this.candSlot;
    this.activeLatency = this.candLatency;
    this.targetLevelMatchGain = this.candLevelMatchGain;
    this.currentLevelMatchGain = this.currentCandLevelMatchGain;
    this.xfadeActive = false;
    this.xfadePos = 0;

    const ring = this.activeDelayRing;
    this.activeDelayRing = this.candDelayRing;
    this.candDelayRing = ring;
    this.activeDelayWrite = this.candDelayWrite;
    this.activeRequestId = this.candidateRequestId;
    this.replayRestarted = false;
    this.state = this.pendingConfig ? 'REQUEST_PENDING' : 'IDLE';
    this.acknowledge('transition-complete', this.activeRequestId);
  }

  private emitTelemetry(quantumBudgetUs: number): void {
    if (!this.M) return;
    const M = this.M;
    M._rangemaster_get_diagnostics(this.hActive, this.diagPtr);
    M._rangemaster_get_dc_operating_point(this.hActive, this.dcPtr);

    const diag = readDiagnosticsFromPtr(M, this.diagPtr);
    const dcOp = readDcOpFromPtr(M, this.dcPtr);
    const electrical = this.telemetryDetail === 'electrical' || this.telemetryDetail === 'full';
    const full = this.telemetryDetail === 'full';
    const thermalState = electrical ? readThermalState(M, this.hActive, this.dcPtr) : undefined;
    const junctionState = full && this.activeConfig.junctions &&
      M._rangemaster_get_junction_state(this.hActive, this.diagPtr, 15) === 1
      ? Array.from(new Float64Array(M.HEAPF64.buffer, this.diagPtr, 15)) : undefined;
    const storageProbe = full && this.activeConfig.storage &&
      M._rangemaster_get_storage_probe(this.hActive, this.diagPtr, 19) === 1
      ? Array.from(new Float64Array(M.HEAPF64.buffer, this.diagPtr, 19)) : undefined;
    const capCount = electrical ? M._rangemaster_get_dynamic_state(this.hActive, this.diagPtr, 18) : undefined;
    const dynamicState = electrical ? Array.from(new Float64Array(M.HEAPF64.buffer, this.diagPtr, 18)) : undefined;
    if (electrical) M._rangemaster_get_source_probe(this.hActive, this.diagPtr, 3);
    const sourceProbe = electrical ? Array.from(new Float64Array(M.HEAPF64.buffer, this.diagPtr, 3)) : undefined;
    const cond = readConditioning(M, this.hActive, this.condPtr);

    const timings = Array.from(this.timingRing.subarray(0, Math.min(this.timingCount, 4096))).sort((a,b) => a-b);
    const percentile = (p: number) => timings[Math.min(timings.length - 1, Math.floor(p * timings.length))] || 0;
    const wholePercentile = (p: number) => {
      const target = Math.ceil(p * this.timingCount);
      let cumulative = 0;
      for (let i = 0; i < this.timingHistogram.length; ++i) {
        cumulative += this.timingHistogram[i]; if (cumulative >= target) return i * 100;
      }
      return 102300;
    };
    const nSamples = Math.max(1, this.samplesSinceTelemetry);
    for (let i = 0; full && i < SCOPE_LEN; ++i) {
      const idx = (this.scopeWrite + i) & (SCOPE_LEN - 1);
      this.scopeInSnap[i] = this.scopeInRing[idx];
      this.scopeOutSnap[i] = this.scopeOutRing[idx];
    }

    this.port.postMessage({
      type: 'telemetry',
      telemetry: {
        sampleRate,
        internalSampleRate: M._rangemaster_get_internal_sample_rate(this.hActive),
        latencySamples: LAB_LATENCY,
        internalLatencySamples: this.activeLatency,
        transitionState: this.state,
        transitionPolicy: this.budgetedReplay ? 'budgeted' : 'fixed',
        requestedId: this.requestId, activeRequestId: this.activeRequestId, candidateRequestId: this.candidateRequestId,
        matrixRebuildCount: M._rangemaster_get_matrix_rebuild_count(this.hActive),
        physicalRequestedOhms: this.pendingConfig?.config.bypassOhms ?? ((this.state==='WARMUP'||this.xfadeActive||this.state==='COMMIT')?this.candConfig.bypassOhms:this.activeConfig.bypassOhms) ?? 0,
        physicalAppliedOhms: this.activeConfig.bypassOhms ?? 0,
        researchPolicy: this.researchPolicy,
        integrationEvents: M._rangemaster_get_research_events?.(this.hActive) ?? 0,
        alternativeMatrixBuilds: M._rangemaster_get_research_matrix_builds?.(this.hActive) ?? 0,
        dampingSamples: M._rangemaster_get_research_damping_samples?.(this.hActive) ?? 0,
        coalescedRequests: this.coalescedRequests, structuralTransitions: this.structuralTransitions,
        parametricApplications: this.parametricApplications,
        activeSlot: this.activeSlot,
        bypassed: this.bypassed,
        switching: this.state !== 'IDLE' && this.state !== 'REJECTED',
        inPeak: this.blockPeakIn,
        inRms: Math.sqrt(this.blockSqIn / nSamples),
        circuitPeak: this.circuitPeak, circuitRms: Math.sqrt(this.circuitSq / nSamples),
        outPeak: this.blockPeakOut,
        outRms: Math.sqrt(this.blockSqOut / nSamples),
        clipped: this.blockPeakOut > 1.0,
        clock: typeof performance !== 'undefined' ? 'performance.now' : 'Date.now',
        observedClockStepUs: Number.isFinite(this.clockResolutionUs) ? this.clockResolutionUs : null,
        performancePhases: this.phaseTiming ? this.phases : undefined,
        callbackCount: this.timingCount,
        wholeRunMeanUs: this.wholeRunUs / Math.max(1, this.timingCount),
        wholeRunMaxUs: this.wholeRunMaxUs,
        wholeRunP50Us: wholePercentile(.5), wholeRunP95Us: wholePercentile(.95), wholeRunP99Us: wholePercentile(.99), wholeRunP999Us: wholePercentile(.999),
        histogramBinUs: 100, histogramOverflowUs: 102300,
        wasmMemoryBytes: M.HEAPU8.byteLength,
        processP95Us: percentile(0.95), processP99Us: percentile(0.99), processP999Us: percentile(0.999),
        timingWindow: timings.length,
        processTimeMeanUs: this.blockCountStats > 0 ? this.procUsSum / this.blockCountStats : 0.0,
        processTimeMaxUs: this.procUsMax,
        quantumBudgetUs,
        deadlineOverruns: this.deadlineOverruns,
        dynamicState, capCount, sourceProbe,
        dcOp,
        thermalState,
        junctionState,
        storageProbe,
        diag,
        cond,
        scopeInput: full ? this.scopeInSnap : [],
        scopeOutput: full ? this.scopeOutSnap : [],
        lastError: this.lastError,
      },
    });

    this.resetTelemetryWindow();
  }

  private resetTelemetryWindow(): void {
    this.samplesSinceTelemetry = 0;
    this.blockPeakIn = 0.0;
    this.blockSqIn = 0.0;
    this.circuitPeak = 0; this.circuitSq = 0;
    this.blockPeakOut = 0.0;
    this.blockSqOut = 0.0;
    this.procUsSum = 0.0;
    this.procUsMax = 0.0;
    this.blockCountStats = 0;
  }
}

registerProcessor('rangemaster-processor', RangemasterWorkletProcessor);
