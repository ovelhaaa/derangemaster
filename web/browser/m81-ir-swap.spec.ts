import { test,expect } from '@playwright/test';

test('overlapping identical live IR swaps keep unity and eventually install latest IR',async({page}, info)=>{
  test.setTimeout(30000);await page.goto('/');
  const capture = () => page.evaluate(async()=>{
    // @ts-ignore Vite qualification module
    const {MonitoringGraph,DEFAULT_MONITORING}=await import('/src/audio/MonitoringGraph.ts');
    const ctx=new AudioContext({sampleRate:48000});await ctx.resume();
    const url=URL.createObjectURL(new Blob([`class Recorder extends AudioWorkletProcessor {
      constructor() {
        super();
        this.firstFrame = -1;
        this.samples = new Float32Array(4 * sampleRate).fill(NaN);
        this.port.onmessage = () => {
          const data = this.samples;
          this.samples = null;
          this.port.postMessage({firstFrame: this.firstFrame, data}, [data.buffer]);
        };
      }
      process(inputs, outputs) {
        if (!this.samples) return true;
        if (this.firstFrame < 0) this.firstFrame = currentFrame;
        const offset = currentFrame - this.firstFrame;
        const count = outputs[0][0].length;
        if (offset + count > this.samples.length) return true;
        const input = inputs[0]?.[0];
        for (let i = 0; i < count; i++) this.samples[offset + i] = input?.[i] ?? 0;
        return true;
      }
    } registerProcessor('ir-swap-recorder',Recorder);`],{type:'text/javascript'}));
    await ctx.audioWorklet.addModule(url);URL.revokeObjectURL(url);
    const g=new MonitoringGraph(ctx),recorder=new AudioWorkletNode(ctx,'ir-swap-recorder'),mute=ctx.createGain();mute.gain.value=0;
    g.output.connect(recorder);recorder.connect(mute);mute.connect(ctx.destination);
    const ir=(gain:number)=>{const b=ctx.createBuffer(1,1,ctx.sampleRate);b.getChannelData(0)[0]=gain;return b;};
    g.setIr(ir(1));g.configure('ir',DEFAULT_MONITORING,1);
    const source=ctx.createConstantSource();source.offset.value=.25;source.connect(g.input);source.start();
    const waitUntil=async(time:number)=>{
      const deadline=performance.now()+5000;
      while(ctx.currentTime<time){if(performance.now()>deadline)throw Error('Audio clock stalled');await new Promise(r=>setTimeout(r,1));}
    };
    try {
      await waitUntil(ctx.currentTime+.15);const start=Math.ceil(ctx.currentTime*ctx.sampleRate);
      g.setIr(ir(1));
      for(let i=0;i<8;i++){await waitUntil(ctx.currentTime+.004);g.setIr(ir(1));}
      await waitUntil(ctx.currentTime+.10);const end=Math.floor(ctx.currentTime*ctx.sampleRate);
      const latest=ir(.5);g.setIr(ir(.75));g.setIr(latest);
      await waitUntil(ctx.currentTime+.15);
      const settled=Math.ceil(ctx.currentTime*ctx.sampleRate);await waitUntil(ctx.currentTime+.04);
      const captured = await new Promise<{firstFrame: number; data: Float32Array}>(resolve => {
        recorder.port.onmessage = e => resolve(e.data);
        recorder.port.postMessage('snapshot');
      });
      const sampleAt = (frame: number) => {
        const sample = captured.data[frame - captured.firstFrame];
        if (!Number.isFinite(sample)) throw Error(`Missing capture frame ${frame}`);
        return sample;
      };
      let maxUnityError = 0;
      for (let f = start; f < end; f++) maxUnityError = Math.max(maxUnityError, Math.abs(sampleAt(f) - .25));
      let maxFinalError = 0;
      for (let f = settled; f < settled + 512; f++) maxFinalError = Math.max(maxFinalError, Math.abs(sampleAt(f) - .125));
      return {maxUnityError,maxFinalError,latestInstalled:g.convolver.buffer===latest};
    } finally {source.stop();source.disconnect();recorder.disconnect();recorder.port.close();await ctx.close();}
  });
  const captureGaps: string[] = [];
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await capture();
      expect(result.latestInstalled).toBe(true);
      expect(result.maxUnityError).toBeLessThan(2e-6);
      expect(result.maxFinalError).toBeLessThan(2e-6);
      return;
    } catch (error) {
      const message = String(error);
      // Keep the waveform assertions strict and retain any missed device frames.
      if (!message.includes('Missing capture frame')) throw error;
      captureGaps.push(message);
      await info.attach('AudioContext capture gaps', { body: JSON.stringify(captureGaps), contentType: 'application/json' });
      if (attempt === 3) throw error;
    }
  }
});
