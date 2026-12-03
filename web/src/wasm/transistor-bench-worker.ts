import { BENCH_ROW_WIDTH, BenchRequest, BenchResult, BenchSeries } from '../state/transistorBench';
import { DEFAULT_THERMAL } from '../state/thermal';
import { applyFullConfigToHandle, instantiateRangemasterWasm, prepareThermalRebias,
  RangemasterWasmModule, readDcOpFromPtr, verifyWasmBytes } from './rangemasterWasm';
import type { DspSlotConfig, ThermalConfig } from '../state/types';

const linear = (lo: number, hi: number, n: number) =>
  Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));

async function load() {
  const response = await fetch(import.meta.env.BASE_URL + 'wasm/rangemaster_dsp.wasm');
  if (!response.ok) throw new Error('WASM fetch failed');
  const bytes = await response.arrayBuffer();
  await verifyWasmBytes(bytes);
  return instantiateRangemasterWasm(bytes);
}

let modulePromise: Promise<RangemasterWasmModule> | undefined;

async function evaluate(r: BenchRequest): Promise<BenchResult> {
  const start = performance.now();
  const M = await (modulePromise ??= load());
  const series: BenchSeries[] = [];
  const h = M._rangemaster_create();
  const ptr = M._malloc(4096 * BENCH_ROW_WIDTH * 8);
  try {
    if (!h || !ptr) throw new Error('Analysis instance allocation failed');
    const catalog = Array.from({ length: 8 }, (_, index) => {
      if (M._rangemaster_get_catalog_parameters(index, ptr) !== 1) throw new Error('Catalog ABI rejected');
      const mask = M.HEAPU32[(ptr + 4) / 4];
      return Array.from({ length: 26 }, (_, i) => i >= 24 && !(mask & (1 << (i - 24))) ? null :
        M.HEAPF64[(ptr + 8) / 8 + i]);
    });
    function configure(config: DspSlotConfig, prepare = false) {
      const apply = applyFullConfigToHandle(M, h, config);
      if (!apply.ok) throw new Error(apply.error);
      if (prepare && M._rangemaster_prepare(h, r.sampleRate, 128) !== 1)
        throw new Error('Candidate rejected by Rangemaster DC preparation');
    }
    function batch(fixture: number, points: number[][]): number[][] {
      const values = new Float64Array(M.HEAPF64.buffer, ptr, points.length * BENCH_ROW_WIDTH);
      points.forEach((p, i) => values.set(p, i * BENCH_ROW_WIDTH));
      if (M._rangemaster_transistor_bench(h, 1, fixture, Number(r.terminal), r.loadOhms, ptr, points.length) !== 1)
        throw new Error('Sweep rejected by evaluation ABI');
      return points.map((_, i) => Array.from(values.subarray(i * BENCH_ROW_WIDTH, (i + 1) * BENCH_ROW_WIDTH)));
    }
    r.configs.forEach(({ label, config }, specimen) => {
      configure(config, true);
      const emit = (rows: number[][], condition?: string) => series.push({ label, specimen, rows, condition });
      const x = linear(-.15, .28, 161);
      const vec = linear(-.1, 8, 161);
      const temp = linear(273.15, 333.15, 41);
      const bleed = r.experiment.startsWith('iceo') ? 3 : 2;
      const output = (ua: number) => {
        const rows = batch(1, vec.map(v => [v, ua * 1e-6, 0]));
        rows.forEach((row, i) => {
          const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)];
          row.push(a[3] && b[3] ? (b[9] - a[9]) / (b[0] - a[0]) : NaN);
        });
        return rows;
      };
      const thermalAt = (temperatureK: number): ThermalConfig => ({
        ...(config.thermal ?? DEFAULT_THERMAL), temperatureK, bias: { mode: 'uncompensated' },
      });
      switch (r.experiment) {
        case 'output':
        case 'early':
          for (const ua of r.experiment === 'early' ? [8] : [0, 2, 5, 8, 15]) {
            emit(output(ua), `Ib = ${ua} µA`);
            if (r.experiment === 'early') {
              configure({ ...config, gpAblation: { ...config.gpAblation, enableEarlyEffect: false } });
              emit(output(ua), 'Early off · Ib = 8 µA');
            }
          }
          break;
        case 'transfer':
        case 'eb':
          emit(batch(0, x.map(v => [v, r.fixedVoltage, 0])), `Vcb = ${r.fixedVoltage} V`);
          break;
        case 'input':
          for (const cb of [0, -1, r.fixedVoltage].filter((v, i, a) => a.indexOf(v) === i))
            emit(batch(0, x.map(v => [v, cb, 0])), `Vcb = ${cb} V`);
          break;
        case 'cb':
          emit(batch(0, linear(-8, .18, 181).map(v => [r.fixedVoltage, v, 0])), `Veb = ${r.fixedVoltage} V`);
          break;
        case 'surface':
          emit(batch(0, linear(-4, .2, 49).flatMap(cb => linear(-.12, .24, 49).map(eb => [eb, cb, 0]))));
          break;
        case 'icbo':
        case 'iceo':
          emit(batch(bleed, linear(.05, 8, 161).map(v => [v, 0, 0])));
          break;
        case 'icbo-temperature':
        case 'iceo-temperature':
          emit(temp.map(k => {
            configure({ ...config, thermal: thermalAt(k) });
            const [row] = batch(bleed, [[r.reverseVoltage, 0, 0]]);
            row[0] = k;
            return row;
          }), `${r.reverseVoltage} V reverse`);
          break;
        case 'bias': {
          configure({ ...config, thermal: undefined }, true);
          M._rangemaster_get_dc_operating_point(h, ptr);
          const reference = readDcOpFromPtr(M, ptr).vc;
          emit(temp.map(k => {
            const row = Array<number>(BENCH_ROW_WIDTH).fill(NaN);
            row[0] = k;
            row[3] = 0;
            try {
              const t = thermalAt(k);
              const thermal = r.rebias ? prepareThermalRebias(M, config, t, r.sampleRate, reference) : t;
              configure({ ...config, thermal }, true);
              M._rangemaster_get_dc_operating_point(h, ptr);
              const d = readDcOpFromPtr(M, ptr);
              row.splice(3, 10, Number(d.converged), d.vb, d.ve, d.vc,
                Math.min(Math.max(0, d.vc + config.supplyVolts), Math.max(0, d.vb - d.vc)),
                d.ib, d.ic, d.ie, d.powerWatts, d.vc - reference);
            } catch {
              // This temperature may lack a feasible physical rebias solution.
            }
            return row;
          }));
          break;
        }
        case 'ac': {
          M._rangemaster_get_dc_operating_point(h, ptr);
          const dc = readDcOpFromPtr(M, ptr);
          const [veb, vcb] = r.terminal ? [dc.ve - dc.vb, dc.vc - dc.vb] : [dc.veb, dc.vcb];
          const rows = batch(0, linear(1, 8, 201).map(f => [veb, vcb, 10 ** f]));
          rows.forEach(row => { row[0] = row[2]; });
          emit(rows, `Veb = ${veb.toFixed(4)} V · Vcb = ${vcb.toFixed(4)} V`);
          break;
        }
        case 'pulse': {
          if (config.engine !== 'gp-ac') throw new Error('Pulse comparison requires GP-AC');
          const count = 4096;
          for (const model of [0, 1, 2, 3] as const) {
            configure({ ...config, storage: {
              modelVersion: 1, hypothesis: 0, tfSeconds: 30e-9, trSeconds: 100e-9, ...config.storage, model,
            } }, true);
            const p = new Float64Array(M.HEAPF64.buffer, ptr, 7 + count * 10);
            p.set(r.pulse);
            if (M._rangemaster_transistor_pulse(h, 1, Number(r.terminal), ptr, ptr + 56, count) !== 1)
              throw new Error('Pulse fixture parameters outside supported bounds');
            const rows = Array.from({ length: count }, (_, i) => {
              const [t, valid, veb, vcb, vc, ib, ic, qeb, qcb, drive] = p.subarray(7 + i * 10, 17 + i * 10);
              return [t * 1e6, 0, NaN, valid, veb, vcb, vc, drive, ib, ic, NaN, qeb, qcb];
            });
            const end = (2e-6 + r.pulse[4] + r.pulse[5] + r.pulse[6]) * 1e6;
            const plateau = rows.filter(row => row[0] < end - r.pulse[6] * 1e6 && row[3]).at(-1)?.[6];
            const off = rows[0][6];
            const crossing = plateau === undefined || plateau <= off ? undefined :
              rows.find(row => row[0] >= end && row[3] && row[6] <= off + .1 * (plateau - off));
            emit(rows, `S${model} · recovery ${crossing ? (crossing[0] - end).toPrecision(3) + ' µs' : 'unresolved'}`);
          }
          break;
        }
      }
    });
    return { version: 1, id: r.id, catalog, series, elapsedMs: performance.now() - start, heapBytes: M.HEAPU8.byteLength };
  } finally {
    if (ptr) M._free(ptr);
    if (h) M._rangemaster_destroy(h);
  }
}

self.onmessage = async ({ data }: MessageEvent<BenchRequest>) => {
  if (data.version !== 1) return;
  try {
    self.postMessage(await evaluate(data));
  } catch (error) {
    self.postMessage({ version: 1, id: data.id, error: String(error) });
  }
};
