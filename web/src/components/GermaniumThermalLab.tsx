import { ThermalPlots } from './ThermalPlots';
import { useState } from 'react';
import { DEFAULT_THERMAL, THERMAL_MODELS } from '../state/thermal';
import { DcOperatingPoint, DspSlotConfig, ThermalConfig, ThermalState } from '../state/types';

const coefficientLabels: Record<keyof ThermalConfig['coefficients'], string> = {
  transportActivationEv: 'Is activation (eV)', transportExponent: 'Is temperature exponent',
  emitterLeakageActivationEv: 'Ise activation (eV)', emitterLeakageExponent: 'Ise temperature exponent',
  collectorLeakageActivationEv: 'Isc activation (eV)', collectorLeakageExponent: 'Isc temperature exponent',
  betaExponent: 'Beta exponent',
};
const celsius = (k: number) => (k - 273.15).toFixed(2);
const display = (n: number, unit = '') => `${n.toPrecision(6)} ${unit}`;

export function GermaniumThermalLab({ config, state, dc, pending, ready, onApply }: {
  config: DspSlotConfig; state?: ThermalState; dc?: DcOperatingPoint; pending: boolean; ready: boolean;
  onApply: (thermal: ThermalConfig | undefined, search?: boolean) => void;
}) {
  const original = config.thermal ?? DEFAULT_THERMAL;
  const [draft, setDraft] = useState<ThermalConfig>(original);
  const [rebiased, setRebiased] = useState(original.bias.mode === 'rebiased');
  const [experimental, setExperimental] = useState(original.temperatureK < 283.15 || original.temperatureK > 318.15);
  const [temperature, setTemperature] = useState(celsius(original.temperatureK));
  const supported = config.engine === 'gp-ac' || config.engine === 'gp-dc';
  const nominalK = state?.referenceK ?? DEFAULT_THERMAL.temperatureK;
  const qualifiedFamily = ['oc44-01', 'oc44-02', 'oc44-03', 'ac128-01'].includes(config.transistorId);
  const allowed = temperature !== '' && Number(temperature) >= (experimental ? 0 : 10) &&
    Number(temperature) <= (experimental ? 60 : 45);
  const next = { ...draft, temperatureK: Number(temperature) + 273.15 };
  const showExperimental = experimental || !qualifiedFamily ||
    Object.keys(coefficientLabels).some(k => {
      const key = k as keyof ThermalConfig['coefficients'];
      return draft.coefficients[key] !== DEFAULT_THERMAL.coefficients[key];
    });
  return <section className="panel">
    <h2>Germanium Thermal Lab</h2>
    <p>Externally imposed junction temperature. Reference temperature {celsius(nominalK)} °C.</p>
    {!supported && <p role="status">Select GP-AC or GP-DC to apply a thermal configuration.</p>}
    <fieldset disabled={!ready || !supported}>
      <legend>Thermal configuration</legend>
      <div className="listening-controls">
        <label>Thermal Model <select value={draft.model} onChange={e =>
          setDraft({ ...draft, model: Number(e.target.value) as ThermalConfig['model'] })}>
          {THERMAL_MODELS.map((label, id) => <option key={label} value={id}>{label}</option>)}
        </select></label>
        <label>Junction Temperature (°C) <input type="number" min={experimental ? 0 : 10}
          max={experimental ? 60 : 45} step="0.1" value={temperature}
          onChange={e => setTemperature(e.target.value)} /></label>
        <label><input type="checkbox" checked={experimental} onChange={e => setExperimental(e.target.checked)} />
          Experimental range (0–60 °C)</label>
        <label>Bias Mode <select value={rebiased ? 'rebiased' : 'uncompensated'}
          onChange={e => setRebiased(e.target.value === 'rebiased')}>
          <option value="uncompensated">Uncompensated</option>
          <option value="rebiased">Rebiased</option>
        </select></label>
        {showExperimental && <p>Exploratory configuration. Some combinations lack dynamic qualification.</p>}
        <details>
          <summary>Advanced Thermal Coefficients</summary>
          <p>Engineering hypotheses for all specimens. Activation energies range from 0 to 1.5 eV and exponents from −10 to 10.
            T3 uses the T2 equations with an optional temperature exponent for beta.</p>
          <div className="listening-controls">
            {Object.entries(coefficientLabels).map(([name, label]) => {
              const key = name as keyof ThermalConfig['coefficients'];
              const activation = name.endsWith('ActivationEv');
              return <label key={name}>{label} <input type="number" step="0.01"
                min={activation ? 0 : -10} max={activation ? 1.5 : 10} value={draft.coefficients[key]}
                onChange={e => setDraft({ ...draft, coefficients: {
                  ...draft.coefficients, [key]: e.target.valueAsNumber,
                } })} /></label>;
            })}
            <button className="btn" onClick={() => setDraft({ ...draft, coefficients: DEFAULT_THERMAL.coefficients })}>Default coefficients</button>
          </div>
        </details>
        <button className="btn primary" disabled={!allowed} onClick={() =>
          onApply({ ...next, bias: { mode: 'uncompensated' } }, rebiased)}>Apply Thermal Configuration</button>
        <button className="btn" onClick={() => setTemperature(celsius(nominalK))}>Set Reference Temperature</button>
        <button className="btn" onClick={() => setDraft({ ...draft, model: 0 })}>Select Reference Model</button>
        <button className="btn" onClick={() => onApply({ ...original, bias: { mode: 'uncompensated' } })}>Restore Reference Bias</button>
        <button className="btn" onClick={() => onApply(undefined)}>Restore Reference</button>
      </div>
    </fieldset>
    <output aria-label="Thermal application status">{pending ? 'Awaiting DSP confirmation' : ready ? 'Applied' : 'Start Audio Engine'}</output>
    {supported && state && dc && <dl className="listening-controls">
      {Object.entries({
        'Requested junction': `${celsius(state.requestedK)} °C`, 'Applied junction': `${celsius(state.appliedK)} °C`,
        Vt: display(state.vt, 'V'), Is: display(state.is, 'A'), Ise: display(state.ise, 'A'),
        Isc: display(state.isc, 'A'), BetaF: display(state.betaF), BetaR: display(state.betaR),
        Vb: display(dc.vb, 'V'), Ve: display(dc.ve, 'V'), Vc: display(dc.vc, 'V'),
        Veb: display(dc.veb, 'V'), Vcb: display(dc.vcb, 'V'), Vec: display(dc.vec, 'V'),
        Ib: display(dc.ib, 'A'), Ic: display(dc.ic, 'A'), Ie: display(dc.ie, 'A'),
        'Reference R2': display(state.referenceR2, 'Ω'), 'Effective R2': display(state.effectiveR2, 'Ω'),
        ...(state.rebiased ? { 'Target Vc': display(state.targetVc, 'V'), 'Rebias residual': display(state.residualVc, 'V') } : {}),
      }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    <ThermalPlots />
  </section>;
}
