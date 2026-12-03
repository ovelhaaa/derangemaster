import createRangemasterModule from './rangemaster_dsp.js';
import { DEFAULT_PICKUP } from '../state/pickups';
import { BUILD_INFO } from './build-info';
import {
  ablationToMask,
  ConditioningInfo,
  DcOperatingPoint,
  DepletionParameters,
  DspSlotConfig,
  ENGINE_META,
  SolverDiagnostics,
  ThermalConfig,
  ThermalState,
} from '../state/types';
import { getTransistorMeta } from '../state/transistors';
import { DEFAULT_THERMAL } from '../state/thermal';
import { validateCustomProfile } from '../state/customTransistor';

export interface RangemasterWasmModule {
  _rangemaster_set_optimization_policy?(h: number, policy: number): number;
  _rangemaster_apply_custom_config(h: number, ptr: number): number;
  _rangemaster_get_catalog_parameters(id: number, ptr: number): number;
  _rangemaster_transistor_pulse(h: number, version: number, terminal: number,
    settings: number, rows: number, count: number): number;
  _rangemaster_transistor_bench(h: number, version: number, fixture: number, terminal: number,
    loadOhms: number, rows: number, count: number): number;
  _rangemaster_apply_storage_config(h: number, ptr: number): number;
  _rangemaster_get_storage_probe(h: number, ptr: number, count: number): number;
  _rangemaster_apply_junction_config(h: number, ptr: number): number;
  _rangemaster_get_junction_state(h: number, ptr: number, count: number): number;
  _rangemaster_evaluate_depletion(params: number, pairs: number, count: number): number;
  _rangemaster_set_research_integration(h: number, version: number, microseconds: number, theta: number): number;
  _rangemaster_get_research_damping_samples(h: number): number;
  _rangemaster_get_research_events(h: number): number;
  _rangemaster_get_research_matrix_builds(h: number): number;
  _rangemaster_get_research_storage_state(h: number, version: number, ptr: number, count: number): number;
  _rangemaster_apply_thermal_config(h: number, ptr: number): number;
  _rangemaster_find_thermal_r2(h: number, ptr: number, minR2: number, maxR2: number, out: number): number;
  _rangemaster_get_thermal_state(h: number, ptr: number, count: number): number;
  _rangemaster_get_source_config(h: number, ptr: number): number;
  _rangemaster_apply_source_config(h: number, ptr: number): number;
  _rangemaster_get_source_probe(h: number, ptr: number, count: number): number;
  HEAPU8: Uint8Array;
  HEAP32: Int32Array;
  HEAPU32: Uint32Array;
  HEAPF32: Float32Array;
  HEAPF64: Float64Array;
  _rangemaster_get_dynamic_state(h: number, ptr: number, count: number): number;
  _rangemaster_get_physical_config(h: number, ptr: number): number;
  _rangemaster_apply_physical_config(h: number, ptr: number): number;
  _rangemaster_apply_config(h: number, ptr: number): number;
  _rangemaster_get_config(h: number, ptr: number): number;
  _rangemaster_get_config_abi_version(): number;
  _rangemaster_get_config_struct_size(): number;
  _malloc(bytes: number): number;
  _free(ptr: number): void;
  _rangemaster_create(): number;
  _rangemaster_destroy(h: number): void;
  _rangemaster_prepare(h: number, sampleRateHz: number, maxBlockSize: number): number;
  _rangemaster_reset(h: number): number;
  _rangemaster_reset_diagnostics(h: number): void;
  _rangemaster_process_f64(h: number, inPtr: number, outPtr: number, numSamples: number): void;
  _rangemaster_process_f32(h: number, inPtr: number, outPtr: number, numSamples: number): void;
  _rangemaster_set_engine(h: number, engineId: number): number;
  _rangemaster_set_transistor(h: number, txId: number): number;
  _rangemaster_set_oversampling(h: number, factor: number): number;
  _rangemaster_set_boost(h: number, boost01: number): number;
  _rangemaster_set_pot_taper(h: number, taperId: number): number;
  _rangemaster_set_boost_linear_approx(h: number, enabled: number): number;
  _rangemaster_set_input_volts(h: number, volts: number): number;
  _rangemaster_set_output_ref_volts(h: number, volts: number): number;
  _rangemaster_set_output_trim_db(h: number, db: number): number;
  _rangemaster_set_range_nf(h: number, nf: number): number;
  _rangemaster_set_source_ohms(h: number, ohms: number): number;
  _rangemaster_set_load_ohms(h: number, ohms: number): number;
  _rangemaster_set_supply_volts(h: number, volts: number): number;
  _rangemaster_set_bias_trim(h: number, mult: number): number;
  _rangemaster_set_solver_profile(h: number, profileId: number): number;
  _rangemaster_set_gp_ablation(h: number, mask: number): number;
  _rangemaster_get_sample_rate(h: number): number;
  _rangemaster_get_internal_sample_rate(h: number): number;
  _rangemaster_get_latency_samples(h: number): number;
  _rangemaster_get_matrix_rebuild_count(h: number): number;
  _rangemaster_get_conditioning(
    h: number,
    condDynPtr: number,
    condDcPtr: number,
    resDynPtr: number,
    resDcPtr: number
  ): void;
  _rangemaster_get_diagnostics(h: number, outPtr: number): void;
  _rangemaster_get_dc_operating_point(h: number, outPtr: number): void;
}

export async function instantiateRangemasterWasm(wasmBinary?: ArrayBuffer): Promise<RangemasterWasmModule> {
  const opts: Record<string, unknown> = {
    locateFile: (p: string) => p,
  };
  if (wasmBinary) {
    opts.wasmBinary = new Uint8Array(wasmBinary);
  }
  const mod = await (createRangemasterModule as unknown as (o: Record<string, unknown>) => Promise<RangemasterWasmModule>)(opts);
  return mod;
}

export async function verifyWasmBytes(binary: ArrayBuffer): Promise<void> {
  const digest = await crypto.subtle.digest('SHA-256', binary);
  const hash = Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, '0')).join('');
  if (hash !== BUILD_INFO.wasm_sha256) throw new Error('WASM build hash mismatch: refresh/rebuild the complete application');
}

export function applyFullConfigToHandle(
  M: RangemasterWasmModule,
  h: number,
  cfg: DspSlotConfig
): { ok: boolean; error?: string } {
  if (M._rangemaster_get_config_abi_version() !== 1 || M._rangemaster_get_config_struct_size() !== 104) {
    return { ok: false, error: 'Configuration ABI mismatch; rebuild WASM' };
  }
  const policy = cfg.optimizationPolicy ?? 'exact';
  if ((policy !== 'exact' && policy !== 'reference') ||
      (cfg.optimizationPolicy !== undefined && !M._rangemaster_set_optimization_policy))
    return { ok: false, error: 'Unsupported DSP optimization policy' };
  const bytes = cfg.customTransistor !== undefined ? 664 :
    cfg.storage !== undefined ? 440 : cfg.junctions !== undefined ? 400 : cfg.thermal === undefined ? 216 : 320;
  const ptr = M._malloc(bytes);
  if (!ptr) return { ok: false, error: 'Configuration allocation failed' };
  try {
    writeConfig(new DataView(M.HEAPU8.buffer, ptr, 104), cfg);
    const v = new DataView(M.HEAPU8.buffer, ptr, bytes);
    const cap = cfg.emitterCapUf === undefined ? 47 : cfg.emitterCapUf, ohms = cfg.bypassOhms === undefined ? 0 : cfg.bypassOhms;
    if (![cap, ohms].every(Number.isFinite) || (cfg.emitterBypassEnabled !== undefined && typeof cfg.emitterBypassEnabled !== 'boolean')) throw new Error('Invalid emitter configuration');
    v.setFloat64(104, cap, true); v.setFloat64(112, ohms, true);
    v.setUint32(120, cfg.emitterBypassEnabled === false ? 0 : 1, true); v.setUint32(124, 2, true);
    const g=cfg.pickup ?? DEFAULT_PICKUP;
    if(typeof g.enabled!=='boolean' || ![0,1,2].includes(g.volumeTaper)) throw new Error('Invalid pickup fields');
    v.setUint32(128,3,true);v.setUint32(132,216,true);v.setUint32(136,g.enabled?1:0,true);v.setUint32(140,g.volumeTaper,true);
    [g.windingOhms,g.inductanceH,g.parasiticF,g.volumeOhms,g.volume,g.toneOhms,g.tone,g.toneF,g.cableF].forEach((x,i)=>{
      if(!Number.isFinite(x))throw new Error('Invalid pickup value');v.setFloat64(144+8*i,x,true);
    });
    if (bytes >= 320) writeThermal(v, cfg.thermal === undefined ? DEFAULT_THERMAL : cfg.thermal);
    if (bytes >= 400) {
      const zeroDepletion = { zeroBiasF: 0, potentialV: .25, grading: 1/3, forwardCoefficient: .5 };
      const j = cfg.junctions === undefined ? { model: 0, anchor: 2, eb: zeroDepletion, cb: zeroDepletion } : cfg.junctions;
      if (!j || ![0, 1, 2, 3].includes(j.model) || ![0, 1, 2].includes(j.anchor)) throw new Error('Invalid junction model/anchor');
      [5, 400, j.model, j.anchor].forEach((x, i) => v.setUint32(320 + 4*i, x, true));
      writeDepletion(v, 336, j.eb);
      writeDepletion(v, 368, j.cb);
    }
    if (bytes >= 440) {
      const s = cfg.storage ?? { modelVersion: 1, model: 0, hypothesis: 0, tfSeconds: 0, trSeconds: 0 };
      if (!s || s.modelVersion !== 1 || ![0, 1, 2, 3].includes(s.model) || ![0, 1].includes(s.hypothesis) ||
          ![s.tfSeconds, s.trSeconds].every(Number.isFinite)) throw new Error('Invalid carrier storage configuration');
      [6, 440, s.modelVersion, s.model, s.hypothesis, 0].forEach((x, i) => v.setUint32(400 + 4*i, x, true));
      v.setFloat64(424, s.tfSeconds, true);
      v.setFloat64(432, s.trSeconds, true);
    }
    if (cfg.customTransistor !== undefined) {
      const profile = cfg.customTransistor;
      validateCustomProfile(profile);
      if (profile.parentProfileId !== cfg.transistorId) throw new Error('Profile parent does not match slot');
      const mask = (profile.parameters[24] !== null ? 1 : 0) | (profile.parameters[25] !== null ? 2 : 0);
      [7, 664, 1, mask].forEach((x, i) => v.setUint32(440 + 4*i, x, true));
      profile.parameters.forEach((x, i) => v.setFloat64(456 + 8*i, x ?? 0, true));
    }
    const rc = bytes === 664 ? M._rangemaster_apply_custom_config(h, ptr) :
      bytes === 440 ? M._rangemaster_apply_storage_config(h, ptr) :
      bytes === 400 ? M._rangemaster_apply_junction_config(h, ptr) : bytes === 320 ?
      M._rangemaster_apply_thermal_config(h, ptr) : M._rangemaster_apply_source_config(h, ptr);
    if (rc === 1) M._rangemaster_set_optimization_policy?.(h, Number(policy === 'exact'));
    return rc === 1 ? { ok: true } : { ok: false, error: `Configuration rejected: ${CONFIG_FIELDS[-rc - 100] ?? 'ABI/core failure'} (${rc})` };
  } catch (err) {
    return { ok: false, error: String(err) };
  } finally { M._free(ptr); }
}

function writeDepletion(v: DataView, offset: number, p: DepletionParameters): void {
  [p.zeroBiasF, p.potentialV, p.grading, p.forwardCoefficient].forEach((x, i) => {
    if (!Number.isFinite(x)) throw new Error('Invalid junction parameter');
    v.setFloat64(offset + 8*i, x, true);
  });
}

export function evaluateDepletion(M: RangemasterWasmModule, p: DepletionParameters, voltages: number[]) {
  const ptr = M._malloc(32 + 16 * voltages.length);
  if (!ptr) throw new Error('Junction curve allocation failed');
  try {
    writeDepletion(new DataView(M.HEAPU8.buffer, ptr, 32), 0, p);
    const pairs = new Float64Array(M.HEAPF64.buffer, ptr + 32, 2 * voltages.length);
    voltages.forEach((v, i) => { pairs[2*i] = v; });
    if (M._rangemaster_evaluate_depletion(ptr, ptr + 32, voltages.length) !== 1) throw new Error('Invalid junction parameter bounds');
    return voltages.map((v, i) => ({ voltage: v, charge: pairs[2*i], capacitance: pairs[2*i+1] }));
  } finally { M._free(ptr); }
}

function writeThermal(v: DataView, t: ThermalConfig): void {
  if (!t || t.modelVersion !== 1 || t.rebiasVersion !== 1 || ![0, 1, 2, 3].includes(t.model) ||
      !['uncompensated', 'rebiased'].includes(t.bias?.mode)) throw new Error('Invalid thermal configuration/version');
  const c = t.coefficients;
  const { bias } = t;
  const rebiased = bias.mode === 'rebiased';
  [4, 320, t.modelVersion, t.rebiasVersion, t.model, rebiased ? 1 : 0]
    .forEach((x, i) => v.setUint32(216 + 4*i, x, true));
  [t.temperatureK, rebiased ? bias.targetVc : 0, rebiased ? bias.effectiveR2 : 0,
    c.transportActivationEv, c.transportExponent, c.emitterLeakageActivationEv, c.emitterLeakageExponent,
    c.collectorLeakageActivationEv, c.collectorLeakageExponent, c.betaExponent].forEach((x, i) => {
    if (!Number.isFinite(x)) throw new Error('Invalid thermal value');
    v.setFloat64(240 + 8*i, x, true);
  });
}

export function readThermalState(M: RangemasterWasmModule, h: number, ptr: number): ThermalState | undefined {
  if (M._rangemaster_get_thermal_state(h, ptr, 14) !== 1) return undefined;
  const [requestedK, appliedK, referenceK, vt, is, ise, isc, betaF, betaR, referenceR2, effectiveR2,
    targetVc, residualVc, rebiased] = new Float64Array(M.HEAPF64.buffer, ptr, 14);
  return { requestedK, appliedK, referenceK, vt, is, ise, isc, betaF, betaR, referenceR2, effectiveR2,
    targetVc, residualVc, rebiased: rebiased !== 0 };
}

// Uses the auxiliary WASM instance after an explicit Apply gesture.
export function prepareThermalRebias(M: RangemasterWasmModule, cfg: DspSlotConfig, thermal: ThermalConfig,
                                    rate: number, targetOverride?: number): ThermalConfig {
  const h = M._rangemaster_create(), ptr = M._malloc(448);
  try {
    if (!h || !ptr) throw new Error('Thermal analysis allocation failed');
    M._rangemaster_set_solver_profile(h, 0);
    const applied = applyFullConfigToHandle(M, h, { ...cfg, thermal: undefined });
    if (!applied.ok || M._rangemaster_prepare(h, rate, 128) !== 1) {
      throw new Error(applied.error ?? 'Reference circuit preparation failed');
    }
    M._rangemaster_get_dc_operating_point(h, ptr + 320);
    const targetVc = targetOverride ?? readDcOpFromPtr(M, ptr + 320).vc;
    writeThermal(new DataView(M.HEAPU8.buffer, ptr, 320), {
      ...thermal, bias: { mode: 'rebiased', targetVc, effectiveR2: 0 },
    });
    const status = M._rangemaster_find_thermal_r2(h, ptr, 30000, 100000, ptr + 320);
    if (status !== 1) {
      const reason = ['invalid request', 'DC candidate failed', 'multiple sampled solutions', 'outside supply rails',
        'refinement exhausted', 'no root resolved in 30 to 100 kilohms'][-status - 2];
      throw new Error(`Rebias rejected: ${reason ?? status}`);
    }
    const effectiveR2 = M.HEAPF64[(ptr + 320)/8];
    const config: ThermalConfig = { ...thermal, bias: { mode: 'rebiased', targetVc, effectiveR2 } };
    const verified = applyFullConfigToHandle(M, h, { ...cfg, thermal: config });
    if (!verified.ok) throw new Error(verified.error);
    return config;
  } finally {
    if (ptr) M._free(ptr);
    if (h) M._rangemaster_destroy(h);
  }
}

export const CONFIG_FIELDS = ['abiVersion', 'structSize', 'engine', 'transistor', 'oversampling', 'gpAblationMask',
  'boost', 'rangeNf', 'inputVolts', 'outputRefVolts', 'outputTrimDb', 'biasTrim', 'supplyVolts', 'sourceOhms', 'loadOhms', 'potTaper', 'boostLinearApprox', 'emitterCapUf', 'bypassOhms', 'emitterBypassEnabled', 'pickup', 'thermal model or coefficients', 'effective R2', 'junction model or parameters', 'carrier storage model or parameters'];
export const CONFIG_OFFSETS = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 100];
export function writeConfig(v: DataView, cfg: DspSlotConfig): void {
  // Do not silently substitute an unknown imported engine/transistor.
  const ablationKeys = ['enableJunctionCaps', 'enableEarlyEffect', 'enableLeakageCurrents', 'enableHighCurrentRolloff', 'enableTerminalResistances'] as const;
  if (typeof cfg.boostLinearApprox !== 'boolean' || !cfg.gpAblation ||
      ablationKeys.some(key => typeof cfg.gpAblation[key] !== 'boolean')) throw new Error('Invalid boolean/ablation fields');
  const tx = getTransistorMeta(cfg.transistorId);
  if (!ENGINE_META[cfg.engine] || tx.id !== cfg.transistorId) throw new Error('Unknown engine/transistor');
  const values = [1, 104, ENGINE_META[cfg.engine].id, tx.index, cfg.oversampling, ablationToMask(cfg.gpAblation),
    cfg.boost, cfg.rangeNf, cfg.inputVolts, cfg.outputRefVolts, cfg.outputTrimDb, cfg.biasTrim, cfg.supplyVolts,
    cfg.sourceOhms, cfg.loadOhms, cfg.potTaper, cfg.boostLinearApprox ? 1 : 0];
  if (values.some(x => !Number.isFinite(x))) throw new Error('Missing/non-finite configuration field');
  if ([2, 3, 4, 5, 15, 16].some(i => !Number.isInteger(values[i]))) throw new Error('Non-integer configuration enum');
  values.forEach((x, i) => i >= 6 && i < 15 ? v.setFloat64(CONFIG_OFFSETS[i], x, true) : v.setInt32(CONFIG_OFFSETS[i], x, true));
}

function readU64(u32: Uint32Array, idx32: number): number {
  const lo = u32[idx32] >>> 0;
  const hi = u32[idx32 + 1] >>> 0;
  return hi * 4294967296 + lo;
}

export function readDiagnosticsFromPtr(M: RangemasterWasmModule, diagPtr: number): SolverDiagnostics {
  const u32 = new Uint32Array(M.HEAPU32.buffer, diagPtr, 44);
  const f64 = new Float64Array(M.HEAPF64.buffer, diagPtr, 22);
  return {
    totalCalls: readU64(u32, 0),
    totalIterations: readU64(u32, 2),
    totalSubIterations: readU64(u32, 4),
    maxIterationsObserved: u32[6] >>> 0,
    meanIterations: f64[4],
    meanSubIterations: f64[5],
    lastResidual: f64[6],
    maxFinalResidual: f64[7],
    recoveryEvents: readU64(u32, 16),
    convergenceFailures: readU64(u32, 18),
    nonFiniteEvents: readU64(u32, 20),
    totalNonlinearEvals: readU64(u32, 22),
    maxNonlinearEvalsPerCall: u32[24] >>> 0,
    totalJacobianEvals: readU64(u32, 26),
    regularizations: readU64(u32, 28),
    backtrackEvents: readU64(u32, 30),
    dcFallbackRecoveries: readU64(u32, 32),
    homotopyRecoveries: readU64(u32, 34),
    budgetExhaustionEvents: readU64(u32, 36),
    domainGuardEvents: readU64(u32, 38),
    stagnationEvents: readU64(u32, 40),
    maxConsecutiveFailures: u32[42] >>> 0,
  };
}

export function readDcOpFromPtr(M: RangemasterWasmModule, dcPtr: number): DcOperatingPoint {
  const f64 = new Float64Array(M.HEAPF64.buffer, dcPtr, 10);
  const i32 = new Int32Array(M.HEAP32.buffer, dcPtr, 22);
  return {
    vb: f64[0],
    ve: f64[1],
    vc: f64[2],
    veb: f64[3],
    vcb: f64[4],
    vec: f64[5],
    ib: f64[6],
    ic: f64[7],
    ie: f64[8],
    powerWatts: f64[9],
    converged: i32[20] === 1,
  };
}

export function readConditioning(M: RangemasterWasmModule, h: number, condPtr: number): ConditioningInfo {
  M._rangemaster_get_conditioning(h, condPtr, condPtr + 8, condPtr + 16, condPtr + 24);
  const f64 = new Float64Array(M.HEAPF64.buffer, condPtr, 4);
  return {
    condDyn: f64[0],
    condDc: f64[1],
    resDyn: f64[2],
    resDc: f64[3],
  };
}
