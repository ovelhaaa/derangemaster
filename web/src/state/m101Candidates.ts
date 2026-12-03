import { NOMINAL_DEFAULT_CONFIG } from './presets';
import { PICKUP_PROFILES } from './pickups';
import { DEFAULT_THERMAL, REFERENCE_K } from './thermal';
import { DspSlotConfig, ThermalConfig } from './types';

const reference = { ...NOMINAL_DEFAULT_CONFIG };
const temperature = (temperatureK: number, model: ThermalConfig['model'] = 2): ThermalConfig =>
  ({ ...DEFAULT_THERMAL, model, temperatureK });
const warm = { ...reference, thermal: temperature(313.15) };
const warmRebiased: DspSlotConfig = {
  ...warm,
  thermal: { ...warm.thermal, bias: { mode: 'rebiased', targetVc: -6.6107175305122823,
    effectiveR2: 59903.23995493134 } },
};
const warmCollectorAtReference: DspSlotConfig = {
  ...reference,
  thermal: { ...DEFAULT_THERMAL, bias: { mode: 'rebiased', targetVc: -6.350055146212025,
    effectiveR2: 77109.92108913956 } },
};
const ac128: DspSlotConfig = { ...reference, transistorId: 'ac128-01', bypassOhms: 220, thermal: temperature(308.15) };
const wide: DspSlotConfig = { ...warm, bypassOhms: 220, rangeNf: 22,
  pickup: { ...PICKUP_PROFILES[3].config, volume: .6, tone: .5 } };
const candidate = (name: string, config: DspSlotConfig) => ({ name, config });

export const THERMAL_CANDIDATES = [
  candidate('OC44 #2 · 23.3 °C Reference', reference),
  candidate('OC44 #2 · 10 °C', { ...reference, thermal: temperature(283.15) }),
  candidate('OC44 #2 · 40 °C Uncompensated', warm),
  candidate('OC44 #2 · 40 °C Rebiased', warmRebiased),
  candidate('AC128 #1 · 35 °C, 220 Ω Character', ac128),
  candidate('OC44 #2 · 40 °C, 22 nF, Humbucker', wide),
];

export const THERMAL_EXPERIMENTS = [
  { title: 'Germanium Temperature & Bias', note: 'Compare six circuits on a repeated DI. Use Raw Level and RMS Match, then conceal the slots with Blind Test.', candidates: THERMAL_CANDIDATES },
  { title: 'A · Cold / Reference / Warm', note: 'OC44 #2, original R2 and Legacy source. Compare 10 °C and 40 °C against 23.3 °C.', candidates: THERMAL_CANDIDATES.slice(0, 3) },
  { title: 'B · Uncompensated / Rebiased', note: 'OC44 #2 at 40 °C. B restores the collector voltage measured at 23.3 °C.', candidates: THERMAL_CANDIDATES.slice(2, 4) },
  { title: 'C · Bias Drift / Thermal Physics', note: 'Both conditions aim for the same collector voltage. The change in R2 also changes input loading.',
    candidates: [THERMAL_CANDIDATES[2], candidate('23.3 °C · R2 reproduces the warm collector voltage', warmCollectorAtReference)] },
  { title: 'D · Temperature & Character', note: 'Keep temperature at 40 °C. Compare series resistance in the emitter bypass branch.',
    candidates: [THERMAL_CANDIDATES[2], ...[100, 220, 470, 1000].map(bypassOhms => candidate(`${bypassOhms} Ω`, { ...warm, bypassOhms }))] },
  { title: 'E · Thermal Pickup Interaction', note: '22 nF, 220 Ω and 40 °C. Compare Legacy with passive pickup configurations at volume 60% and tone 50%.',
    candidates: [candidate('Legacy', { ...wide, pickup: undefined }),
      ...[0, 3].map(i => candidate(PICKUP_PROFILES[i].name, { ...wide, pickup: { ...PICKUP_PROFILES[i].config, volume: .6, tone: .5 } }))] },
  { title: 'F · AC128 Thermal Exploration', note: 'AC128 #1 with 220 Ω Character. Compare attack compression and the recovery of sustained notes.',
    candidates: [candidate('AC128 #1 · Reference', { ...ac128, thermal: temperature(REFERENCE_K, 0) }),
      ...[25, 30, 35, 40].map(c => candidate(`${c} °C`, { ...ac128, thermal: temperature(c+273.15) }))] },
  { title: 'G · Model Ablation', note: 'Same temperature and bias network. T3 with beta exponent zero reproduces T2. The nonzero experiment is a sensitivity hypothesis.',
    candidates: [candidate('T0 · Reference', reference), candidate('T1 · Thermal Voltage Only', { ...reference, thermal: temperature(313.15, 1) }),
      candidate('T2 · Transport & Leakage', warm), candidate('T3 · Beta exponent +5', {
        ...warm, thermal: { ...temperature(313.15, 3), coefficients: { ...DEFAULT_THERMAL.coefficients, betaExponent: 5 } },
      })] },
];
