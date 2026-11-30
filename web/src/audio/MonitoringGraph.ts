import { MonitorMode } from '../state/types';

export interface MonitoringSettings {
  ampDrive: number;
  ampOutput: number;
  cabinetLevel: number;
  cabinetBypassed: boolean;
  compensate: boolean;
}
export const DEFAULT_MONITORING: MonitoringSettings = {
  ampDrive: 1, ampOutput: 1, cabinetLevel: 1, cabinetBypassed: false, compensate: false,
};
export function makeAuxAmpCurve(samples = 1025): Float32Array<ArrayBuffer> {
  return Float32Array.from({ length: samples }, (_, i) => {
    const x = 2 * i / (samples - 1) - 1;
    return Math.tanh(1.6 * x + .12 * x * x);
  });
}
export function syntheticCabinet(ctx: BaseAudioContext): AudioBuffer {
  // Original deterministic FIR: windowed 4.2 kHz low-pass minus 110 Hz low-pass.
  // Plausible band-limited speaker voicing, not a measured commercial cabinet.
  const n = 1025, mid = (n - 1) / 2;
  const b = ctx.createBuffer(1, n, ctx.sampleRate), h = b.getChannelData(0);
  const lp = (f: number, t: number) => t === 0 ? 2 * f / ctx.sampleRate : Math.sin(2 * Math.PI * f * t / ctx.sampleRate) / (Math.PI * t);
  for (let i = 0; i < n; i++) h[i] = (lp(4200, i - mid) - lp(110, i - mid)) * (.5 - .5 * Math.cos(2 * Math.PI * i / (n - 1)));
  return b;
}
export function irInfo(b: AudioBuffer) {
  let peak = 0, energy = 0;
  for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) {
    peak = Math.max(peak, Math.abs(x)); energy += x * x;
  }
  // Static white-noise energy compensation; no programme-dependent gain.
  return { channels: b.numberOfChannels, sampleRate: b.sampleRate, duration: b.duration, peak,
    compensationGain: energy > 0 ? Math.min(16, 1 / Math.sqrt(energy / b.numberOfChannels)) : 1 };
}
export function irResponse(b: AudioBuffer, frequencies = [80, 160, 320, 640, 1280, 2560, 5120, 10000]) {
  return frequencies.map(hz => {
    let power = 0;
    for (let c = 0; c < b.numberOfChannels; c++) {
      let re = 0, im = 0;
      b.getChannelData(c).forEach((x, i) => { const p = 2 * Math.PI * hz * i / b.sampleRate; re += x * Math.cos(p); im -= x * Math.sin(p); });
      power += re * re + im * im;
    }
    return { hz, db: 10 * Math.log10(Math.max(1e-12, power / b.numberOfChannels)) };
  });
}

// The same graph builder is used by actual playback, export and browser qualification.
export class MonitoringGraph {
  readonly input: GainNode;
  readonly preAmp: GainNode;
  readonly postAmp: GainNode;
  readonly postCabinet: GainNode;
  readonly output: GainNode;
  readonly convolver: ConvolverNode;
  private readonly shaper: WaveShaperNode;
  private volume = 1;
  private wired = false;
  private mode: MonitorMode = 'direct';
  private settings = { ...DEFAULT_MONITORING };
  private ir: AudioBuffer | null = null;
  private compensationGain = 1;
  constructor(readonly ctx: BaseAudioContext) {
    this.input = ctx.createGain(); this.preAmp = ctx.createGain(); this.postAmp = ctx.createGain();
    this.postCabinet = ctx.createGain(); this.output = ctx.createGain();
    this.shaper = ctx.createWaveShaper(); this.shaper.curve = makeAuxAmpCurve(); this.shaper.oversample = '2x';
    this.convolver = ctx.createConvolver(); this.convolver.normalize = false;
    this.configure('direct', this.settings, 1);
  }
  setIr(ir: AudioBuffer) {
    if (![1, 2].includes(ir.numberOfChannels) || ir.sampleRate !== this.ctx.sampleRate) throw new Error('IR must be mono/stereo at context sample rate (decodeAudioData resamples files)');
    for (let c = 0; c < ir.numberOfChannels; c++) if (!ir.getChannelData(c).every(Number.isFinite)) throw new Error('Non-finite IR');
    // Replace only after validation; previous IR survives failures.
    const compensationGain = irInfo(ir).compensationGain;
    this.convolver.buffer = ir; this.ir = ir; this.compensationGain = compensationGain; this.wired = false;
    this.configure(this.mode, this.settings, this.volume);
  }
  configure(mode: MonitorMode, settings: MonitoringSettings, volume: number) {
    if (![settings.ampDrive, settings.ampOutput, settings.cabinetLevel, volume].every(x => Number.isFinite(x) && x >= 0 && x <= 16)) throw new Error('Invalid monitoring gain');
    this.volume = volume;
    const rewire = !this.wired || this.mode !== mode || this.settings.cabinetBypassed !== settings.cabinetBypassed;
    this.mode = mode; this.settings = { ...settings };
    const amp = mode === 'aux-amp-ir', cabinet = mode !== 'direct' && !settings.cabinetBypassed && this.ir !== null;
    if (rewire) {
      // Disconnect only the internal edges, preserving external analyser taps.
      for (const [a, b] of [[this.input, this.preAmp], [this.preAmp, this.shaper], [this.preAmp, this.postAmp], [this.shaper, this.postAmp], [this.postAmp, this.convolver], [this.postAmp, this.postCabinet], [this.convolver, this.postCabinet], [this.postCabinet, this.output]] as [AudioNode, AudioNode][]) {
        try { a.disconnect(b); } catch { /* edge not active */ }
      }
      this.input.connect(this.preAmp);

      if (amp) { this.preAmp.connect(this.shaper); this.shaper.connect(this.postAmp); } else this.preAmp.connect(this.postAmp);

      if (cabinet) { this.postAmp.connect(this.convolver); this.convolver.connect(this.postCabinet); } else this.postAmp.connect(this.postCabinet);
      this.postCabinet.connect(this.output); this.wired = true;
    }
    this.preAmp.gain.value = amp ? settings.ampDrive : 1;
    this.postAmp.gain.value = amp ? settings.ampOutput : 1;
    this.postCabinet.gain.value = cabinet ? settings.cabinetLevel * (settings.compensate && this.ir ? this.compensationGain : 1) : 1;
    if (this.ctx instanceof AudioContext) this.output.gain.setTargetAtTime(volume, this.ctx.currentTime, .015);
    else this.output.gain.value = volume;
  }
}

export interface StageLevel { peak: number; rms: number; over: boolean }
export class StereoMeter {
  private analysers: AnalyserNode[];
  private data = new Float32Array(2048);
  constructor(ctx: BaseAudioContext, node: AudioNode) {
    const splitter = ctx.createChannelSplitter(2); node.connect(splitter);
    this.analysers = [0, 1].map(c => { const a = ctx.createAnalyser(); a.fftSize = 2048; splitter.connect(a, c); return a; });
  }
  read(): StageLevel {
    let peak = 0, rms = 0;
    for (const a of this.analysers) {
      let sum = 0; a.getFloatTimeDomainData(this.data);
      for (const x of this.data) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
      rms = Math.max(rms, Math.sqrt(sum / this.data.length));
    }
    return { peak, rms, over: peak > 1 };
  }
}
