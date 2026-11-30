// Capture real AudioContext frames without assuming wall-clock timers track the
// audio thread. In particular, a virtual CI audio device can start late.
let captureSerial = 0;
const CAPTURE_TIMEOUT_MS = 5000;

export interface ImpulseCapture {
  startFrame: number;
  endFrame: number;
  channels: Float32Array[];
}

export async function createLiveAudioCapture(ctx: AudioContext, output: AudioNode, channels = 2) {
  if (ctx.state !== 'running') throw new Error('Resume audio before capture');
  const name = `m8-capture-${captureSerial++}`;
  const url = URL.createObjectURL(new Blob([`
    class Capture extends AudioWorkletProcessor {
      constructor() { super(); this.stopped = false; this.port.onmessage = ({data}) => { if (data.type === 'stop') this.stopped = true; }; }
      process(inputs, outputs) {
        if (this.stopped) return false;
        const size = outputs[0][0].length;
        this.port.postMessage({frame: currentFrame, channels: Array.from({length: ${channels}}, (_, c) =>
          Array.from(inputs[0]?.[c] || new Float32Array(size)))});
        return true; // Output stays silent; capture does not play test impulses.
      }
    }
    registerProcessor('${name}', Capture);
  `], { type: 'text/javascript' }));
  try { await ctx.audioWorklet.addModule(url); }
  finally { URL.revokeObjectURL(url); }

  const recorder = new AudioWorkletNode(ctx, name, {
    channelCount: channels, channelCountMode: 'explicit', outputChannelCount: [channels],
  });
  let lastFrame = -1;
  let onPacket: ((frame: number, data: number[][]) => void) | null = null;
  let cancel: (() => void) | null = null;
  const sources = new Set<AudioBufferSourceNode>();
  let disposed = false;
  let keepAlive: ConstantSourceNode | null = null;
  function dispose() {
    if (disposed) return;
    disposed = true; recorder.port.postMessage({ type: 'stop' }); cancel?.(); onPacket = null;
    for (const source of sources) { source.stop(); source.disconnect(); }
    sources.clear(); keepAlive?.stop(); keepAlive?.disconnect(); output.disconnect(recorder); recorder.disconnect(); recorder.port.close();
  }
  recorder.port.onmessage = ({ data }: MessageEvent<{frame: number; channels: number[][]}>) => {
    lastFrame = data.frame;
    onPacket?.(data.frame, data.channels);
  };
  // Install the listener before connecting, so the first render quantum cannot
  // race readiness. Missing input channels are recorded as actual silence.
  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { onPacket = null; cancel = null; reject(new Error('Audio capture did not receive its first render quantum')); }, CAPTURE_TIMEOUT_MS);
    cancel = () => { clearTimeout(timer); reject(new Error('Audio capture disposed')); };
    onPacket = () => { clearTimeout(timer); onPacket = null; cancel = null; resolve(); };
  });
  output.connect(recorder); recorder.connect(ctx.destination);
  try { await ready; } catch (error) { dispose(); throw error; }

  return {
    dispose,
    async captureImpulse(input: AudioNode, frames = 512): Promise<ImpulseCapture> {
      if (disposed || ctx.state !== 'running') return Promise.reject(new Error('Audio capture is not running'));
      if (onPacket) return Promise.reject(new Error('Audio capture already in progress'));
      if (!keepAlive) {
        // Keep the complete monitored graph active before the first impulse,
        // including when Chromium lazily initializes a virtual audio device.
        keepAlive = ctx.createConstantSource(); keepAlive.offset.value = 0;
        keepAlive.connect(input); keepAlive.start();
      }
      await new Promise<void>((resolve, reject) => {
        let previous = -1, contiguous = 0;
        const required = Math.ceil(ctx.sampleRate * .15 / 128);
        const timer = setTimeout(() => { onPacket = null; cancel = null; reject(new Error('Audio render clock did not stabilize')); }, CAPTURE_TIMEOUT_MS);
        cancel = () => { clearTimeout(timer); reject(new Error('Audio capture disposed')); };
        onPacket = (frame, data) => {
          contiguous = frame === previous ? contiguous + 1 : 1;
          previous = frame + data[0].length;
          if (contiguous >= required) { clearTimeout(timer); onPacket = null; cancel = null; resolve(); }
        };
      });
      // Keep the source active beyond the complete capture window. Ending and
      // disconnecting it mid-window can reconfigure Chromium's audio graph.
      const source = ctx.createBufferSource(), buffer = ctx.createBuffer(1, frames + 256, ctx.sampleRate);
      buffer.getChannelData(0)[0] = 1; source.buffer = buffer; source.connect(input); sources.add(source);
      source.onended = () => { source.disconnect(); sources.delete(source); };
      const startFrame = Math.ceil((ctx.currentTime + .1) * ctx.sampleRate), endFrame = startFrame + frames;
      const covered = Array.from({ length: channels }, () => new Uint8Array(frames));
      const samples = Array.from({ length: channels }, () => new Float32Array(frames));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          onPacket = null; cancel = null;
          reject(new Error(`Audio capture incomplete: last frame ${lastFrame}, expected through ${endFrame}`));
        }, CAPTURE_TIMEOUT_MS);
        cancel = () => { clearTimeout(timer); reject(new Error('Audio capture disposed')); };
        onPacket = (frame, data) => {
          for (let c = 0; c < channels; c++) for (let i = 0; i < (data[c]?.length ?? 0); i++) {
            const j = frame + i - startFrame;
            if (j >= 0 && j < frames) { samples[c][j] = data[c][i]; covered[c][j] = 1; }
          }
          if (frame + data[0].length >= endFrame) {
            clearTimeout(timer); onPacket = null; cancel = null;
            if (covered.some(channel => channel.some(value => value === 0))) reject(new Error(`Audio capture missing frames: start=${startFrame}, end=${endFrame}, received=${frame}, firstMissingByChannel=${covered.map(channel => channel.indexOf(0)).join(',')}`));
            else resolve({ startFrame, endFrame, channels: samples });
          }
        };
        source.start(startFrame / ctx.sampleRate);
      });
    },
  };
}
