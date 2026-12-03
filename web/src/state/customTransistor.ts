import { TRANSISTOR_CATALOG } from './transistors';
import type { JunctionConfig, StorageConfig, ThermalConfig } from './types';

export const PARAMETER_FIELDS = [
  ['Tref', 'K', 1], ['EM Is', 'µA', 1e6], ['EM BetaF', '1', 1], ['EM BetaR', '1', 1],
  ['EM Nf', '1', 1], ['EM Nr', '1', 1], ['EM Vt', 'mV', 1e3],
  ['GP Is', 'µA', 1e6], ['GP BetaF', '1', 1], ['GP BetaR', '1', 1],
  ['GP Nf', '1', 1], ['GP Nr', '1', 1], ['GP Vt', 'mV', 1e3],
  ['Vaf', 'V', 1], ['Var', 'V', 1], ['Ikf', 'mA', 1e3], ['Ikr', 'mA', 1e3],
  ['Ise', 'nA', 1e9], ['Isc', 'nA', 1e9], ['Ne', '1', 1], ['Nc', '1', 1],
  ['Rb', 'Ω', 1], ['Re', 'Ω', 1], ['Rc', 'Ω', 1], ['Ceb', 'pF', 1e12], ['Ccb', 'pF', 1e12],
] as const;

export const CLASSIFICATIONS = ['Measured', 'Published', 'Fitted', 'Derived', 'Hypothetical', 'User-defined', 'Unknown'] as const;
export interface Provenance {
  classification: typeof CLASSIFICATIONS[number];
  reference?: string;
  conditions?: string;
  notes?: string;
}

export interface CustomTransistorProfile {
  schemaVersion: 1;
  profileId: string;
  name: string;
  parentProfileId: string;
  deviceFamily: 'OC44' | 'AC128';
  supportedModels: ['EM', 'GP'];
  units: 'SI';
  parameters: (number | null)[];
  parameterProvenance: Provenance[];
  hypotheses?: { thermal: ThermalConfig; junctions: JunctionConfig; storage: StorageConfig };
  notes: string;
}

export function validateCustomProfile(value: unknown): asserts value is CustomTransistorProfile {
  const p = value as CustomTransistorProfile | undefined;
  const parent = TRANSISTOR_CATALOG.find(t => t.id === p?.parentProfileId);
  const short = (s: unknown, limit: number) => typeof s === 'string' && s.length <= limit;
  if (!p || p.schemaVersion !== 1 || p.units !== 'SI' || !parent || p.deviceFamily !== parent.family ||
      !short(p.profileId, 80) || !p.profileId.startsWith('custom-') || !short(p.name, 100) || !p.name.trim() ||
      JSON.stringify(p.supportedModels) !== '["EM","GP"]' || !short(p.notes, 4000) ||
      !Array.isArray(p.parameters) || p.parameters.length !== PARAMETER_FIELDS.length ||
      !Array.isArray(p.parameterProvenance) || p.parameterProvenance.length !== PARAMETER_FIELDS.length) {
    throw new Error('Invalid custom profile schema');
  }
  if (!p.parameters.every((n, i) => typeof n === 'number' && Number.isFinite(n) || i >= 24 && n === null) ||
      !p.parameterProvenance.every(x => x && CLASSIFICATIONS.includes(x.classification) &&
        [x.reference, x.conditions, x.notes].every(s => s === undefined || short(s, 1000)))) {
    throw new Error('Invalid custom profile parameters or provenance');
  }
  if (p.hypotheses !== undefined) {
    const t = p.hypotheses?.thermal, j = p.hypotheses?.junctions, s = p.hypotheses?.storage;
    const finite = (...values: unknown[]) => values.every(x => typeof x === 'number' && Number.isFinite(x));
    const c = t?.coefficients;
    if (!t || t.modelVersion !== 1 || t.rebiasVersion !== 1 || ![0, 1, 2, 3].includes(t.model) ||
        t.bias?.mode !== 'uncompensated' || !c ||
        !finite(t.temperatureK, c.transportActivationEv, c.transportExponent, c.emitterLeakageActivationEv,
          c.emitterLeakageExponent, c.collectorLeakageActivationEv, c.collectorLeakageExponent, c.betaExponent) ||
        !j || ![0, 1, 2, 3].includes(j.model) || ![0, 1, 2].includes(j.anchor) ||
        ![j.eb, j.cb].every(d => d && finite(d.zeroBiasF, d.potentialV, d.grading, d.forwardCoefficient)) ||
        !s || s.modelVersion !== 1 || ![0, 1, 2, 3].includes(s.model) || ![0, 1].includes(s.hypothesis) ||
        !finite(s.tfSeconds, s.trSeconds)) throw new Error('Invalid profile hypotheses');
  }
}

export function profileFromCatalog(id: string, parameters: (number | null)[], name?: string): CustomTransistorProfile {
  const parent = TRANSISTOR_CATALOG.find(t => t.id === id);
  if (!parent) throw new Error('Unknown catalog specimen');
  const parameterProvenance: Provenance[] = parameters.map((n, i) => ({
    classification: n === null ? 'Unknown' : i === 0 || i === 6 || i === 12 || i >= 24 ? 'Published' : 'Fitted',
    reference: parent.citation,
    conditions: parent.extractionMethod,
  }));
  return { schemaVersion: 1, profileId: 'custom-' + crypto.randomUUID(), name: name ?? parent.label + ' experiment',
    parentProfileId: id, deviceFamily: parent.family, supportedModels: ['EM', 'GP'],
    units: 'SI', parameters, parameterProvenance, notes: '' };
}
