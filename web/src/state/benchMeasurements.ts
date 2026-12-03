import type { BenchExperiment } from './transistorBench';

export interface BenchMeasurement {
  schemaVersion: 1;
  experiment: BenchExperiment | 'pulse';
  metric: string;
  xUnit: string;
  yUnit: string;
  conditions: string;
  points: { x: number; y: number }[];
  raw: { format: 'csv' | 'json'; text: string };
}

export function parseBenchMeasurement(text: string, csv: boolean): BenchMeasurement {
  if (text.length > 2_000_000) throw new Error('Measurement file exceeds 2 MB');
  const value = csv ? parseCsv(text) : JSON.parse(text);
  const short = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= 2000;
  if (value?.schemaVersion !== 1 ||
      !['output', 'transfer', 'input', 'early', 'icbo', 'iceo', 'icbo-temperature', 'iceo-temperature',
        'bias', 'eb', 'cb', 'surface', 'ac', 'pulse', 'pedal'].includes(value.experiment) ||
      ![value.metric, value.xUnit, value.yUnit, value.conditions].every(short) ||
      !Array.isArray(value.points) || !value.points.length || value.points.length > 4096 ||
      !value.points.every((p: { x?: unknown; y?: unknown } | null) => p && Number.isFinite(p.x) && Number.isFinite(p.y))) {
    throw new Error('Expected schemaVersion 1, experiment, metric, explicit units, conditions and finite x/y pairs');
  }
  return { ...value, raw: { format: csv ? 'csv' : 'json', text } };
}

function parseCsv(text: string) {
  const lines = text.trim().split(/\r?\n/);
  const meta = JSON.parse(lines.shift() ?? '');
  if (lines.shift() !== 'x,y') throw new Error('Expected a JSON metadata line followed by x,y');
  return { ...meta, points: lines.map(line => {
    const fields = line.split(',');
    if (fields.length !== 2 || fields.some(x => !x.trim())) throw new Error('Expected exactly two numeric CSV fields');
    return { x: Number(fields[0]), y: Number(fields[1]) };
  }) };
}

export function interpolateMeasurement(x: number, curve: { x: number; y: number }[]) {
  let match: number | undefined;
  const accept = (y: number) => {
    if (match !== undefined && match !== y) return false;
    match = y;
    return true;
  };
  // Keep sweep order and treat multiple values at the same x as ambiguous.
  // Skipping an invalid vertex must not bridge a gap in the data.
  for (let i = 0; i < curve.length; ++i) {
    const b = curve[i];
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    if (b.x === x && !accept(b.y)) return NaN;
    if (i === 0) continue;
    const a = curve[i - 1];
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
    if (Math.min(a.x, b.x) < x && x < Math.max(a.x, b.x) &&
        !accept(a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x))) return NaN;
  }
  return match ?? NaN;
}
