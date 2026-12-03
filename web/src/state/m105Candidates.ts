import { PICKUP_PROFILES } from './pickups';
import { NOMINAL_DEFAULT_CONFIG } from './presets';
import { DEFAULT_THERMAL } from './thermal';
import { getTransistorMeta } from './transistors';
import type { DspSlotConfig, JunctionConfig, StorageConfig } from './types';

export const QUALITY_PROFILE_VERSION = 1;
export const QUALITY_PROFILES = {
  Classic: { thermal: 0, junction: 0, storage: 0 },
  Physical: { thermal: 0, junction: 2, storage: 1 },
  Extended: { thermal: 2, junction: 3, storage: 3 },
} as const;

function mechanisms(config: DspSlotConfig, thermal: 0 | 2, junction: JunctionConfig['model'], storage: StorageConfig['model']): DspSlotConfig {
  const tx = getTransistorMeta(config.transistorId);
  const custom = config.customTransistor;
  const ceb = custom ? custom.parameters[24] : tx.hasCeb ? tx.cebPf * 1e-12 : null;
  const ccb = custom ? custom.parameters[25] : tx.hasCcb ? tx.ccbPf * 1e-12 : null;
  const depletion = (zeroBiasF: number | null) => ({ zeroBiasF: zeroBiasF ?? 0, potentialV: .25, grading: 1 / 3, forwardCoefficient: .5 });
  return {
    ...config,
    engine: 'gp-ac',
    thermal: thermal ? { ...DEFAULT_THERMAL, model: thermal, temperatureK: 313.15 } : undefined,
    junctions: junction ? { model: junction, anchor: 2, eb: depletion(ceb), cb: depletion(ccb) } : undefined,
    storage: storage ? { modelVersion: 1, model: storage, hypothesis: 0, tfSeconds: 30e-9, trSeconds: 300e-9 } : undefined,
  };
}

export function applyQualityProfile(config: DspSlotConfig, name: keyof typeof QUALITY_PROFILES): DspSlotConfig {
  const { thermal, junction, storage } = QUALITY_PROFILES[name];
  return mechanisms(config, thermal, junction, storage);
}

export function selectedQualityProfile(config: DspSlotConfig): keyof typeof QUALITY_PROFILES | 'Custom' {
  if (config.engine !== 'gp-ac') return 'Custom';
  for (const name of Object.keys(QUALITY_PROFILES) as Array<keyof typeof QUALITY_PROFILES>) {
    const expected = applyQualityProfile(config, name);
    if (JSON.stringify(config.thermal?.model ? config.thermal : undefined) === JSON.stringify(expected.thermal) &&
        JSON.stringify(config.junctions?.model ? config.junctions : undefined) === JSON.stringify(expected.junctions) &&
        JSON.stringify(config.storage?.model ? config.storage : undefined) === JSON.stringify(expected.storage)) return name;
  }
  return 'Custom';
}

const base: DspSlotConfig = { ...NOMINAL_DEFAULT_CONFIG, engine: 'gp-ac', oversampling: 4, optimizationPolicy: 'exact' };
const passive: DspSlotConfig = { ...base, pickup: PICKUP_PROFILES[0].config, rangeNf: 22, bypassOhms: 220 };
const candidate = (name: string, config: DspSlotConfig) => ({ name, config });
const extended = applyQualityProfile(passive, 'Extended');

const physicalExtensions = [
  candidate('T0/J0/S0', base),
  candidate('T2/J0/S0', mechanisms(base, 2, 0, 0)),
  candidate('T0/J1/S0', mechanisms(base, 0, 1, 0)),
  candidate('T0/J2/S0', mechanisms(base, 0, 2, 0)),
  candidate('T0/J3/S0', mechanisms(base, 0, 3, 0)),
  candidate('T0/J0/S1', mechanisms(base, 0, 0, 1)),
  candidate('T0/J0/S2', mechanisms(base, 0, 0, 2)),
  candidate('T0/J0/S3', mechanisms(base, 0, 0, 3)),
  candidate('T0/J3/S3', mechanisms(base, 0, 3, 3)),
  candidate('T2/J3/S3', mechanisms(base, 2, 3, 3)),
];
const transparency = [
  candidate('Extended · reference processing', { ...extended, optimizationPolicy: 'reference' }),
  candidate('Extended · exact processing', extended),
];
const musical = [
  candidate('Classic · T0/J0/S0', applyQualityProfile(passive, 'Classic')),
  candidate('Physical · T0/J2/S1', applyQualityProfile(passive, 'Physical')),
  candidate('Extended · T2/J3/S3', extended),
];

export const M105_LISTENING_SESSIONS = [
  { title: 'M10.5 A · Physical Extensions', candidates: physicalExtensions,
    note: 'OC44 #2, Legacy source. Start with T2, J2 and S1, then compare the pair and full model.' },
  { title: 'M10.5 B · Optimization Transparency', candidates: transparency,
    note: 'Same circuit and oversampling in both slots. Compare the reference and exact numerical paths.' },
  { title: 'M10.5 C · Musical Profiles', candidates: musical,
    note: 'Same passive pickup, Range, Character and oversampling. The synthetic input represents pickup excitation in this session.' },
];

export const M105_PACK_CANDIDATES = [
  physicalExtensions[0], physicalExtensions[1], physicalExtensions[3], physicalExtensions[5], ...musical.slice(0, 2), ...transparency,
];
