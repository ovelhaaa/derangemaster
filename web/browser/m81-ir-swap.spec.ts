import { test,expect } from '@playwright/test';

test('overlapping identical live IR swaps keep unity and eventually install latest IR',async({page})=>{
  test.setTimeout(30000);await page.goto('/');
  const result=await page.evaluate(async()=>{
    // @ts-ignore Vite qualification module
    const {MonitoringGraph,DEFAULT_MONITORING}=await import('/src/audio/MonitoringGraph.ts');
    const ctx=new AudioContext({sampleRate:48000});await ctx.resume();
    const url=URL.createObjectURL(new Blob([`class Recorder extends AudioWorkletProcessor {
      process(inputs){this.port.postMessage({frame:currentFrame,data:Array.from(inputs[0]?.[0] ?? new Float32Array(128))});return true;}
    } registerProcessor('ir-swap-recorder',Recorder);`],{type:'text/javascript'}));
    await ctx.audioWorklet.addModule(url);URL.revokeObjectURL(url);
    const g=new MonitoringGraph(ctx),recorder=new AudioWorkletNode(ctx,'ir-swap-recorder'),mute=ctx.createGain();mute.gain.value=0;
    const packets:Array<{frame:number;data:number[]}>=[];recorder.port.onmessage=e=>packets.push(e.data);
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
      const captured=new Map<number,number>();for(const p of packets)for(let i=0;i<p.data.length;i++)captured.set(p.frame+i,p.data[i]);
      let maxUnityError=0;for(let f=start;f<end;f++){if(!captured.has(f))throw Error(`Missing capture frame ${f}`);maxUnityError=Math.max(maxUnityError,Math.abs(captured.get(f)!-.25));}
      let maxFinalError=0;for(let f=settled;f<settled+512;f++){if(!captured.has(f))throw Error(`Missing settled frame ${f}`);maxFinalError=Math.max(maxFinalError,Math.abs(captured.get(f)!-.125));}
      return {maxUnityError,maxFinalError,latestInstalled:g.convolver.buffer===latest};
    } finally {source.stop();source.disconnect();recorder.disconnect();recorder.port.close();await ctx.close();}
  });
  expect(result.latestInstalled).toBe(true);expect(result.maxUnityError).toBeLessThan(2e-6);expect(result.maxFinalError).toBeLessThan(2e-6);
});
