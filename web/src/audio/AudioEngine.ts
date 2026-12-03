import { MonitoringGraph, MonitoringSettings, DEFAULT_MONITORING, StereoMeter, syntheticCabinet, irInfo, irResponse } from './MonitoringGraph';
import { instantiateRangemasterWasm, RangemasterWasmModule, verifyWasmBytes } from '../wasm/rangemasterWasm';
import { DspSlotConfig, MonitorMode, SlotId, WorkletTelemetry } from '../state/types';
import { NOMINAL_DEFAULT_CONFIG } from '../state/presets';
import { LoadedAudioFile } from './FileSource';
import { LiveInputInfo, requestLiveInputStream } from './LiveInputSource';
import { generateTestBuffer } from './TestSignalGenerator';

export interface EngineCallbacks {
  onConfigApplied?: (config: DspSlotConfig, slot: SlotId, kind: string, restoreRequested?: boolean, requestId?: number) => void;
  onCapture?: (samples: Float32Array) => void;
  onReady: (sampleRate: number) => void;
  onTelemetry: (t: WorkletTelemetry) => void;
  onError: (msg: string) => void;
  onParamRejected: (reason: string, activeConfig: DspSlotConfig, activeSlot: SlotId, rejectedSlot?: SlotId) => void;
  onContextState: (state: AudioContextState) => void;
  onPlaybackPos: (posSec: number, playing: boolean) => void;
}

export class RangemasterAudioEngine {
  private circuitLevel = {peak:0,rms:0,over:false};
  private requestId = 0;
  private confirmedRequestId = 0;
  private workletReady = false;
  private latestWasRejected = false;
  private requestedSlot: SlotId = 'A';
  private startupRequest: Record<string, unknown> | null = null;
  private captureResolve: ((s: Float32Array) => void) | null = null;
  private captureReject: ((e: Error) => void) | null = null;
  private captureTimer: ReturnType<typeof setTimeout> | null = null;
  private ctx: AudioContext | null = null;
  private wasmBinary: ArrayBuffer | null = null;
  private offlineWasm: RangemasterWasmModule | null = null;
  private workletNode: AudioWorkletNode | null = null;

  private sourceGain: GainNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private preMonitorAnalyser: AnalyserNode | null = null;
  private postMonitorAnalyser: AnalyserNode | null = null;
  private monitoring: MonitoringGraph | null = null;
  private monitoringSettings = { ...DEFAULT_MONITORING };
  private meters: Record<string, StereoMeter> = {};
  private irName = 'Neutral unit impulse — no cabinet';
  private irError: string | null = null;
  private cabinetAnalysis: (ReturnType<typeof irInfo> & { response: ReturnType<typeof irResponse> }) | null = null;



  private activeSourceNode: AudioBufferSourceNode | null = null;
  private liveStream: MediaStream | null = null;
  private liveSourceNode: MediaStreamAudioSourceNode | null = null;

  private activeBuffer: AudioBuffer | null = null;
  private activeMonoSamples: Float32Array = new Float32Array(0);
  private activeInputLabel = 'Synthetic DI: Blues-Rock Riff';

  private playing = false;
  private loopEnabled = true;
  private loopStartSec = 0;
  private loopEndSec = 0;
  private playStartCtxTime = 0;
  private playOffsetSec = 0;
  private posTimerId: number | null = null;

  private monitorMode: MonitorMode = 'direct';
  private monitorVol = 0.75;
  private cabinetIrBuffer: AudioBuffer | null = null;
  private cabinetIrHash: string | null = null;

  constructor(private readonly callbacks: EngineCallbacks) {}

  async init(initialConfig: DspSlotConfig = NOMINAL_DEFAULT_CONFIG, initialSlot: SlotId = 'A'): Promise<void> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.ctx.onstatechange = () => {
        if (this.ctx) this.callbacks.onContextState(this.ctx.state);
      };
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.callbacks.onContextState(this.ctx.state);

    if (this.workletNode) return;

    const baseUrl = import.meta.env.BASE_URL || './';
    const wasmResp = await fetch(`${baseUrl}wasm/rangemaster_dsp.wasm`);
    if (!wasmResp.ok) {
      throw new Error(`Failed to fetch rangemaster_dsp.wasm (${wasmResp.status})`);
    }
    this.wasmBinary = await wasmResp.arrayBuffer();
    await verifyWasmBytes(this.wasmBinary);
    this.offlineWasm = await instantiateRangemasterWasm(this.wasmBinary.slice(0));

    await this.ctx.audioWorklet.addModule(`${baseUrl}worklet/rangemaster-processor.js`);

    this.workletNode = new AudioWorkletNode(this.ctx, 'rangemaster-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });

    this.workletNode.onprocessorerror = () => this.callbacks.onError('AudioWorklet processor failed; reload the laboratory to restart audio.');
    this.workletNode.port.onmessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (msg.type === 'wasm-ready') {
        this.workletReady = true;
        this.callbacks.onConfigApplied?.(initialConfig, initialSlot, 'initialized');
        this.callbacks.onReady(msg.sampleRate);
        if (this.startupRequest) { this.workletNode?.port.postMessage(this.startupRequest); this.startupRequest = null; }
      } else if (msg.type === 'research-rejected') {
        this.callbacks.onError(msg.reason);
      } else if (msg.type === 'wasm-error') {
        this.callbacks.onError(msg.error);
      } else if (msg.type === 'telemetry') {
        this.circuitLevel = {peak:msg.telemetry.circuitPeak || 0,rms:msg.telemetry.circuitRms || 0,over:msg.telemetry.circuitPeak > 1};
        this.callbacks.onTelemetry(msg.telemetry as WorkletTelemetry);
      } else if (msg.type === 'capture-complete') {
        if (this.captureTimer) clearTimeout(this.captureTimer);
        this.captureTimer = null; this.captureReject = null;
        this.captureResolve?.(msg.samples); this.captureResolve = null;
      } else if (msg.type === 'config-applied' && msg.requestId > this.confirmedRequestId) {
        this.confirmedRequestId = msg.requestId;
        this.callbacks.onConfigApplied?.(msg.activeConfig, msg.activeSlot, msg.kind, msg.requestId === this.requestId || this.latestWasRejected, msg.requestId);
      } else if (msg.type === 'param-rejected' && msg.requestId === this.requestId) {
        this.latestWasRejected = true;
        this.callbacks.onParamRejected(msg.reason, msg.activeConfig, msg.activeSlot, this.requestedSlot);
      }
    };

    // Build Web Audio Graph
    this.sourceGain = this.ctx.createGain();
    this.inputAnalyser = this.ctx.createAnalyser();
    this.inputAnalyser.fftSize = 8192;
    this.inputAnalyser.smoothingTimeConstant = 0.65;

    this.preMonitorAnalyser = this.ctx.createAnalyser();
    this.preMonitorAnalyser.fftSize = 8192;
    this.preMonitorAnalyser.smoothingTimeConstant = 0.65;

    this.postMonitorAnalyser = this.ctx.createAnalyser();
    this.postMonitorAnalyser.fftSize = 8192;
    this.postMonitorAnalyser.smoothingTimeConstant = 0.65;

    this.monitoring = new MonitoringGraph(this.ctx);
    this.installCabinetIr(this.createDefaultSyntheticDebugNoticeIr(this.ctx.sampleRate));
    this.sourceGain.connect(this.inputAnalyser);
    this.inputAnalyser.connect(this.workletNode);
    this.workletNode.connect(this.preMonitorAnalyser);
    this.preMonitorAnalyser.connect(this.monitoring.input);
    this.monitoring.postCabinet.connect(this.postMonitorAnalyser);
    this.monitoring.output.connect(this.ctx.destination);
    this.meters = Object.fromEntries(Object.entries({ Input: this.sourceGain, 'Circuit Output + Match': this.preMonitorAnalyser,
      'Pre-Amp': this.monitoring.preAmp, 'Post-Amp': this.monitoring.postAmp,
      'Post-Cabinet': this.monitoring.postCabinet, 'Final Output': this.monitoring.output
    }).map(([name, node]) => [name, new StereoMeter(this.ctx!, node)]));
    this.rewireMonitoringChain();

    // Send WASM binary copy to AudioWorklet
    const copyBuf = this.wasmBinary.slice(0);
    this.workletNode.port.postMessage(
      { type: 'init-wasm', wasmBinary: copyBuf, config: initialConfig, slot: initialSlot },
      [copyBuf]
    );

    // Default buffer: synthetic riff
    const gen = generateTestBuffer({
      type: 'di-riff',
      sampleRate: this.ctx.sampleRate,
      sineFreqHz: 500,
      sineAmpNorm: 0.7,
    });
    this.setMonoBuffer(gen.samples, gen.name);
  }

  private createDefaultSyntheticDebugNoticeIr(fs: number): AudioBuffer {
    // Neutral pass-through impulse until user loads a WAV cabinet IR
    const buf = this.ctx!.createBuffer(1, 64, fs);
    buf.getChannelData(0)[0] = 1.0;
    return buf;
  }

  private rewireMonitoringChain(): void {
    this.monitoring?.configure(this.monitorMode, this.monitoringSettings, this.monitorVol);
  }

  setMonitoringSettings(settings: MonitoringSettings): void {
    this.monitoring?.configure(this.monitorMode, settings, this.monitorVol);
    this.monitoringSettings = { ...settings };
  }
  resetMonitoringMeters(): void { Object.values(this.meters).forEach(m=>m.reset()); }
  getMonitoringSettings(): MonitoringSettings { return { ...this.monitoringSettings }; }
  setResearchIntegration(microseconds: number, theta: number, slew: boolean, hz: number): void {
    this.workletNode?.port.postMessage({type:'research-integration', microseconds, theta, slew, hz});
  }

  setTransitionPolicy(policy: 'fixed' | 'budgeted'): void {
    this.workletNode?.port.postMessage({ type: 'set-transition-policy', policy });
  }

  setPerformanceInstrumentation(detail: 'off' | 'summary' | 'electrical' | 'full', phases = false): void {
    this.workletNode?.port.postMessage({ type: 'performance-instrumentation', detail, phases });
  }

  resetPerformanceMetrics(): void { this.workletNode?.port.postMessage({type:'reset-performance-metrics'}); }
  getStageLevels() { return { ...Object.fromEntries(Object.entries(this.meters).map(([k, m]) => [k, m.read()])), 'Circuit Output (pre-match)': this.circuitLevel }; }
  private installCabinetIr(b: AudioBuffer): void {
    const analysis = { ...irInfo(b), response: irResponse(b) };
    this.monitoring!.setIr(b);
    this.cabinetIrBuffer = b; this.cabinetAnalysis = analysis;
  }
  getCabinetStatus() {
    return { name: this.irName, error: this.irError, active: this.monitorMode !== 'direct' && !this.monitoringSettings.cabinetBypassed,
      hash: this.cabinetIrHash, response: [], ...this.cabinetAnalysis };
  }
  selectCabinet(kind: 'neutral' | 'synthetic' | 'open' | 'balanced' | 'dark'): void {
    if (!this.ctx || !this.monitoring) return;
    const b = kind === 'neutral' ? this.createDefaultSyntheticDebugNoticeIr(this.ctx.sampleRate) : syntheticCabinet(this.ctx,kind==='synthetic'?'linear':kind);
    this.installCabinetIr(b); this.cabinetIrHash = null; this.irError = null;
    this.irName = kind === 'neutral' ? 'Neutral unit impulse — no cabinet' : 'Synthetic guitar speaker FIR v1 (not a cabinet capture)';
    if(kind!=='neutral' && kind!=='synthetic')this.irName=`Synthetic ${kind} minimum-phase FIR (not a cabinet capture)`;
  }

  async toggleContextSuspend(): Promise<void> {
    if (!this.ctx) return;
    if (this.ctx.state === 'running') {
      await this.ctx.suspend();
    } else {
      await this.ctx.resume();
    }
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  getOfflineWasm(): RangemasterWasmModule | null {
    return this.offlineWasm;
  }

  getActiveMonoSamples(): Float32Array {
    return this.activeMonoSamples;
  }

  getActiveInputLabel(): string {
    return this.activeInputLabel;
  }

  getCabinetIrBuffer(): AudioBuffer | null {
    return this.cabinetIrBuffer;
  }

  getCabinetIrHash(): string | null { return this.cabinetIrHash; }

  getAnalysers(): {
    input: AnalyserNode | null;
    preMonitor: AnalyserNode | null;
    postMonitor: AnalyserNode | null;
  } {
    return {
      input: this.inputAnalyser,
      preMonitor: this.preMonitorAnalyser,
      postMonitor: this.postMonitorAnalyser,
    };
  }

  setConfig(config: DspSlotConfig, slot: SlotId, levelMatchGain = 1.0): number {
    this.requestedSlot = slot; this.latestWasRejected = false;
    const message = { type: 'set-config', requestId: ++this.requestId, config: structuredClone(config), slot, levelMatchGain };
    if (this.workletReady) this.workletNode?.port.postMessage(message);
    else this.startupRequest = message;
    return message.requestId;
  }

  captureReference(seconds = 4): Promise<Float32Array> {
    if (!this.workletNode || this.ctx?.state !== 'running') return Promise.reject(new Error('Start audio before capture'));
    if (this.captureResolve) return Promise.reject(new Error('Capture already in progress'));
    return new Promise((resolve, reject) => {
      this.captureResolve = resolve;
      this.captureReject = reject;
      this.captureTimer = setTimeout(() => this.cancelCapture(), 15000);
      this.workletNode!.port.postMessage({ type: 'capture-reference', seconds });
    });
  }

  cancelCapture(): void {
    this.workletNode?.port.postMessage({ type: 'cancel-capture' });
    if (this.captureTimer) clearTimeout(this.captureTimer);
    this.captureTimer = null;
    this.captureReject?.(new Error('Capture cancelled or audio context suspended'));
    this.captureResolve = null; this.captureReject = null;
  }

  setBypass(bypassed: boolean): void {
    this.workletNode?.port.postMessage({ type: 'set-bypass', bypassed });
  }

  setLevelMatchGain(gain: number): void {
    this.workletNode?.port.postMessage({ type: 'set-level-match', gain });
  }

  setLevelMatchGains(gainA: number, gainB: number): void {
    this.workletNode?.port.postMessage({ type: 'set-level-match', gainA, gainB });
  }

  resetDiagnostics(): void {
    this.workletNode?.port.postMessage({ type: 'reset-diagnostics' });
  }

  setMonitorMode(mode: MonitorMode): void {
    this.monitorMode = mode;
    this.rewireMonitoringChain();
  }

  setMonitorVolume(vol01: number): void {
    this.monitorVol = Math.max(0, Math.min(1.5, vol01));
    this.rewireMonitoringChain();
  }

  async loadCabinetIrFile(file: File): Promise<string> {
    if (!this.ctx || !this.monitoring) throw new Error('Audio engine not initialized');
    try {
      const arr = await file.arrayBuffer();
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', arr))).map(x => x.toString(16).padStart(2, '0')).join('');
      const b = await this.ctx.decodeAudioData(arr);
      this.installCabinetIr(b); this.cabinetIrHash = hash; this.irName = file.name; this.irError = null;
      return file.name;
    } catch (e) { this.irError = String(e); throw e; }
  }

  setMonoBuffer(samples: Float32Array, label: string): void {
    if (!this.ctx) return;
    const wasPlaying = this.playing;
    this.stopBufferPlayback(false);
    const buf = this.ctx.createBuffer(1, Math.max(1, samples.length), this.ctx.sampleRate);
    buf.getChannelData(0).set(samples);
    this.activeBuffer = buf;
    this.activeMonoSamples = samples;
    this.activeInputLabel = label;
    this.playOffsetSec = 0;
    this.loopStartSec = 0;
    this.loopEndSec = buf.duration;
    if (wasPlaying) {
      this.play();
    } else {
      this.callbacks.onPlaybackPos(0, false);
    }
  }

  loadDecodedFile(decoded: LoadedAudioFile): void {
    if (!this.ctx) return;
    let samples = decoded.samples;
    if (Math.abs(decoded.sampleRate - this.ctx.sampleRate) > 1) {
      // Linear resample to AudioContext sampleRate for deterministic alignment
      const ratio = this.ctx.sampleRate / decoded.sampleRate;
      const outLen = Math.max(1, Math.round(samples.length * ratio));
      const resampled = new Float32Array(outLen);
      for (let i = 0; i < outLen; ++i) {
        const pos = i / ratio;
        const i0 = Math.floor(pos);
        const i1 = Math.min(samples.length - 1, i0 + 1);
        const f = pos - i0;
        resampled[i] = samples[i0] * (1 - f) + samples[i1] * f;
      }
      samples = resampled;
    }
    this.setMonoBuffer(samples, decoded.name);
  }

  setLoop(enabled: boolean, startSec?: number, endSec?: number): void {
    this.loopEnabled = enabled;
    if (typeof startSec === 'number') this.loopStartSec = Math.max(0, startSec);
    if (typeof endSec === 'number') this.loopEndSec = Math.max(this.loopStartSec, endSec);
    if (this.activeSourceNode && this.activeBuffer) {
      this.activeSourceNode.loop = this.loopEnabled;
      this.activeSourceNode.loopStart = this.loopStartSec;
      this.activeSourceNode.loopEnd =
        this.loopEndSec > this.loopStartSec + 0.02 ? this.loopEndSec : this.activeBuffer.duration;
    }
  }

  play(): void {
    if (!this.ctx || !this.activeBuffer || !this.sourceGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.stopBufferPlayback(false);

    const src = this.ctx.createBufferSource();
    src.buffer = this.activeBuffer;
    src.loop = this.loopEnabled;
    const validEnd =
      this.loopEndSec > this.loopStartSec + 0.02 ? this.loopEndSec : this.activeBuffer.duration;
    src.loopStart = this.loopStartSec;
    src.loopEnd = validEnd;
    src.connect(this.sourceGain);

    const offset = Math.max(0, Math.min(this.activeBuffer.duration - 0.001, this.playOffsetSec));
    src.start(0, offset);
    this.activeSourceNode = src;
    this.playing = true;
    this.playStartCtxTime = this.ctx.currentTime - offset;

    src.onended = () => {
      if (this.activeSourceNode === src && !this.loopEnabled) {
        this.playing = false;
        this.playOffsetSec = 0;
        this.stopPosTimer();
        this.callbacks.onPlaybackPos(0, false);
      }
    };

    this.startPosTimer();
    this.callbacks.onPlaybackPos(offset, true);
  }

  pause(): void {
    if (!this.ctx || !this.playing) return;
    this.playOffsetSec = this.getCurrentPositionSec();
    this.stopBufferPlayback(true);
  }

  stop(): void {
    this.playOffsetSec = this.loopStartSec;
    this.stopBufferPlayback(true);
    this.callbacks.onPlaybackPos(this.playOffsetSec, false);
  }

  seek(sec: number): void {
    if (!this.activeBuffer) return;
    const clamped = Math.max(0, Math.min(this.activeBuffer.duration - 0.001, sec));
    this.playOffsetSec = clamped;
    if (this.playing) {
      this.play();
    } else {
      this.callbacks.onPlaybackPos(clamped, false);
    }
  }

  getCurrentPositionSec(): number {
    if (!this.ctx || !this.activeBuffer) return 0;
    if (!this.playing) return this.playOffsetSec;
    const elapsed = this.ctx.currentTime - this.playStartCtxTime;
    const dur = this.activeBuffer.duration;
    if (!this.loopEnabled) return Math.min(dur, elapsed);
    const lStart = this.loopStartSec;
    const lEnd = this.loopEndSec > lStart + 0.02 ? this.loopEndSec : dur;
    const span = Math.max(0.01, lEnd - lStart);
    if (elapsed < lEnd) return elapsed;
    return lStart + ((elapsed - lStart) % span);
  }

  private stopBufferPlayback(notify: boolean): void {
    this.stopPosTimer();
    if (this.activeSourceNode) {
      try {
        this.activeSourceNode.onended = null;
        this.activeSourceNode.stop();
        this.activeSourceNode.disconnect();
      } catch {
        // already stopped
      }
      this.activeSourceNode = null;
    }
    this.playing = false;
    if (notify) {
      this.callbacks.onPlaybackPos(this.playOffsetSec, false);
    }
  }

  private startPosTimer(): void {
    this.stopPosTimer();
    this.posTimerId = window.setInterval(() => {
      this.callbacks.onPlaybackPos(this.getCurrentPositionSec(), this.playing);
    }, 50);
  }

  private stopPosTimer(): void {
    if (this.posTimerId !== null) {
      clearInterval(this.posTimerId);
      this.posTimerId = null;
    }
  }

  async enableLiveInput(deviceId?: string): Promise<LiveInputInfo> {
    if (!this.ctx || !this.sourceGain) {
      throw new Error('Initialize Audio Engine first');
    }
    this.stop();
    this.disableLiveInput();

    const { stream, info } = await requestLiveInputStream(deviceId);
    this.liveStream = stream;
    this.liveSourceNode = this.ctx.createMediaStreamSource(stream);
    this.liveSourceNode.connect(this.sourceGain);
    return info;
  }

  disableLiveInput(): void {
    if (this.liveSourceNode) {
      this.liveSourceNode.disconnect();
      this.liveSourceNode = null;
    }
    if (this.liveStream) {
      this.liveStream.getTracks().forEach((t) => t.stop());
      this.liveStream = null;
    }
  }

  dispose(): void {
    this.cancelCapture();
    this.stop();
    this.disableLiveInput();
    this.workletNode?.disconnect();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
