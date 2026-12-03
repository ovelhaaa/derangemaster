import { useEffect, useMemo, useRef, useState } from 'react';
import { CLASSIFICATIONS, CustomTransistorProfile, PARAMETER_FIELDS, profileFromCatalog,
  validateCustomProfile } from '../state/customTransistor';
import { BenchExperiment, BenchRequest, BenchResult } from '../state/transistorBench';
import { TRANSISTOR_CATALOG } from '../state/transistors';
import { DEFAULT_THERMAL } from '../state/thermal';
import type { DspSlotConfig, SlotId } from '../state/types';
import { BenchHeatmap, BenchPlot, PlotTrace, SPECIMEN_COLORS } from './TransistorBenchPlot';
import { BenchMeasurement, interpolateMeasurement, parseBenchMeasurement } from '../state/benchMeasurements';

const LIBRARY = 'derangemaster.m104.profiles';
const TABS = ['Overview', 'Curve Tracer', 'Leakage & Thermal', 'Junctions & Charge', 'AC Analysis',
  'Pulse & Recovery', 'Parameters', 'Compare', 'Measurements'] as const;
type Tab = typeof TABS[number];
type Metric = { key: string; unit: string; value: (row: number[]) => number; x?: (row: number[]) => number };
const col = (key: string, unit: string, index: number, scale = 1): Metric =>
  ({ key, unit, value: r => r[index] * scale });
const ic = col('Ic', 'µA', 9, 1e6);
const ib = col('Ib', 'µA', 8, 1e6);
const ie = col('Ie', 'µA', 10, 1e6);
const beta: Metric = { key: 'Effective beta', unit: '1', value: r => Math.abs(r[8]) > 1e-9 ? r[9] / r[8] : NaN };
const resistance = (name: string, g: (r: number[]) => number): Metric => ({
  key: name, unit: 'Ω', value: r => Math.abs(g(r)) > 1e-12 ? 1 / g(r) : NaN,
});
const outputSlope = col('Output slope at fixed Ib', 'µS', 46, 1e6);
const outputResistance = resistance('Differential output resistance at fixed Ib', r => r[46]);
const acMetrics = [
  ...[[30, 'Current gain', '1'], [32, 'Loaded voltage gain', '1'], [34, 'Loaded input admittance', 'S'],
    [36, 'Output admittance (VB AC grounded)', 'S'], [38, 'Transconductance (VC AC grounded)', 'S']].flatMap(([i, label, unit]) => {
    const index = Number(i);
    return [
      { key: String(label), unit: String(unit), value: (r: number[]) => Math.hypot(r[index], r[index + 1]) },
      { key: label + ' phase', unit: '°', value: (r: number[]) => Math.atan2(r[index + 1], r[index]) * 180 / Math.PI },
    ];
  }),
];
const chargeMetrics = (k: number): Metric[] => [
  col('Total differential capacitance', 'pF', k ? 27 : 24, 1e12),
  col('Depletion capacitance', 'pF', 28 + k, 1e12),
  { key: 'Diffusion capacitance', unit: 'pF', value: r => (r[k ? 27 : 24] - r[28 + k]) * 1e12 },
  { key: 'Total charge', unit: 'pC', value: r => (r[20 + k] + r[22 + k]) * 1e12 },
  col('Depletion charge', 'pC', 20 + k, 1e12), col('Forward diffusion charge', 'pC', 22, 1e12),
  col('Reverse diffusion charge', 'pC', 23, 1e12),
  col('dQeb/dVcb', 'pF', 25, 1e12), col('dQcb/dVeb', 'pF', 26, 1e12),
];
const PLOTS: Record<BenchExperiment, { name: string; x: string; metrics: Metric[] }> = {
  output: { name: 'Output · fixed Ib', x: 'Vec (V)', metrics: [ic, outputSlope, outputResistance] },
  early: { name: 'Early · fixed Ib', x: 'Vec (V)', metrics: [ic, outputSlope, outputResistance] },
  transfer: { name: 'Transfer · fixed Vcb', x: 'Veb (V)', metrics: [ic, ib, ie, beta,
    { ...beta, key: 'Effective beta vs Ic', x: r => r[9] * 1e6 },
    { ...col('Transconductance vs Ic', 'mS', 38, 1e3), x: r => r[9] * 1e6 }] },
  input: { name: 'Input · Vcb families', x: 'Veb (V)', metrics: [ib,
    resistance('Intrinsic differential input resistance', r => -r[16] - r[18]),
    col('Nonideal EB current', 'µA', 12, 1e6)] },
  icbo: { name: 'ICBO · emitter open', x: 'Reverse CB bias (V)', metrics: [ic] },
  iceo: { name: 'ICEO · base open', x: 'Reverse CE bias (V)', metrics: [ic] },
  'icbo-temperature': { name: 'ICBO vs temperature', x: 'Temperature (K)', metrics: [ic, col('Is', 'µA', 41, 1e6),
    col('Ise', 'nA', 42, 1e9), col('Isc', 'nA', 43, 1e9), col('Vt', 'mV', 40, 1e3),
    col('BetaF', '1', 44), col('BetaR', '1', 45)] },
  'iceo-temperature': { name: 'ICEO vs temperature', x: 'Temperature (K)', metrics: [ic, col('Is', 'µA', 41, 1e6),
    col('Ise', 'nA', 42, 1e9), col('Isc', 'nA', 43, 1e9), col('Vt', 'mV', 40, 1e3),
    col('BetaF', '1', 44), col('BetaR', '1', 45)] },
  bias: { name: 'Rangemaster bias drift', x: 'Temperature (K)', metrics: [col('Vc', 'V', 6), col('Vb', 'V', 4),
    col('Ve', 'V', 5), ic, col('Dissipation', 'mW', 11, 1e3), col('DC swing margin', 'V', 7),
    col('Collector bias shift', 'V', 12)] },
  eb: { name: 'EB · fixed Vcb', x: 'Veb (V)', metrics: chargeMetrics(0) },
  cb: { name: 'CB · fixed Veb', x: 'Vcb (V)', metrics: chargeMetrics(1) },
  surface: { name: 'Junction-voltage heatmap', x: 'Veb (V)', metrics: [ic, beta,
    { key: 'Qeb', unit: 'pC', value: r => (r[20] + r[22]) * 1e12 },
    { key: 'Qcb', unit: 'pC', value: r => (r[21] + r[23]) * 1e12 }] },
  ac: { name: 'Common-emitter AC', x: 'Frequency (Hz)', metrics: acMetrics },
  pulse: { name: 'Saturation step · S0–S3', x: 'Time (µs)', metrics: [col('Vc', 'V', 6), col('Veb', 'V', 4),
    col('Vcb', 'V', 5), ib, ic, col('Qeb', 'pC', 11, 1e12), col('Qcb', 'pC', 12, 1e12), col('Base drive', 'V', 7)] },
  pedal: { name: 'Rangemaster sine response', x: 'Frequency (Hz)', metrics: [
    col('Fundamental gain', 'dB', 4), col('Input impedance magnitude', 'Ω', 5), col('THD through H5', '%', 6),
  ] },
};
const EXPERIMENTS: Partial<Record<Tab, BenchExperiment[]>> = {
  'Curve Tracer': ['output', 'transfer', 'input', 'early'],
  'Leakage & Thermal': ['icbo', 'iceo', 'icbo-temperature', 'iceo-temperature', 'bias'],
  'Junctions & Charge': ['eb', 'cb', 'surface'], 'AC Analysis': ['ac'], Compare: ['output', 'transfer', 'early', 'eb', 'ac', 'icbo-temperature', 'iceo-temperature', 'bias', 'pedal', 'pulse'],
  'Pulse & Recovery': ['pulse'],
};
const SCENARIOS = ['thermal-other', 'thermal-reference', 'early-off'];
const format = (x: number | null | undefined) => x != null && Number.isFinite(x) ? x.toPrecision(5) : '—';
function download(name: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function loadLibrary() {
  try {
    const profiles: unknown = JSON.parse(localStorage.getItem(LIBRARY) ?? '[]');
    if (!Array.isArray(profiles) || profiles.length > 64) throw new Error('Invalid library');
    profiles.forEach(validateCustomProfile);
    return profiles as CustomTransistorProfile[];
  } catch {
    return [];
  }
}

export function TransistorBench({ config, slot, sampleRate, confirmed, onApply }: {
  config: DspSlotConfig;
  slot: SlotId;
  sampleRate: number;
  confirmed?: { config: DspSlotConfig; slot: SlotId };
  onApply: (candidate: DspSlotConfig, slot: SlotId) => void;
}) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [experiment, setExperiment] = useState<BenchExperiment>('output');
  const [metricIndex, setMetric] = useState(0);
  const [library, setLibrary] = useState(loadLibrary);
  const [trash, setTrash] = useState<CustomTransistorProfile[]>([]);
  const [selected, setSelected] = useState(config.customTransistor?.profileId ?? config.transistorId);
  const [draft, setDraft] = useState(config.customTransistor);
  const [spectators, setSpectators] = useState<string[]>([]);
  const [thermal, setThermal] = useState(config.thermal ?? DEFAULT_THERMAL);
  const [junctions, setJunctions] = useState(config.junctions);
  const [storage, setStorage] = useState(config.storage);
  const [engine, setEngine] = useState<DspSlotConfig['engine']>(config.engine === 'gp-dc' || config.engine.startsWith('em') ? config.engine : 'gp-ac');
  const [terminal, setTerminal] = useState(false);
  const [fixed, setFixed] = useState(-4);
  const [reverse, setReverse] = useState(5);
  const [load, setLoad] = useState(10_000);
  const [rebias, setRebias] = useState(false);
  const [pulse, setPulse] = useState([.34, 100, 1000, 5, 5e-6, 300e-9, 300e-9]);
  const [pedalAmplitude, setPedalAmplitude] = useState(.05);
  const [comparisonK, setComparisonK] = useState(313.15);
  const [logY, setLogY] = useState(false);
  const [delta, setDelta] = useState('none');
  const [hidden, setHidden] = useState<string[]>([]);
  const [completed, setCompleted] = useState<{ revision: object; data: BenchResult }>();
  const workerRef = useRef<Worker>();
  const [catalog, setCatalog] = useState<BenchResult['catalog']>();
  const [failure, setFailure] = useState('');
  const [status, setStatus] = useState('');
  const [requestId, bumpRequest] = useState(0);
  const [paused, setPaused] = useState(false);
  const [resolution, setResolution] = useState<{ slot: SlotId; config: DspSlotConfig }>();
  const [inspect, setInspect] = useState<PlotTrace['points'][number]>();
  const [measurement, setMeasurement] = useState<BenchMeasurement>();
  const [matched, setMatched] = useState(false);
  const [measurementMode, setMeasurementMode] = useState('overlay');
  const [measurementTrace, setMeasurementTrace] = useState(0);
  const nextId = useRef(0);
  const active = draft?.profileId === selected ? draft : library.find(p => p.profileId === selected);
  const parent = TRANSISTOR_CATALOG.find(t => t.id === (active?.parentProfileId ?? selected)) ?? TRANSISTOR_CATALOG[1];
  const gp = engine.startsWith('gp');
  const temperatureSweep = experiment.endsWith('temperature') || experiment === 'bias';
  const deltaMode = tab === 'Compare' ? delta : 'none';
  const params = active?.parameters ?? catalog?.[parent.index];
  const selectedLabel = active?.name ?? parent.label;
  const baseConfig = useMemo<DspSlotConfig>(() => ({
    ...config, engine, transistorId: parent.id, customTransistor: active,
    thermal: gp ? { ...thermal, bias: { mode: 'uncompensated' } } : undefined,
    junctions: engine === 'gp-ac' ? junctions : undefined,
    storage: engine === 'gp-ac' ? storage : undefined,
  }), [config, engine, parent.id, active, thermal, gp, junctions, storage]);
  const specs = useMemo<BenchRequest['configs']>(() => [
    { label: selectedLabel, config: baseConfig },
    ...spectators.filter(id => id !== selected && (SCENARIOS.includes(id) ? gp && (id !== 'thermal-other' || !temperatureSweep) :
      TRANSISTOR_CATALOG.some(t => t.id === id) || library.some(p => p.profileId === id))).map(id => {
      if (id === 'thermal-reference') return { scenarioId: id, label: selectedLabel + ' · T0', config: { ...baseConfig, thermal: undefined } };
      if (id === 'thermal-other' && baseConfig.thermal) return { scenarioId: id, label: selectedLabel + ` · ${comparisonK} K`, config: {
        ...baseConfig, thermal: { ...baseConfig.thermal, temperatureK: comparisonK },
      } };
      if (id === 'early-off') return { scenarioId: id, label: selectedLabel + ' · Early off',
        config: { ...baseConfig, gpAblation: { ...baseConfig.gpAblation, enableEarlyEffect: false } } };
      const customTransistor = library.find(p => p.profileId === id);
      const transistorId = customTransistor?.parentProfileId ?? id;
      const tx = TRANSISTOR_CATALOG.find(t => t.id === transistorId);
      return { label: customTransistor?.name ?? tx?.label ?? id, config: { ...baseConfig, transistorId, customTransistor } };
    }),
  ], [baseConfig, comparisonK, gp, library, selected, selectedLabel, spectators, temperatureSweep]);

  const revision = useMemo(() => ({
    configs: specs, experiment, terminal, fixedVoltage: fixed, reverseVoltage: reverse,
    loadOhms: load, sampleRate, rebias, pulse, pedalAmplitude, requestId, paused,
  }), [specs, experiment, terminal, fixed, reverse, load, sampleRate, rebias, pulse, pedalAmplitude, requestId, paused]);
  const result = completed?.revision === revision ? completed.data : undefined;
  const ready = Boolean(result?.request && !result.error);

  useEffect(() => () => {
    workerRef.current?.terminate();
    workerRef.current = undefined;
  }, []);

  useEffect(() => {
    setInspect(undefined);
    if (revision.paused) return;
    const id = ++nextId.current;
    let busy = false;
    const timer = window.setTimeout(() => {
      const worker = workerRef.current ??= new Worker(
        new URL('../wasm/transistor-bench-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<BenchResult>) => {
        if (data.version !== 1 || data.id !== id) return;
        busy = false;
        setCompleted({ revision, data });
        if (data.catalog) setCatalog(data.catalog);
      };
      worker.onerror = e => {
        busy = false;
        setCompleted({ revision, data: { version: 1, id, catalog: [], series: [], heapBytes: 0, elapsedMs: 0,
          error: e.message || 'Bench worker failed' } });
        worker.terminate();
        workerRef.current = undefined;
      };
      const { requestId: _requestId, paused: _paused, ...configuration } = revision;
      const wasmUrl = new URL(import.meta.env.BASE_URL + 'wasm/rangemaster_dsp.wasm', document.baseURI).href;
      const request: BenchRequest = { ...configuration, version: 1, id, wasmUrl };
      busy = true;
      worker.postMessage(request);
    }, 120);
    return () => {
      clearTimeout(timer);
      if (busy) {
        workerRef.current?.terminate();
        workerRef.current = undefined;
      }
    };
  }, [revision]);

  useEffect(() => { setMatched(false); }, [revision, metricIndex, measurementTrace]);

  function select(id: string) {
    setSelected(id);
    const p = library.find(x => x.profileId === id);
    setDraft(p);
    const tx = TRANSISTOR_CATALOG.find(x => x.id === (p?.parentProfileId ?? id));
    setThermal(p?.hypotheses?.thermal ?? DEFAULT_THERMAL);
    setJunctions(p?.hypotheses?.junctions);
    setStorage(p?.hypotheses?.storage);
    if (!p && tx && id === config.transistorId && !config.customTransistor) {
      setThermal(config.thermal ?? DEFAULT_THERMAL);
      setJunctions(config.junctions);
      setStorage(config.storage);
    }
  }
  function persist(next: CustomTransistorProfile[]) {
    if (next.length > 64) throw new Error('Local library supports 64 custom profiles');
    localStorage.setItem(LIBRARY, JSON.stringify(next));
    setLibrary(next);
  }
  function act(fn: () => void) {
    setFailure('');
    try { fn(); } catch (error) { setFailure(String(error)); }
  }
  function clone(newExperiment = false) {
    if (!params) return;
    const p = profileFromCatalog(parent.id, [...params], newExperiment ? 'New Germanium Experiment' :
      active ? active.name + ' copy' : undefined);
    if (active) {
      p.notes = active.notes;
      p.parameterProvenance = active.parameterProvenance.map(x => ({ ...x }));
    }
    setDraft(p); setSelected(p.profileId); setTab('Parameters');
  }
  const junctionDefaults = {
    model: 0, anchor: 2,
    eb: { zeroBiasF: params?.[24] ?? 0, potentialV: .25, grading: 1/3, forwardCoefficient: .5 },
    cb: { zeroBiasF: params?.[25] ?? 0, potentialV: .25, grading: 1/3, forwardCoefficient: .5 },
  } as const;
  const storageDefaults = { modelVersion: 1, model: 0, hypothesis: 0, tfSeconds: 30e-9, trSeconds: 100e-9 } as const;
  const snapshot = () => active && ({
    ...active, hypotheses: { thermal: { ...thermal, bias: { mode: 'uncompensated' as const } },
      junctions: junctions ?? junctionDefaults, storage: storage ?? storageDefaults },
  });
  function apply(to: SlotId, specimen = 0) {
    act(() => {
      const analyzed = result?.request?.configs[specimen]?.config;
      if (!ready || !analyzed) throw new Error('Wait for a valid bench preparation');
      const candidate = specimen === 0 ? { ...analyzed, customTransistor: snapshot() } : analyzed;
      if (candidate.customTransistor) validateCustomProfile(candidate.customTransistor);
      onApply(candidate, to);
      setResolution({ slot: to, config: candidate });
      setStatus('');
    });
  }
  const plot = PLOTS[experiment], metric = plot.metrics[metricIndex] ?? plot.metrics[0];
  const xKey = metric.x ? 'Ic (µA)' : plot.x;
  const xUnit = xKey.match(/\(([^)]+)\)/)?.[1] ?? '1';
  const originals = (result?.series ?? []).map(s => ({
    label: s.displayLabel, specimen: s.specimen, seriesId: s.seriesId,
    experimentId: s.experimentId, conditionId: s.conditionId,
    points: s.rows.map(row => ({ x: metric.x ? metric.x(row) : experiment === 'cb' ? row[1] : row[0],
      y: row[3] ? metric.value(row) : NaN, row })),
  }));
  const acCrossings = experiment === 'ac' ? originals.map(trace => {
    const gain = (row: number[]) => Math.hypot(row[30], row[31]);
    const crossing = (level: number) => {
      const index = trace.points.findIndex((p, i, a) => i > 0 && gain(p.row) <= level && gain(a[i - 1].row) > level);
      if (index < 1) return undefined;
      const a = trace.points[index - 1], b = trace.points[index];
      const ga = Math.log(gain(a.row) / level), gb = Math.log(gain(b.row) / level);
      return Math.exp(Math.log(a.x) + (Math.log(b.x) - Math.log(a.x)) * ga / (ga - gb));
    };
    return { id: trace.seriesId, name: trace.label, unity: crossing(1), cutoff: crossing(gain(trace.points[0].row) / Math.SQRT2) };
  }) : [];
  const visible = originals.filter(t => !hidden.includes(t.seriesId));
  let traces: PlotTrace[] = deltaMode === 'none' ? visible : visible.filter(t => t.specimen > 0).map(t => {
    const reference = originals.find(o => o.specimen === 0 && o.experimentId === t.experimentId &&
      o.conditionId === t.conditionId);
    return { ...t, points: t.points.map((p, i) => {
      const ref = reference?.points[i];
      const q = ref && ref.x === p.x ? ref.y :
        interpolateMeasurement(p.x, reference?.points ?? []);
      const difference = p.y - q;
      return { ...p, y: deltaMode === 'relative' ? Number.isFinite(q) && q !== 0 ? 100 * difference / Math.abs(q) : NaN :
        deltaMode === 'absolute' ? Math.abs(difference) : difference };
    }) };
  });
  const overlayAllowed = measurement?.experiment === experiment && measurement.metric === metric.key &&
    measurement.xUnit === xUnit && measurement.yUnit === metric.unit;
  if (measurement && matched && overlayAllowed && deltaMode === 'none') {
    const model = originals[measurementTrace]?.points ?? [];
    const measured = measurement.points.map(p => {
      const ref = interpolateMeasurement(p.x, model);
      const error = p.y - ref;
      const y = measurementMode === 'overlay' ? p.y : measurementMode === 'relative' ?
        Number.isFinite(ref) && ref !== 0 ? 100 * error / Math.abs(ref) : NaN : measurementMode === 'absolute' ? Math.abs(error) : error;
      return { x: p.x, y, row: [] };
    });
    traces = [...(measurementMode === 'overlay' ? traces : []), { label: 'Measured data', specimen: 4, points: measured }];
  }
  const unit = deltaMode === 'relative' || (deltaMode === 'none' && matched && overlayAllowed && measurementMode === 'relative') ? '%' : metric.unit;

  function switchTab(next: Tab) {
    setTab(next);
    if (EXPERIMENTS[next] && !EXPERIMENTS[next]?.includes(experiment)) {
      setExperiment(EXPERIMENTS[next]![0]);
      setFixed(next === 'Junctions & Charge' ? -4 : fixed);
      setMetric(0); setHidden([]);
    }
  }
  const applied = resolution && confirmed?.slot === resolution.slot &&
    JSON.stringify(confirmed.config) === JSON.stringify(resolution.config);

  return <section className="panel transistor-bench" aria-label="Virtual Germanium Transistor Bench">
    <div className="bench-heading">
      <div><p className="bench-kicker">RESEARCH / TRANSISTOR</p><h2>Virtual Germanium Transistor Bench</h2></div>
      <div className="bench-actions">
        <button className="btn" disabled={!params} onClick={() => clone()}>Clone to Custom Profile</button>
        <button className="btn" disabled={!active} onClick={() => download('transistor-profile.json', JSON.stringify(snapshot(), null, 2), 'application/json')}>Export profile</button>
        <button className="btn bench-apply" disabled={!ready} onClick={() => apply(slot)}>Use in Rangemaster · {slot}</button>
      </div>
    </div>
    <div className="bench-bar">
      <label>Specimen<select value={selected} onChange={e => select(e.target.value)}>
        {TRANSISTOR_CATALOG.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
        {active && !library.some(p => p.profileId === active.profileId) && <option value={active.profileId}>{active.name} (draft)</option>}
        {library.map(p => <option key={p.profileId} value={p.profileId}>{p.name}</option>)}
      </select></label>
      <label>Model<select value={engine} onChange={e => setEngine(e.target.value as DspSlotConfig['engine'])}>
        <option value="gp-ac">Gummel–Poon AC</option><option value="gp-dc">Gummel–Poon DC</option>
        <option value="em-ac">Ebers–Moll AC</option><option value="em-dc">Ebers–Moll DC</option>
      </select></label>
      <label>Temperature (K)<input type="number" min="273.15" max="333.15" step=".01" disabled={!gp}
        value={thermal.temperatureK} onChange={e => setThermal({ ...thermal, temperatureK: +e.target.value })} /></label>
      <label>Temperature law<select value={thermal.model} disabled={!gp}
        onChange={e => setThermal({ ...thermal, model: +e.target.value as typeof thermal.model })}>
        {[0, 1, 2, 3].map(n => <option key={n} value={n}>T{n}</option>)}
      </select></label>
      <span className="bench-state">{active ? 'Experimental profile' : 'Published catalog'}</span>
      {resolution && <span role="status">{applied ? `DSP confirmed · slot ${resolution.slot}` : `Requested slot ${resolution.slot}`}</span>}
      {status && <span role="status">{status}</span>}
    </div>
    <nav className="bench-tabs" aria-label="Transistor Bench sections">
      {TABS.map(t => <button key={t} className={`btn btn-sm ${tab === t ? 'btn-active' : ''}`} aria-pressed={tab === t}
        onClick={() => switchTab(t)}>{t}</button>)}
    </nav>
    {failure && <p role="alert">{failure}</p>}
    {tab === 'Overview' && <div className="bench-overview">
      <div><h3>{selectedLabel}</h3><p>{parent.citation}</p><p>{parent.extractionMethod}</p>
        <button className="btn" onClick={() => switchTab('Curve Tracer')}>Open Curve Tracer</button></div>
      <dl><dt>Reference temperature</dt><dd>{format(params?.[0])} K</dd><dt>Ceb / Ccb</dt>
        <dd>{format(params?.[24] == null ? null : params[24] * 1e12)} / {format(params?.[25] == null ? null : params[25] * 1e12)} pF</dd>
        <dt>Rangemaster slot</dt><dd>{slot}</dd></dl>
    </div>}
    {tab === 'Parameters' && <div className="bench-editor">
      <div className="bench-actions">
        <button className="btn" disabled={!params} onClick={() => clone(true)}>Create from selected specimen</button>
        {gp && <button className="btn" disabled={!params} onClick={() => {
          if (!params) return;
          const values = [...params];
          values[8] = values[8]! / 2;
          const p = profileFromCatalog(parent.id, values, 'Lower Gain Experiment');
          if (active) p.parameterProvenance = active.parameterProvenance.map(x => ({ ...x }));
          p.parameterProvenance[8] = { classification: 'Hypothetical', notes: 'Half of the selected specimen BetaF' };
          setDraft(p); setSelected(p.profileId);
        }}>Create Lower Gain Experiment</button>}
        <label>Import profile<input type="file" accept=".json,application/json" onChange={async e => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (!file) return;
          try {
            if (file.size > 128_000) throw new Error('Profile exceeds 128 KB');
            const p: unknown = JSON.parse(await file.text()); validateCustomProfile(p);
            const imported = [...library, ...trash].some(x => x.profileId === p.profileId) ? { ...p, profileId: 'custom-' + crypto.randomUUID() } : p;
            setDraft(imported); setSelected(imported.profileId); setThermal(imported.hypotheses?.thermal ?? { ...DEFAULT_THERMAL, temperatureK: imported.parameters[0]! });
            setJunctions(imported.hypotheses?.junctions); setStorage(imported.hypotheses?.storage); setFailure('');
          } catch (error) { setFailure(String(error)); }
        }} /></label>
        <button className="btn" disabled={!active || !ready} onClick={() => act(() => {
          const p = snapshot(); validateCustomProfile(p);
          persist([...library.filter(x => x.profileId !== p.profileId), p]); setDraft(p); setStatus('Profile saved locally');
        })}>Save profile</button>
        <button className="btn" disabled={!active} onClick={() => act(() => {
          if (!active) return;
          const saved = library.find(p => p.profileId === active.profileId);
          persist(library.filter(p => p.profileId !== active.profileId));
          setSpectators(spectators.filter(id => id !== active.profileId));
          if (saved) setTrash([...trash, saved]);
          select(parent.id);
          setStatus('Removed from library. Presets and audio slots keep their embedded snapshot.');
        })}>Delete profile</button>
        <button className="btn" disabled={!trash.length} onClick={() => act(() => {
          const p = trash.at(-1)!;
          persist([...library.filter(x => x.profileId !== p.profileId), p]);
          setTrash(trash.slice(0, -1));
          setDraft(p); setSelected(p.profileId);
          setThermal(p.hypotheses?.thermal ?? DEFAULT_THERMAL);
          setJunctions(p.hypotheses?.junctions); setStorage(p.hypotheses?.storage);
          setStatus('Profile restored');
        })}>Restore last deleted</button>
      </div>
      {active && <div className="bench-actions">
        <label>Profile name<input value={active.name} maxLength={100} onChange={e => setDraft({ ...active, name: e.target.value })} /></label>
        <label>Notes<input value={active.notes} maxLength={4000} onChange={e => setDraft({ ...active, notes: e.target.value })} /></label>
      </div>}
      {[
        ['Conduction', gp ? [7, 8, 9, 10, 11, 12] : [1, 2, 3, 4, 5, 6]], ['Leakage', gp ? [17, 18, 19, 20] : []],
        ['Early effect', gp ? [13, 14] : []], ['High-current rolloff', gp ? [15, 16] : []],
        ['Internal resistances', gp ? [21, 22, 23] : []], ['Junction capacitances', engine.endsWith('ac') ? [24, 25] : []],
        ['Thermal reference', [0]],
      ].map(([title, indices]) => (indices as number[]).length > 0 && <fieldset key={String(title)}>
        <legend>{String(title)}</legend>
        <div className="bench-fields">{(indices as number[]).map(i => {
          const [name, unit, scale] = PARAMETER_FIELDS[i];
          const value = params?.[i];
          const provenance = active?.parameterProvenance[i];
          return <div key={name}>
            <label>{name} ({unit})<input type="number" step="any" disabled={!active} placeholder="Unknown"
              value={value == null || !Number.isFinite(value) ? '' : value * scale} onChange={e => {
                if (!active) return;
                const values = [...active.parameters], info = [...active.parameterProvenance];
                values[i] = e.target.value === '' && i >= 24 ? null : e.target.valueAsNumber / scale;
                info[i] = { classification: values[i] === null ? 'Unknown' : 'User-defined' };
                setDraft({ ...active, parameters: values, parameterProvenance: info });
              }} /></label>
            {active && provenance ? <label>Provenance<select aria-label={name + ' provenance'} value={provenance.classification}
              onChange={e => setDraft({ ...active, parameterProvenance: active.parameterProvenance.map((p, index) =>
                index === i ? { ...p, classification: e.target.value as typeof provenance.classification } : p) })}>
              {CLASSIFICATIONS.map(c => <option key={c}>{c}</option>)}
            </select></label> : <small>{value == null ? 'Unknown' : i === 0 || i === 6 || i === 12 || i >= 24 ? 'Published' : 'Fitted'}</small>}
            {provenance?.reference && <small>{provenance.reference}</small>}
          </div>;
        })}</div>
      </fieldset>)}
      {gp && <fieldset><legend>Thermal coefficients · hypothetical</legend><div className="bench-fields">
        {Object.entries(thermal.coefficients).map(([key, value]) => <label key={key}>{key}
          <input type="number" step="any" value={value} onChange={e =>
            setThermal({ ...thermal, coefficients: { ...thermal.coefficients, [key]: +e.target.value } })} />
        </label>)}
      </div></fieldset>}
      {engine === 'gp-ac' && <fieldset><legend>Depletion · explicit Cj0 hypothesis</legend><div className="bench-fields">
        {(['eb', 'cb'] as const).flatMap(k => ([
          ['zeroBiasF', 'Cj0 (pF)', 1e12], ['potentialV', 'Vj (V)', 1], ['grading', 'm', 1], ['forwardCoefficient', 'FC', 1],
        ] as const).map(([key, label, scale]) => <label key={k + key}>{k.toUpperCase()} {label}
          <input type="number" step="any" value={(junctions ?? junctionDefaults)[k][key] * scale} onChange={e => {
            const p = junctions ?? junctionDefaults;
            setJunctions({ ...p, anchor: 2, [k]: { ...p[k], [key]: +e.target.value / scale } });
          }} /></label>))}
        <label>TF (ns)<input type="number" step="any" value={(storage ?? storageDefaults).tfSeconds * 1e9}
          onChange={e => setStorage({ ...(storage ?? storageDefaults), tfSeconds: +e.target.value * 1e-9 })} /></label>
        <label>TR (ns)<input type="number" step="any" value={(storage ?? storageDefaults).trSeconds * 1e9}
          onChange={e => setStorage({ ...(storage ?? storageDefaults), trSeconds: +e.target.value * 1e-9 })} /></label>
      </div></fieldset>}
    </div>}
    {tab === 'Measurements' && <div className="bench-editor">
      <label>Import measured CSV or JSON<input type="file" accept=".csv,.json" onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (!file) return;
        try {
          const data = parseBenchMeasurement(await file.text(), file.name.toLowerCase().endsWith('.csv'));
          setMeasurement(data); setMatched(false); setMeasurementTrace(0); setFailure('');
          setExperiment(data.experiment);
          setMetric(Math.max(0, PLOTS[data.experiment].metrics.findIndex(m => m.key === data.metric)));
        } catch (error) { setFailure(String(error)); }
      }} /></label>
      {measurement && <>
        <p>{measurement.metric} · {measurement.xUnit} / {measurement.yUnit} · {measurement.points.length} samples</p>
        <p>{measurement.conditions}</p>
        <div className="bench-actions">
          <label>Model curve<select value={measurementTrace} onChange={e => setMeasurementTrace(+e.target.value)}>
            {originals.map((t, i) => <option key={t.seriesId} value={i}>{t.label}</option>)}
          </select></label>
          <label><input type="checkbox" checked={matched} disabled={!overlayAllowed}
            onChange={e => setMatched(e.target.checked)} /> Fixture, bias and temperature match the model</label>
          <label>Display<select value={measurementMode} onChange={e => setMeasurementMode(e.target.value)}>
            <option value="overlay">Overlay</option><option value="residual">Signed residual</option>
            <option value="absolute">Absolute error</option><option value="relative">Relative error</option>
          </select></label>
          <button className="btn" onClick={() => download('raw-measurement.' + measurement.raw.format,
            measurement.raw.text, 'text/plain')}>Export original</button>
        </div>
      </>}
      <form onSubmit={e => {
        e.preventDefault();
        download('specimen-record.json', JSON.stringify({ schemaVersion: 1, ...Object.fromEntries(new FormData(e.currentTarget)) }, null, 2), 'application/json');
      }}><fieldset><legend>Physical specimen record</legend><div className="bench-fields">
        {['Identification', 'Marking', 'Family', 'Manufacturer', 'Temperature (K)', 'Currents and units',
          'Voltages and units', 'Test circuit', 'Instruments', 'Notes'].map(label =>
          <label key={label}>{label}<input name={label} required={label === 'Identification'} /></label>)}
        <button className="btn">Export record</button>
      </div></fieldset></form>
    </div>}
    {(EXPERIMENTS[tab] || tab === 'Measurements' && measurement) && <div className="bench-layout">
      <aside className="bench-sidebar">
        {EXPERIMENTS[tab] && <label>Experiment<select value={experiment} onChange={e => {
          const next = e.target.value as BenchExperiment;
          setExperiment(next); setMetric(0); setHidden([]); setLogY(false);
          if (next === 'cb') setFixed(.12);
          else if (experiment === 'cb') setFixed(-4);
        }}>
          {EXPERIMENTS[tab]?.map(x => <option key={x} value={x}>{PLOTS[x].name}</option>)}
        </select></label>}
        <label>Quantity<select value={metricIndex} onChange={e => setMetric(+e.target.value)}>
          {plot.metrics.map((m, i) => <option key={m.key} value={i}>{m.key}</option>)}
        </select></label>
        {experiment !== 'bias' && experiment !== 'pedal' && <label>Fixture<select value={terminal ? 'terminal' : 'intrinsic'} onChange={e => setTerminal(e.target.value === 'terminal')}>
          <option value="intrinsic">Intrinsic junctions</option><option value="terminal">External terminals</option>
        </select></label>}
        {['transfer', 'input', 'eb', 'cb'].includes(experiment) && <label>Fixed {experiment === 'cb' ? 'Veb' : 'Vcb'} (V)
          <input type="number" step=".01" value={fixed} onChange={e => setFixed(+e.target.value)} /></label>}
        {experiment.endsWith('temperature') && <label>Reverse bias (V)<input type="number" step=".1" value={reverse}
          onChange={e => setReverse(+e.target.value)} /></label>}
        {experiment === 'bias' && <label>Bias mode<select value={Number(rebias)} onChange={e => setRebias(Boolean(+e.target.value))}>
          <option value="0">Uncompensated</option><option value="1">Rebiased · physical R2</option>
        </select></label>}
        {experiment === 'ac' && <label>Collector AC load (Ω)<input type="number" min="1" value={load}
          onChange={e => setLoad(+e.target.value)} /></label>}
        {experiment === 'pedal' && <label>Sine amplitude (FS)<input type="number" min=".001" max="1" step=".01"
          value={pedalAmplitude} onChange={e => setPedalAmplitude(+e.target.value)} /></label>}
        {experiment === 'pulse' && ([
          ['Base pulse amplitude (V)', 1], ['Base drive resistor (Ω)', 1], ['Collector resistor (Ω)', 1],
          ['Supply (V)', 1], ['Hold (µs)', 1e6], ['Rise (ns)', 1e9], ['Fall (ns)', 1e9],
        ] as const).map(([label, scale], i) => <label key={label}>{label}
          <input type="number" step="any" value={pulse[i] * scale}
            onChange={e => setPulse(pulse.map((v, k) => k === i ? +e.target.value / scale : v))} />
        </label>)}
        {engine === 'gp-ac' && <>
          <label>Depletion<select value={junctions?.model ?? 0} onChange={e =>
            setJunctions({ ...(junctions ?? junctionDefaults), model: +e.target.value as typeof junctionDefaults.model | 1 | 2 | 3 })}>
            {[0, 1, 2, 3].map(n => <option key={n} value={n}>J{n}</option>)}
          </select></label>
          {experiment !== 'pulse' && <label>Storage<select value={storage?.model ?? 0} onChange={e =>
            setStorage({ ...(storage ?? storageDefaults), model: +e.target.value as 0 | 1 | 2 | 3 })}>
            {[0, 1, 2, 3].map(n => <option key={n} value={n}>S{n}</option>)}
          </select></label>}
        </>}
        <label><input type="checkbox" checked={logY} onChange={e => setLogY(e.target.checked)} /> Log Y (positive samples)</label>
        {tab === 'Compare' && <>
          <fieldset><legend>Compare up to 3 more</legend>
            {[...TRANSISTOR_CATALOG.map(t => [t.id, t.label]), ...library.map(p => [p.profileId, p.name]),
              ['thermal-reference', 'Same specimen · T0'], ['thermal-other', 'Same specimen · second temperature'],
              ['early-off', 'Same specimen · Early off']]
              .filter(([id]) => id !== selected && (gp || !SCENARIOS.includes(id)) &&
                (id !== 'thermal-other' || !temperatureSweep))
              .map(([id, name]) => <label key={id}>
              <input type="checkbox" checked={spectators.includes(id)} disabled={spectators.length >= 3 && !spectators.includes(id)}
                onChange={e => setSpectators(e.target.checked ? [...spectators, id] : spectators.filter(x => x !== id))} /> {name}
            </label>)}
          </fieldset>
          {gp && !temperatureSweep && spectators.includes('thermal-other') && <label>Comparison temperature (K)
            <input type="number" min="273.15" max="333.15" step=".01" value={comparisonK}
              onChange={e => setComparisonK(+e.target.value)} /></label>}
          <label>Delta<select value={delta} onChange={e => setDelta(e.target.value)}>
            <option value="none">Off</option><option value="signed">Signed difference</option>
            <option value="absolute">Absolute difference</option><option value="relative">Relative difference</option>
          </select></label>
          <button className="btn" disabled={!ready} onClick={() => apply('A')}>Load selected in A</button>
          <button className="btn" disabled={!ready} onClick={() => apply('B')}>Load selected in B</button>
          {specs.slice(1).map((s, i) => <button key={s.scenarioId ?? s.config.customTransistor?.profileId ?? s.config.transistorId} className="btn" disabled={!ready}
            onClick={() => apply('B', i + 1)}>Load {s.label} in B</button>)}
        </>}
      </aside>
      <div className="bench-instrument">
        <div className="bench-actions">
          {experiment === 'bias' || experiment === 'pedal' ? 'Rangemaster circuit' :
            terminal ? 'External terminal fixture' : 'Intrinsic junction fixture'}
          {temperatureSweep && <span>T{thermal.model} · hypothetical thermal coefficients</span>}
          {experiment === 'ac' && <span>Quasi-static linearization at the slot DC point</span>}
          {experiment === 'pulse' && <span>Recovery runs from the end of the falling edge to the first Vc sample at or below off + 10% of the plateau excursion.</span>}
          {experiment === 'pedal' && <span>Direct DSP render · fundamental voltage/current at the input coupling capacitor · harmonics limited by Nyquist</span>}
          {['eb', 'cb', 'surface'].includes(experiment) && <span>J{junctions?.model ?? 0} · S{storage?.model ?? 0} · {['zero bias', 'nominal bias', 'explicit Cj0'][junctions?.anchor ?? 2]}</span>}
        </div>
        {result?.error ? <p role="alert">{result.error}</p> : result ?
          experiment === 'surface' && traces[0] ? <BenchHeatmap trace={traces[0]} unit={unit} onInspect={setInspect} /> :
            <BenchPlot traces={traces} xLabel={xKey} yLabel={`${metric.key} (${unit})`}
              logX={experiment === 'ac' || experiment === 'pedal'} logY={logY} onInspect={setInspect} /> :
          <p role="status">{paused ? 'Sweep cancelled' : 'Calculating with WASM…'}</p>}
        <div className="bench-actions">
          <button className="btn btn-sm" onClick={() => { if (!result && !paused) setPaused(true); else { setPaused(false); bumpRequest(requestId + 1); } }}>
            {!result && !paused ? 'Cancel sweep' : 'Run sweep'}
          </button>
          <button className="btn btn-sm" disabled={!traces.length} onClick={() => download('transistor-curves.csv',
            ['series,x [' + xUnit + '],y [' + unit + '],valid', ...traces.flatMap(t => t.points.map(p =>
              ['"' + t.label.replaceAll('"', '""') + '"', Number.isFinite(p.x) ? p.x : '',
                Number.isFinite(p.y) ? p.y : '', Number(Number.isFinite(p.y))].join(',')))].join('\n'), 'text/csv')}>
            Export curve CSV
          </button>
          <button className="btn btn-sm" disabled={!result?.request} onClick={() => {
            if (!result?.request) return;
            const { wasmUrl: _wasmUrl, ...configuration } = result.request;
            download('transistor-sweep.json', JSON.stringify({ version: 2, configuration, series: result.series }, null, 2), 'application/json');
          }}>Export sweep JSON</button>
          {result && !result.error && <small>{result.elapsedMs.toFixed(1)} ms · {result.heapBytes / 1048576} MiB WASM heap</small>}
        </div>
        <div className="bench-legend">{originals.map(t => <label key={t.seriesId}
          style={{ color: SPECIMEN_COLORS[t.specimen] }}><input type="checkbox" checked={!hidden.includes(t.seriesId)}
            onChange={e => setHidden(e.target.checked ? hidden.filter(x => x !== t.seriesId) : [...hidden, t.seriesId])} />{t.label}</label>)}</div>
        {experiment === 'ac' && acCrossings.map(x => <p key={x.id}>
          {x.name} · |β| = 1 {x.unity ? `near ${format(x.unity)} Hz` : 'outside plotted crossings'}
          {' · '}−3 dB relative to 10 Hz {x.cutoff ? `near ${format(x.cutoff)} Hz` : 'outside plotted crossings'}
        </p>)}
        {inspect && <div className="bench-readout" aria-label="Cursor inspection">
          <span>{xKey} {format(inspect.x)}</span><span>{metric.key} {format(inspect.y)} {unit}</span>
          {inspect.row.length >= 28 && experiment !== 'bias' && <>
            <span>Veb,int {format(inspect.row[4])} V · Vcb,int {format(inspect.row[5])} V</span>
            <span>Veb,ext {format(inspect.row[6])} V · Vcb,ext {format(inspect.row[7])} V</span>
            <span>Ib / Ic / Ie {[8, 9, 10].map(i => format(inspect.row[i] * 1e6)).join(' / ')} µA</span>
            <span>Transport / nonideal EB / nonideal CB {[11, 12, 13].map(i => format(inspect.row[i] * 1e6)).join(' / ')} µA</span>
            <span>Normalized base charge {format(inspect.row[14])}</span>
            <span>Region {['cutoff', 'forward active', 'reverse active', 'saturation'][inspect.row[15]]}</span>
            <span>∂Q/∂V [{[24, 25, 26, 27].map(i => format(inspect.row[i] * 1e12)).join(', ')}] pF</span>
          </>}
        </div>}
      </div>
    </div>}
    {tab === 'Compare' && catalog && <div className="bench-table"><table>
      <thead><tr><th>Nominal parameter</th>{specs.map(s => <th key={s.label}>{s.label}</th>)}</tr></thead>
      <tbody>{PARAMETER_FIELDS.map(([key, unit, scale], i) => <tr key={key}><th>{key} ({unit})</th>{specs.map((s, index) => {
        const p = s.config.customTransistor;
        const t = TRANSISTOR_CATALOG.find(x => x.id === s.config.transistorId);
        const v = p ? p.parameters[i] : t && catalog[t.index]?.[i];
        const effectiveColumn = ({ 7: 41, 8: 44, 9: 45, 12: 40, 17: 42, 18: 43 } as Record<number, number>)[i];
        const effective = result?.series.find(series => series.specimen === index)?.rows
          .find(row => row[3] && Number.isFinite(row[effectiveColumn]))?.[effectiveColumn];
        return <td key={s.label} data-different={index > 0 && v !== params?.[i]}>
          {format(v == null ? v : v * scale)} <small>{p?.parameterProvenance[i].classification ?? (v == null ? 'Unknown' : i >= 24 ? 'Published' : 'Fitted')}</small>
          {effective !== undefined && gp && <small> · effective {format(effective * scale)}</small>}
        </td>;
      })}</tr>)}</tbody>
    </table></div>}
  </section>;
}
