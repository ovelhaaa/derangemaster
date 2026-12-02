import { ThermalConfig } from './types';

export const REFERENCE_K = 296.45;
export const THERMAL_MODELS = ['T0 — Reference', 'T1 — Thermal Voltage Only', 'T2 — Transport & Leakage', 'T3 — Extended'];
export const DEFAULT_THERMAL: ThermalConfig = {
  modelVersion: 1,
  rebiasVersion: 1,
  model: 0,
  temperatureK: REFERENCE_K,
  coefficients: {
    transportActivationEv: 0.66, transportExponent: 3,
    emitterLeakageActivationEv: 0.66, emitterLeakageExponent: 3,
    collectorLeakageActivationEv: 0.66, collectorLeakageExponent: 3,
    betaExponent: 0,
  },
  bias: { mode: 'uncompensated' },
};
