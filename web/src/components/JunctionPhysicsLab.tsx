import { useEffect, useRef, useState } from 'react';
import { NOMINAL_DEFAULT_CONFIG } from '../state/presets';
import { getTransistorMeta } from '../state/transistors';
import { DcOperatingPoint, DepletionParameters, DspSlotConfig, JunctionConfig } from '../state/types';
import { applyFullConfigToHandle, evaluateDepletion, RangemasterWasmModule, readDcOpFromPtr } from '../wasm/rangemasterWasm';

const modes = ['Constant reference', 'Nonlinear emitter-base', 'Nonlinear collector-base', 'Nonlinear pair'];
const fields = [
  { key: 'zeroBiasF', label: 'Cj0 (pF)', scale: 1e12, min: 0, max: 2000 },
  { key: 'potentialV', label: 'Vj (V)', scale: 1, min: .1, max: 1 },
  { key: 'grading', label: 'm', scale: 1, min: 0, max: 1 },
  { key: 'forwardCoefficient', label: 'FC', scale: 1, min: 0, max: .9 },
] as const;

export function defaultDepletion(pf: number): DepletionParameters {
  return { zeroBiasF: pf * 1e-12, potentialV: .25, grading: 1/3, forwardCoefficient: .5 };
}

function Curve({ label, series, unit }: { label: string; series: number[]; unit: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || series.length < 2) return;
    const lo = Math.min(0, ...series), hi = Math.max(0, ...series), span = hi - lo || 1;
    ctx.clearRect(0, 0, 320, 105);
    ctx.fillStyle = '#252525';
    ctx.fillRect(0, 0, 320, 105);
    ctx.beginPath();
    ctx.strokeStyle = '#ff8a37';
    series.forEach((value, i) => {
      const x = 8 + i * 304 / (series.length - 1), y = 83 - 74 * (value - lo) / span;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#fff7eb';
    ctx.fillText('-8 V', 8, 99);
    ctx.fillText('+0.5 V', 275, 99);
  }, [series]);
  return <figure><figcaption>{label} · {series[0]?.toPrecision(3)} to {series.at(-1)?.toPrecision(3)} {unit}</figcaption>
    <canvas ref={canvas} width={320} height={105} aria-label={label} /></figure>;
}

export function JunctionPhysicsLab({ config, module, rate, dc, sample, onApply }: {
  config: DspSlotConfig; module?: RangemasterWasmModule | null; rate?: number; dc?: DcOperatingPoint;
  sample?: number[]; onApply: (j: JunctionConfig | undefined) => void;
}) {
  const tx = getTransistorMeta(config.transistorId);
  const custom = config.customTransistor;
  const ceb = custom ? custom.parameters[24] : tx.hasCeb ? tx.cebPf * 1e-12 : null;
  const ccb = custom ? custom.parameters[25] : tx.hasCcb ? tx.ccbPf * 1e-12 : null;
  const ebPf = (ceb ?? 0) * 1e12, cbPf = (ccb ?? 0) * 1e12;
  const [draft, setDraft] = useState<JunctionConfig>(() => config.junctions ?? {
    model: 0, anchor: 0, eb: defaultDepletion(ebPf), cb: defaultDepletion(cbPf),
  });
  const [error, setError] = useState('');
  const [curves, setCurves] = useState<ReturnType<typeof evaluateDepletion>[]>();
  const [anchorV, setAnchorV] = useState<number[]>();
  useEffect(() => {
    if (config.junctions) setDraft(config.junctions);
    else setDraft({ model: 0, anchor: 0, eb: defaultDepletion(ebPf), cb: defaultDepletion(cbPf) });
    if (!module || !config.junctions) { setCurves(undefined); return; }
    const { eb, cb, model } = config.junctions;
    const sweep = Array.from({length: 241}, (_, i) => -8 + i * 8.5 / 240);
    setCurves([eb, cb].map((p, k) => evaluateDepletion(module,
      config.gpAblation.enableJunctionCaps && (model & (1 << k)) ? p :
        { ...p, zeroBiasF: config.gpAblation.enableJunctionCaps ? ([ceb, ccb][k] ?? 0) : 0, grading: 0 }, sweep)));
  }, [module, config.junctions, config.gpAblation.enableJunctionCaps, ceb, ccb, ebPf, cbPf]);

  function apply() {
    if (!module || !rate) return;
    if (draft.model === 0) { onApply(undefined); return; }
    const h = module._rangemaster_create(), ptr = module._malloc(128);
    try {
      if (!h || !ptr) throw new Error('Junction candidate allocation failed');
      let voltages: number[] | undefined;
      if (draft.anchor === 1) {
        const nominal = { ...NOMINAL_DEFAULT_CONFIG, transistorId: tx.id, customTransistor: custom };
        if (!applyFullConfigToHandle(module, h, nominal).ok || module._rangemaster_prepare(h, rate, 128) !== 1)
          throw new Error('Nominal operating point could not be prepared');
        module._rangemaster_get_dc_operating_point(h, ptr);
        const reference = readDcOpFromPtr(module, ptr);
        voltages = [reference.veb, reference.vcb];
      }
      const resolve = (p: DepletionParameters, pf: number, voltage?: number) => {
        if (draft.anchor === 2) return p;
        const reference = pf * 1e-12;
        const factor = voltage === undefined ? 1 :
          evaluateDepletion(module, { ...p, zeroBiasF: 1e-12 }, [voltage])[0].capacitance / 1e-12;
        return { ...p, zeroBiasF: reference / factor };
      };
      const next = { ...draft, eb: resolve(draft.eb, ebPf, voltages?.[0]),
        cb: resolve(draft.cb, cbPf, voltages?.[1]) };
      const valid = applyFullConfigToHandle(module, h, { ...config, junctions: next });
      if (!valid.ok || module._rangemaster_prepare(h, rate, 128) !== 1)
        throw new Error(valid.error ?? 'Junction candidate failed electrical preparation');
      setAnchorV(voltages);
      setDraft(next);
      setError('');
      onApply(next);
    } catch (err) { setError(String(err)); }
    finally { if (ptr) module._free(ptr); if (h) module._rangemaster_destroy(h); }
  }

  return <section className="panel">
    <details>
      <summary>Junction Physics Lab</summary>
      <div className="listening-controls">
        <label>Junction Model <select value={draft.model} onChange={e => setDraft({ ...draft, model: Number(e.target.value) as JunctionConfig['model'] })}>
          {modes.map((label, i) => <option key={label} value={i}>J{i} · {label}</option>)}
        </select></label>
        <label>Parameter Anchoring <select value={draft.anchor} onChange={e => setDraft({ ...draft, anchor: Number(e.target.value) as JunctionConfig['anchor'] })}>
          <option value={0}>Zero-bias hypothesis</option><option value={1}>Nominal operating point</option><option value={2}>Explicit hypothesis</option>
        </select></label>
        {(['eb', 'cb'] as const).map((key, i) => <fieldset key={key}>
          <legend>{i ? 'Collector-base' : 'Emitter-base'}</legend>
          <p>{[ceb, ccb][i] != null ? `Nominal capacitance: ${[ebPf, cbPf][i]} pF` : 'Nominal capacitance unavailable'}. Vj, m and FC are hypotheses. Cj0 is {draft.anchor === 2 ? 'explicit' : 'derived on Apply'}.</p>
          {fields.map(({ key: field, label, scale, min, max }) => <label key={field} className="control-label">
            {label} <input type="number" step="any" min={min} max={max} value={Number.isFinite(draft[key][field]) ? Number((draft[key][field] * scale).toPrecision(14)) : ''}
              disabled={(field === 'zeroBiasF' && draft.anchor !== 2) || [ceb, ccb][i] == null}
              onChange={e => setDraft({ ...draft, [key]: { ...draft[key], [field]: e.target.valueAsNumber / scale } })} />
          </label>)}
        </fieldset>)}
        <div>
          <button className="btn" disabled={!module || config.engine !== 'gp-ac'} onClick={apply}>Apply junction model</button>
          <button className="btn" disabled={!config.junctions} onClick={() => { setCurves(undefined); setAnchorV(undefined); setDraft({ ...draft, model: 0 }); onApply(undefined); }}>Restore Constant Junctions</button>
        </div>
        {config.engine !== 'gp-ac' && <p>J1–J3 are available in GP-AC.</p>}
        {!config.gpAblation.enableJunctionCaps && <p>Junction capacitances are disabled by GP ablation.</p>}
        {error && <p role="alert">{error}</p>}
        {anchorV && <p>Nominal anchor · EB {anchorV[0].toFixed(5)} V · CB {anchorV[1].toFixed(5)} V</p>}
        {dc && <p>DC · EB {dc.veb.toFixed(5)} V · CB {dc.vcb.toFixed(5)} V</p>}
        {sample && <div className="thermal-plots">
          <p>Last accepted internal sample · θ {sample[14]} · T{config.thermal?.model ?? 0}</p>
          <table><thead><tr><th>Junction</th><th>Voltage (V)</th><th>Differential C (pF)</th><th>Charge (pC)</th><th>Displacement (µA)</th></tr></thead>
            <tbody>{['EB', 'CB'].map((label, i) => <tr key={label}><th>{label}</th>
              {[sample[i], sample[i+2]*1e12, sample[i+4]*1e12, sample[i+6]*1e6].map((x, k) => <td key={k}>{x.toPrecision(5)}</td>)}</tr>)}</tbody></table>
          <p>Conductive B/C/E (µA) · {sample.slice(8, 11).map(x => (x*1e6).toPrecision(5)).join(' / ')}</p>
          <p>Total B/C/E (µA) · {sample.slice(11, 14).map(x => (x*1e6).toPrecision(5)).join(' / ')}</p>
        </div>}
        {curves?.map((series, i) => <div className="thermal-plots" key={i}>
          <Curve label={`${i ? 'CB' : 'EB'} differential C–V`} series={series.map(x => x.capacitance * 1e12)} unit="pF" />
          <Curve label={`${i ? 'CB' : 'EB'} Q–V`} series={series.map(x => x.charge * 1e12)} unit="pC" />
        </div>)}
        <details className="thermal-plots">
          <summary>Offline circuit comparisons</summary>
          <p>Native internal-rate traces and 10 mV frequency sweeps. The charge, current and transient plots use the OC44 #2 burst at 40 °C.</p>
          <img loading="lazy" width="940" style={{ maxWidth: '100%', height: 'auto' }}
            src={`${import.meta.env.BASE_URL}research/m102/circuit-diagnostics.png`}
            alt="Emitter-base charge versus voltage, base current decomposition, J3 minus J0 burst residual, and gain differences for three sources." />
          <img loading="lazy" width="940" style={{ maxWidth: '100%', height: 'auto' }}
            src={`${import.meta.env.BASE_URL}research/m102/harmonics-and-temperature.png`}
            alt="J0 to J3 harmonics and the differential capacitance range in three modeled temperature and pickup conditions." />
        </details>
      </div>
    </details>
  </section>;
}
