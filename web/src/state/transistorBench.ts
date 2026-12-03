import type { DspSlotConfig } from './types';

export type BenchExperiment = 'output' | 'transfer' | 'input' | 'early' | 'icbo' | 'iceo' |
  'icbo-temperature' | 'iceo-temperature' | 'bias' | 'eb' | 'cb' | 'surface' | 'ac' | 'pulse' | 'pedal';

export interface BenchRequest {
  version: 1;
  id: number;
  wasmUrl: string;
  configs: { label: string; config: DspSlotConfig; scenarioId?: string }[];
  experiment: BenchExperiment;
  terminal: boolean;
  fixedVoltage: number;
  reverseVoltage: number;
  loadOhms: number;
  sampleRate: number;
  rebias: boolean;
  pulse: number[];
  pedalAmplitude?: number;
}

export interface BenchSeries {
  seriesId: string;
  experimentId: BenchExperiment;
  specimenId: string;
  conditionId: string;
  displayLabel: string;
  specimen: number;
  rows: number[][];
}

export interface BenchResult {
  version: 1;
  id: number;
  request?: BenchRequest;
  catalog: (number | null)[][];
  series: BenchSeries[];
  elapsedMs: number;
  heapBytes: number;
  error?: string;
}

export const BENCH_ROW_WIDTH = 46;
export const BIAS_COLUMNS = {
  vb: 4, ve: 5, vc: 6, headroom: 7, ib: 8, ic: 9, ie: 10, power: 11, drift: 12,
} as const;
