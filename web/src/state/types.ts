import type { CustomTransistorProfile } from './customTransistor';

export type EngineId = 0 | 1 | 2 | 3 | 4;
export type EngineKey = 'em-dc' | 'em-ac' | 'gp-dc' | 'gp-ac' | 'calibrated-oc44';
export type OversamplingFactor = 1 | 2 | 4 | 8 | 16;
export type PotTaperId = 0 | 1 | 2;
export type SlotId = 'A' | 'B';
export type SourceMode = 'file' | 'live' | 'test';
export type TestSignalType = 'sine' | 'sweep' | 'multitone' | 'impulse' | 'noise' | 'di-riff' | 'di-chords' | 'di-light' | 'di-hard' | 'di-single';
export type MonitorMode = 'direct' | 'ir' | 'aux-amp-ir';

export interface GpAblationFlags {
  enableJunctionCaps: boolean;
  enableEarlyEffect: boolean;
  enableLeakageCurrents: boolean;
  enableHighCurrentRolloff: boolean;
  enableTerminalResistances: boolean;
}

export interface PickupConfig {
  enabled: boolean; windingOhms: number; inductanceH: number; parasiticF: number;
  volumeOhms: number; volume: number; volumeTaper: PotTaperId;
  toneOhms: number; tone: number; toneF: number; cableF: number;
}
export interface ThermalConfig {
  modelVersion: 1;
  rebiasVersion: 1;
  model: 0 | 1 | 2 | 3;
  temperatureK: number;
  coefficients: {
    transportActivationEv: number;
    transportExponent: number;
    emitterLeakageActivationEv: number;
    emitterLeakageExponent: number;
    collectorLeakageActivationEv: number;
    collectorLeakageExponent: number;
    betaExponent: number;
  };
  bias: { mode: 'uncompensated' } | { mode: 'rebiased'; targetVc: number; effectiveR2: number };
}

export interface ThermalState {
  requestedK: number; appliedK: number; referenceK: number;
  vt: number; is: number; ise: number; isc: number; betaF: number; betaR: number;
  referenceR2: number; effectiveR2: number; targetVc: number; residualVc: number;
  rebiased: boolean;
}

export interface DepletionParameters {
  zeroBiasF: number;
  potentialV: number;
  grading: number;
  forwardCoefficient: number;
}

export interface JunctionConfig {
  model: 0 | 1 | 2 | 3;
  anchor: 0 | 1 | 2; // zero-bias hypothesis, nominal operating point, explicit
  eb: DepletionParameters;
  cb: DepletionParameters;
}

export interface StorageConfig {
  modelVersion: 1;
  model: 0 | 1 | 2 | 3;
  hypothesis: 0 | 1;
  tfSeconds: number;
  trSeconds: number;
}

export interface DspSlotConfig {
  optimizationPolicy?: 'reference' | 'exact';
  customTransistor?: CustomTransistorProfile;
  pickup?: PickupConfig;
  thermal?: ThermalConfig;
  junctions?: JunctionConfig;
  storage?: StorageConfig;
  emitterCapUf?: number; // M8 physical extension; legacy import defaults to 47 uF
  bypassOhms?: number;
  emitterBypassEnabled?: boolean;
  engine: EngineKey;
  transistorId: string; // e.g. 'oc44-02'
  oversampling: OversamplingFactor;
  boost: number; // 0..1
  potTaper: PotTaperId;
  boostLinearApprox: boolean;
  rangeNf: number; // 2.2 | 4.7 | 10 | 22 | 47
  inputVolts: number; // V/FS
  outputRefVolts: number; // 9.0 nominal
  outputTrimDb: number;
  biasTrim: number; // R2 multiplier (1.0 = 68 kOhm)
  supplyVolts: number; // 9.0 V nominal
  sourceOhms: number; // 1000 Ohm nominal
  loadOhms: number; // 1e6 Ohm nominal
  gpAblation: GpAblationFlags;
}

export interface DcOperatingPoint {
  vb: number;
  ve: number;
  vc: number;
  veb: number;
  vcb: number;
  vec: number;
  ib: number;
  ic: number;
  ie: number;
  powerWatts: number;
  converged: boolean;
}

export interface SolverDiagnostics {
  totalCalls: number;
  totalIterations: number;
  totalSubIterations: number;
  maxIterationsObserved: number;
  meanIterations: number;
  meanSubIterations: number;
  lastResidual: number;
  maxFinalResidual: number;
  recoveryEvents: number;
  convergenceFailures: number;
  nonFiniteEvents: number;
  totalNonlinearEvals: number;
  maxNonlinearEvalsPerCall: number;
  totalJacobianEvals: number;
  regularizations: number;
  backtrackEvents: number;
  dcFallbackRecoveries: number;
  homotopyRecoveries: number;
  budgetExhaustionEvents: number;
  domainGuardEvents: number;
  stagnationEvents: number;
  maxConsecutiveFailures: number;
}

export interface ConditioningInfo {
  condDyn: number;
  condDc: number;
  resDyn: number;
  resDc: number;
}

export type PerformancePhase = 'active' | 'prepare' | 'replay' | 'catchUp' | 'secondInstance' | 'crossfadeMix' | 'confirm' | 'telemetry';
export type PerformancePhases = Record<PerformancePhase, { count: number; totalUs: number; maxUs: number }>;

export interface WorkletTelemetry {
  performancePhases?: PerformancePhases;
  callbackCount?: number;
  wholeRunMeanUs?: number;
  wholeRunMaxUs?: number;
  wholeRunP50Us?: number;
  wholeRunP95Us?: number;
  wholeRunP99Us?: number;
  wholeRunP999Us?: number;
  processP95Us?: number;
  processP99Us?: number;
  coalescedRequests?: number;
  structuralTransitions?: number;
  parametricApplications?: number;
  wasmMemoryBytes?: number;
  researchPolicy?: {microseconds:number;theta:number;slew:boolean;hz:number};
  dampingSamples?: number;
  integrationEvents?: number;
  alternativeMatrixBuilds?: number;
  physicalRequestedOhms?: number;
  physicalAppliedOhms?: number;
  circuitPeak?: number;
  circuitRms?: number;
  dynamicState?: number[];
  sourceProbe?: number[]; // actual last internal sample: terminal V, input A, inductor A
  capCount?: number;
  transitionState?: string;
  transitionPolicy?: 'fixed' | 'budgeted';
  internalLatencySamples?: number;
  clock?: string;
  observedClockStepUs?: number | null;
  sampleRate: number;
  internalSampleRate: number;
  latencySamples: number;
  matrixRebuildCount: number;
  activeSlot: SlotId;
  bypassed: boolean;
  switching: boolean;
  inPeak: number;
  inRms: number;
  outPeak: number;
  outRms: number;
  clipped: boolean;
  processTimeMeanUs: number;
  processTimeMaxUs: number;
  quantumBudgetUs: number;
  deadlineOverruns: number;
  dcOp: DcOperatingPoint;
  thermalState?: ThermalState;
  junctionState?: number[];
  storageProbe?: number[];
  diag: SolverDiagnostics;
  cond: ConditioningInfo;
  scopeInput: number[];
  scopeOutput: number[];
  lastError: string | null;
}

export interface BlindSessionEntry {
  trial: number;
  preferred: 'X' | 'Y' | 'tie';
  revealedX: SlotId;
  revealedY: SlotId;
  slotAConfig: DspSlotConfig;
  slotBConfig: DspSlotConfig;
  presentationOrder: Array<'X' | 'Y'>;
  levelMethod: string;
  notes: string;
  timestampIso: string;
}

export const ENGINE_META: Record<EngineKey, { id: EngineId; label: string; shortLabel: string; description: string; experimental?: boolean }> = {
  'em-dc': {
    id: 0,
    label: 'EM-DC (Engine A)',
    shortLabel: 'EM-DC',
    description: 'Static PNP Ebers-Moll BJT inside 3-capacitor Nodal DK circuit.',
  },
  'em-ac': {
    id: 1,
    label: 'EM-AC (Engine B)',
    shortLabel: 'EM-AC',
    description: 'Ebers-Moll with datasheet junction capacitances Ceb/Ccb (Miller roll-off).',
  },
  'gp-dc': {
    id: 2,
    label: 'GP-DC (Engine C)',
    shortLabel: 'GP-DC',
    description: 'Static Gummel-Poon (Early, high-injection, leakage, Rb/Re/Rc).',
  },
  'gp-ac': {
    id: 3,
    label: 'GP-AC (Engine D)',
    shortLabel: 'GP-AC',
    description: 'Full Gummel-Poon + junction capacitances (up to 5 state capacitors).',
  },
  'calibrated-oc44': {
    id: 4,
    label: 'Holmes Calibrated (Engine E)',
    shortLabel: 'Cal-OC44',
    description: 'Experimental: Holmes (2019) Table 6.2 end-to-end calibrated set (biases near saturation; isolated from nominal profiles).',
    experimental: true,
  },
};

export const RANGE_OPTIONS: Array<{ nf: number; name: string; subtitle: string }> = [
  { nf: 2.2, name: 'Narrow', subtitle: '2.2 nF — tight upper-mid focus' },
  { nf: 4.7, name: 'Original', subtitle: '4.7 nF — classic Dallas Rangemaster' },
  { nf: 10.0, name: 'Mid', subtitle: '10 nF — fuller low-mid body' },
  { nf: 22.0, name: 'Wide', subtitle: '22 nF — broad low-end extension' },
  { nf: 47.0, name: 'Full', subtitle: '47 nF — extended bass passband (relative)' },
];

export function ablationToMask(f: GpAblationFlags): number {
  return (
    (f.enableJunctionCaps ? 1 : 0) |
    (f.enableEarlyEffect ? 2 : 0) |
    (f.enableLeakageCurrents ? 4 : 0) |
    (f.enableHighCurrentRolloff ? 8 : 0) |
    (f.enableTerminalResistances ? 16 : 0)
  );
}
