import { JUNCTION_CANDIDATES } from './m102Candidates';
import { PICKUP_PROFILES } from './pickups';
import { NOMINAL_DEFAULT_CONFIG } from './presets';
import { DEFAULT_THERMAL } from './thermal';
import { DspSlotConfig, StorageConfig } from './types';

const base: DspSlotConfig = { ...NOMINAL_DEFAULT_CONFIG, oversampling: 8 };
const withStorage = (config: DspSlotConfig, model: StorageConfig['model'] = 3, tfNs = 10, trNs = 300): DspSlotConfig => ({
  ...config, storage: { modelVersion: 1, model, hypothesis: 0, tfSeconds: tfNs * 1e-9, trSeconds: trNs * 1e-9 },
});
const warm = (config: DspSlotConfig): DspSlotConfig => ({
  ...config, thermal: { ...DEFAULT_THERMAL, model: 2, temperatureK: 313.15 },
});
const depletion = JUNCTION_CANDIDATES[3].config;
const candidate = (name: string, config: DspSlotConfig) => ({ name, config });
const title = 'Germanium Carrier Storage & Recovery';

export const STORAGE_CANDIDATES = [
  candidate('Reference · T0 J0 S0', base),
  candidate('Thermal · T2 J0 S0', warm(base)),
  candidate('Depletion · T0 J3 S0', depletion),
  candidate('Diffusion · T0 J0 S3', withStorage(base)),
  candidate('Full Junction · T0 J3 S3', withStorage(depletion)),
  candidate('Full Experimental · T2 J3 S3', withStorage(warm(depletion))),
];

const pair = (label: string, reference: DspSlotConfig, storage: DspSlotConfig) => ({
  title: `${title} · ${label}`,
  note: 'Use identical input and monitoring. Repeat blind with RMS Match.',
  candidates: [candidate('Baseline', reference), candidate('Comparison', storage)],
});

export const STORAGE_EXPERIMENTS = [
  { title, note: 'OC44 #2, TF 10 ns and TR 300 ns when enabled. Six matched mechanism configurations.', candidates: STORAGE_CANDIDATES },
  pair('Forward S1', base, withStorage(base, 1)),
  pair('Reverse S2', base, withStorage(base, 2)),
  pair('Both S3', base, withStorage(base)),
  pair('Depletion / Diffusion', depletion, withStorage(base)),
  pair('Depletion + Diffusion', depletion, withStorage(depletion)),
  pair('Warm · 40 °C', warm(depletion), withStorage(warm(depletion))),
  ...[0, 3].map(i => {
    const pickup = { ...base, pickup: PICKUP_PROFILES[i].config, rangeNf: 22 };
    return pair(PICKUP_PROFILES[i].name, pickup, withStorage(pickup));
  }),
  pair('Character · 220 Ω', { ...base, bypassOhms: 220 }, withStorage({ ...base, bypassOhms: 220 })),
  pair('AC128 · Unknown EB depletion', { ...base, transistorId: 'ac128-01' },
    withStorage({ ...base, transistorId: 'ac128-01' }, 3, 100, 300)),
];
