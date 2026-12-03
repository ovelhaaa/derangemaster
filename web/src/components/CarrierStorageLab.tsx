import { useEffect, useRef, useState } from 'react';
import { DspSlotConfig, StorageConfig } from '../state/types';
import { applyFullConfigToHandle, RangemasterWasmModule } from '../wasm/rangemasterWasm';

const defaults: StorageConfig = { modelVersion: 1, model: 0, hypothesis: 0, tfSeconds: 10e-9, trSeconds: 100e-9 };
const labels = ['S0 · No diffusion', 'S1 · Forward', 'S2 · Reverse', 'S3 · Forward and reverse'];

function runBurst(M: RangemasterWasmModule, config: DspSlotConfig) {
  const rate = 48_000;
  const block = 4;
  const h = M._rangemaster_create();
  const ptr = M._malloc((block * 2 + 19) * 8);
  if (!h || !ptr) {
    if (h) M._rangemaster_destroy(h);
    if (ptr) M._free(ptr);
    throw new Error('Unable to allocate simulation buffers');
  }
  try {
    if (M._rangemaster_prepare(h, rate, block) !== 1) throw new Error('Unable to prepare simulation');
    const applied = applyFullConfigToHandle(M, h, config);
    if (!applied.ok) throw new Error(applied.error);
    const input = new Float64Array(M.HEAPF64.buffer, ptr, block);
    const probe = new Float64Array(M.HEAPF64.buffer, ptr + block * 16, 19);
    const points: number[][] = [];
    for (let n = 0; n < rate * .04; n += block) {
      for (let j = 0; j < block; ++j) {
        const t = (n + j) / rate - .005;
        const amplitude = 0.35 / config.inputVolts;
        input[j] = t >= 0 && t < .01 ? amplitude * Math.sin(2 * Math.PI * 500 * t) : 0;
      }
      M._rangemaster_process_f64(h, ptr, ptr + block * 8, block);
      if (M._rangemaster_get_storage_probe(h, ptr + block * 16, 19) !== 1) throw new Error('Storage probe failed');
      points.push(Array.from(probe));
    }
    return points;
  } finally {
    M._free(ptr);
    M._rangemaster_destroy(h);
  }
}

function BurstPlot({ points, baseline, field, scale, caption }: {
  points: number[][]; baseline?: number[][]; field: number; scale: number; caption: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const values = points.map(row => row[field] * scale);
  const reference = baseline?.map(row => row[field] * scale);
  const low = Math.min(...values, ...(reference ?? []));
  const high = Math.max(...values, ...(reference ?? []));
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const { width, height } = ctx.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ddd6c9';
    ctx.fillRect(width * .125, 0, width * .25, height);
    const draw = (series: number[], colour: string) => {
      ctx.beginPath();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.5;
      series.forEach((v, i) => {
        const x = i * (width - 1) / (series.length - 1);
        const y = high === low ? height / 2 : height - 6 - ((v - low) / (high - low)) * (height - 12);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    if (reference) draw(reference, '#514d46');
    draw(values, '#be531e');
  }, [values, reference, low, high]);
  return <figure className="storage-plot">
    <figcaption>{caption} · {low.toPrecision(3)} to {high.toPrecision(3)}</figcaption>
    <canvas ref={canvas} width={480} height={92} role="img" aria-label={caption} />
  </figure>;
}

export function CarrierStorageLab({ config, module, sample, onApply }: {
  config: DspSlotConfig; module?: RangemasterWasmModule | null; sample?: number[];
  onApply: (storage?: StorageConfig) => void;
}) {
  const applied = config.storage;
  const [draft, setDraft] = useState(applied ?? defaults);
  const [error, setError] = useState('');
  const [trace, setTrace] = useState<{ active: number[][]; reference: number[][] }>();
  const enabled = Boolean(module && config.engine === 'gp-ac');
  const showProbe = (p: number[]) => {
    const pair = (k: number, factor: number) => p.slice(k, k + 2).map(v => (v * factor).toPrecision(4)).join(' / ');
    return <dl className="storage-probe">
      <dt>Junction voltages EB / CB</dt><dd>{pair(0, 1)} V</dd>
      <dt>Diffusion charge forward / reverse</dt><dd>{pair(2, 1e12)} pC</dd>
      <dt>Displacement currents EB / CB</dt><dd>{pair(6, 1e6)} µA</dd>
      <dt>Conductive currents B / C / E</dt><dd>{p.slice(8, 11).map(v => (v * 1e6).toPrecision(4)).join(' / ')} µA</dd>
      <dt>Differential charge matrix (pF)</dt><dd>[{pair(11, 1e12)}]<br />[{pair(13, 1e12)}]</dd>
      <dt>Retained depletion fraction EB / CB</dt><dd>{pair(15, 1)}</dd>
      <dt>Newton Jacobian condition (2-norm)</dt><dd>{p[18].toPrecision(4)}</dd>
    </dl>;
  };
  return <section className="panel" aria-labelledby="carrier-storage-title">
    <div className="section-header"><h2 className="section-title" id="carrier-storage-title">Carrier Storage Lab</h2></div>
    <p>GP-AC only. Transit times are hypotheses. The operating-point policy reduces available depletion capacitance down to zero. Cross-coupling remains.</p>
    <div className="storage-controls">
      <label>Storage Model<select value={draft.model} onChange={e => setDraft({ ...draft, model: Number(e.target.value) as StorageConfig['model'] })}>
        {labels.map((label, i) => <option key={label} value={i}>{label}</option>)}
      </select></label>
      {(['tfSeconds', 'trSeconds'] as const).map((field, i) => <label key={field}>
        {i === 0 ? 'Forward Transit Time' : 'Reverse Transit Time'} (ns)
        <input type="number" min={0} max={i === 0 ? 10000 : 100000} step="any"
          value={Number((draft[field] * 1e9).toPrecision(12))}
          onChange={e => setDraft({ ...draft, [field]: Number(e.target.value) / 1e9 })} />
        <small>{Number((draft[field] * 1e6).toPrecision(7))} µs</small>
      </label>)}
      <label>Parameter Hypothesis<select value={draft.hypothesis}
        onChange={e => setDraft({ ...draft, hypothesis: Number(e.target.value) as StorageConfig['hypothesis'] })}>
        <option value={0}>Additive</option><option value={1}>Operating-point anchor</option>
      </select></label>
      <button className="btn" disabled={!enabled} onClick={() => {
        if (draft.tfSeconds < 0 || draft.tfSeconds > 10e-6 || draft.trSeconds < 0 || draft.trSeconds > 100e-6) {
          setError('Enter TF from 0 to 10 µs and TR from 0 to 100 µs.');
          return;
        }
        setError(''); onApply(draft);
      }}>Apply</button>
      <button className="btn" disabled={!applied} onClick={() => { setError(''); onApply(); }}>Restore No Diffusion</button>
      <button className="btn" disabled={!enabled} onClick={() => {
        if (!module) return;
        try {
          setError('');
          setTrace({ active: runBurst(module, config), reference: runBurst(module, { ...config, storage: undefined }) });
        } catch (cause) { setError(String(cause)); }
      }}>Simulate 350 mV burst</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {sample && showProbe(sample)}
    {trace && <div>
      <p>40 ms from the live WASM model. The shaded 10 ms is the burst. Orange shows applied storage and charcoal shows S0 with the same circuit.</p>
      <p>Both junctions were forward biased at {trace.active.filter(p => p[0] > 0 && p[1] > 0).length} of {trace.active.length} probe points.</p>
      <div className="storage-plots">
        {([[0, 1, 'EB voltage (V)'], [1, 1, 'CB voltage (V)'], [2, 1e12, 'Forward charge (pC)'],
          [3, 1e12, 'Reverse charge (pC)'], [6, 1e6, 'EB displacement (µA)'], [7, 1e6, 'CB displacement (µA)']] as const)
          .map(([field, scale, caption]) => <BurstPlot key={field} points={trace.active} baseline={trace.reference}
            field={field} scale={scale} caption={caption} />)}
      </div>
    </div>}
  </section>;
}
