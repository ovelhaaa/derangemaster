import fs from 'node:fs';
import { test, expect } from '@playwright/test';

test('M8 shared playback graph: linear convolution, stereo, bypass and live IR swap', async ({ page }, info) => {
  await page.goto('/');
  const results = await page.evaluate(async () => {
    // @ts-ignore qualification imports served by Vite
    const { MonitoringGraph, DEFAULT_MONITORING, syntheticCabinet } = await import('/src/audio/MonitoringGraph.ts');
    // @ts-ignore
    const { applyMonitoringOffline } = await import('/src/audio/OfflineExport.ts');
    const fs = 48000, n = 4096;
    const cases = [[1], [.25], [.25, .5, .25], [1, 0, 0, .5, 0, -.25]];
    const rows = [];
    for (const taps of cases) for (const channels of [1, 2]) {
      const ctx = new OfflineAudioContext(2, n, fs), graph = new MonitoringGraph(ctx);
      const ir = ctx.createBuffer(channels, taps.length, fs);
      for (let c = 0; c < channels; c++) ir.getChannelData(c).set(taps.map(x => x * (c ? -.5 : 1)));
      graph.setIr(ir); graph.configure('ir', DEFAULT_MONITORING, 1);
      const input = ctx.createBuffer(1, n, fs), x = input.getChannelData(0);
      for (let i = 0; i < 100; i++) x[i] = .2 * Math.sin(i * .23);
      const sourceCopy = new Float32Array(x); const src = ctx.createBufferSource(); src.buffer = input; src.connect(graph.input); graph.output.connect(ctx.destination); src.start();
      const y = await ctx.startRendering(); let error = 0;
      for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) {
        let expected = 0; for (let k = 0; k < taps.length && k <= i; k++) expected += sourceCopy[i - k] * taps[k] * (c && channels === 2 ? -.5 : 1);
        error = Math.max(error, Math.abs(y.getChannelData(c)[i] - expected));
      }
      const exported = await applyMonitoringOffline(sourceCopy, fs, 'ir', ir, 1);
      let exportError = 0; for (let i = 0; i < n; i++) exportError = Math.max(exportError, Math.abs(exported[i] - (y.getChannelData(0)[i] + y.getChannelData(1)[i]) / 2));
      rows.push({ taps, channels, error, exportError });
    }
    // Real AudioContext, actual playback graph, captured before the hardware sink.
    const ctx = new AudioContext({ sampleRate: fs }); await ctx.resume();
    // @ts-ignore qualification imports served by Vite
    const { createLiveAudioCapture } = await import('/src/audio/LiveAudioCapture.ts');
    const graph = new MonitoringGraph(ctx);
    const capture = await createLiveAudioCapture(ctx, graph.output, 2);
    const live = [];
    function measure(data: Float32Array[], expected: number[][]) {
      let best = Infinity, lag = 0;
      for (let delay = 0; delay < 256; delay++) {
        let error = 0;
        for (let c = 0; c < 2; c++) for (let i = 0; i < 512; i++) error = Math.max(error, Math.abs(data[c][i] - (expected[c][i - delay] || 0)));
        if (error < best) { best = error; lag = delay; }
      }
      return { error: best, lag };
    }
    try {
      graph.configure('ir', DEFAULT_MONITORING, 1);
      const ir = ctx.createBuffer(2, 16, fs);
      ir.getChannelData(0).set([.25, .5, .25]); ir.getChannelData(1).set([.5, 0, -.25]); graph.setIr(ir);
      const first = await capture.captureImpulse(graph.input);
      live.push(measure(first.channels, [[.25, .5, .25], [.5, 0, -.25]]));
      const ir2 = ctx.createBuffer(1, 1, fs); ir2.getChannelData(0)[0] = .125; graph.setIr(ir2);
      const second = await capture.captureImpulse(graph.input);
      live.push(measure(second.channels, [[.125], [.125]]));
      graph.configure('ir', { ...DEFAULT_MONITORING, cabinetBypassed: true }, 1);
      const third = await capture.captureImpulse(graph.input);
      live.push(measure(third.channels, [[1], [1]]));
    } finally { capture.dispose(); await ctx.close(); }
    // Decode at a different encoded rate: browser must resample before setIr.
    const decodeCtx = new OfflineAudioContext(1, n, fs);
    const wav = new ArrayBuffer(44+400*4), view = new DataView(wav);
    const str=(off:number,s:string)=>{for(let i=0;i<s.length;i++)view.setUint8(off+i,s.charCodeAt(i));};
    str(0,'RIFF');view.setUint32(4,36+1600,true);str(8,'WAVE');str(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,3,true);view.setUint16(22,1,true);view.setUint32(24,24000,true);view.setUint32(28,96000,true);view.setUint16(32,4,true);view.setUint16(34,32,true);str(36,'data');view.setUint32(40,1600,true);new Float32Array(wav,44).fill(.01);
    const decoded=await decodeCtx.decodeAudioData(wav); const g=new MonitoringGraph(decodeCtx);g.setIr(decoded);
    let failure=false;try{await decodeCtx.decodeAudioData(new ArrayBuffer(10));}catch{failure=true;}
    return {rows,live,resample:{sampleRate:decoded.sampleRate,length:decoded.length},failure,syntheticLength:syntheticCabinet(decodeCtx).length};
  });
  fs.mkdirSync('../artifacts/m8', { recursive: true });
  fs.writeFileSync(`../artifacts/m8/convolution-${info.project.name}.json`, JSON.stringify(results, null, 2));
  await info.attach('m8-convolution.json', { body: JSON.stringify(results,null,2), contentType: 'application/json' });
  for (const r of results.rows) { expect(r.error).toBeLessThan(2e-6); expect(r.exportError).toBeLessThan(2e-6); }
  for (const r of results.live) expect(r.error).toBeLessThan(2e-5);
  expect(results.resample.sampleRate).toBe(48000); expect(results.resample.length).toBe(800); expect(results.failure).toBe(true);
});


test('live capture waits for audio frames while the audio clock is paused', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore qualification imports served by Vite
    const { createLiveAudioCapture } = await import('/src/audio/LiveAudioCapture.ts');
    const ctx = new AudioContext({ sampleRate: 48000 }); await ctx.resume();
    const output = ctx.createGain();
    const capture = await createLiveAudioCapture(ctx, output, 2);
    try {
      let completed = false;
      const pending = capture.captureImpulse(output).then((value: any) => { completed = true; return value; });
      await ctx.suspend();
      await new Promise(resolve => setTimeout(resolve, 350));
      const completedWhilePaused = completed;
      await ctx.resume();
      const recorded = await pending;
      return { completedWhilePaused, samples: recorded.channels.map((x: Float32Array) => Array.from(x)) };
    } finally { capture.dispose(); await ctx.close(); }
  });
  expect(result.completedWhilePaused).toBe(false);
  for (const samples of result.samples) {
    expect(samples[0]).toBe(1);
    expect(samples.slice(1).every((value: number) => value === 0)).toBe(true);
  }
});
