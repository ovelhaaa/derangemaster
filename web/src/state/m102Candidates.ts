import { PICKUP_PROFILES } from './pickups';
import { NOMINAL_DEFAULT_CONFIG } from './presets';
import { DEFAULT_THERMAL } from './thermal';
import { DspSlotConfig, JunctionConfig } from './types';

const base: DspSlotConfig = { ...NOMINAL_DEFAULT_CONFIG, oversampling: 8 };
const junctions: JunctionConfig = {
  model: 3, anchor: 0,
  eb: { zeroBiasF: 410e-12, potentialV: .25, grading: 1/3, forwardCoefficient: .5 },
  cb: { zeroBiasF: 10.5e-12, potentialV: .25, grading: 1/3, forwardCoefficient: .5 },
};
const withModel = (model: JunctionConfig['model']): DspSlotConfig => ({ ...base, junctions: { ...junctions, model } });
const candidate = (name: string, config: DspSlotConfig) => ({ name, config });
const reference = candidate('GP-AC Reference · J0', base);
const eb = candidate('Nonlinear EB · J1', withModel(1));
const cb = candidate('Nonlinear CB · J2', withModel(2));
const pair = candidate('Depletion Pair · J3', withModel(3));
const passive = (index: number, nonlinear: boolean) => ({
  ...(nonlinear ? pair.config : base), pickup: PICKUP_PROFILES[index].config, rangeNf: 22, bypassOhms: 220,
});
const warm = (config: DspSlotConfig): DspSlotConfig => ({
  ...config, thermal: { ...DEFAULT_THERMAL, model: 2, temperatureK: 313.15 },
});
export const JUNCTION_CANDIDATES = [reference, eb, cb, pair,
  candidate('Passive Depletion Pair', passive(0, true)),
  candidate('Warm Depletion Pair · 40 °C', warm(pair.config))];

const experiments = (title: string, note: string, candidates: typeof JUNCTION_CANDIDATES) =>
  ({ title: `Germanium Junction Dynamics · ${title}`, note, candidates });

export const JUNCTION_EXPERIMENTS = [
  { title: 'Germanium Junction Dynamics', note: 'OC44 #2 with hypothetical depletion curves. Match topology and monitor in the paired experiments.', candidates: JUNCTION_CANDIDATES },
  experiments('A · Constant / Pair', 'Both junctions change at the same operating conditions.', [reference, pair]),
  experiments('B · Emitter-base', 'Only EB varies with voltage.', [reference, eb]),
  experiments('C · Collector-base', 'Only CB varies with voltage.', [reference, cb]),
  ...[0, 3].map(i => experiments(`D · ${PICKUP_PROFILES[i].name}`, 'Same coupled pickup and 22 nF Range in both slots.',
    [candidate('Constant', passive(i, false)), candidate('Depletion pair', passive(i, true))])),
  experiments('E · Warm junctions', '40 °C under T2 in both slots.', [candidate('Warm J0', warm(base)), JUNCTION_CANDIDATES[5]]),
  experiments('F · Character 470 Ω', 'Only the junction model changes.',
    [candidate('470 Ω · J0', { ...base, bypassOhms: 470 }), candidate('470 Ω · J3', { ...pair.config, bypassOhms: 470 })]),
  experiments('G · Grading sensitivity', 'Compare hypothetical grading of one third and one half at the same Cj0.',
    [pair, candidate('m = 0.50', { ...base, junctions: { ...junctions, eb: { ...junctions.eb, grading: .5 }, cb: { ...junctions.cb, grading: .5 } } })]),
];
