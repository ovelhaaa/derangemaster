import {test,expect} from '@playwright/test';
import fs from 'node:fs';

for(const automation of [false,true])test(`M91 ten minute ${automation?'passive 8x physical automation':'Legacy 4x steady'} qualification`,async({page},info)=>{
 test.skip(process.env.M91_SOAK!=='1'||info.project.name!=='chromium','M91_SOAK=1 enables serial ten-minute Chromium measurements');
 test.setTimeout(700000);await page.goto('/');
 const result=await page.evaluate(async(automation)=>{
  // @ts-ignore Vite qualification import
  const {RangemasterAudioEngine}=await import('/src/audio/AudioEngine.ts');
  // @ts-ignore
  const {NOMINAL_DEFAULT_CONFIG}=await import('/src/state/presets.ts');
  // @ts-ignore
  const {PICKUP_PROFILES}=await import('/src/state/pickups.ts');
  const errors:string[]=[],records:any[]=[];let requests=0,applied=0,lastTelemetryAt=0;
  const e=new RangemasterAudioEngine({onReady(){},onTelemetry(t:any){const {scopeInput,scopeOutput,...small}=t;records.push(small);lastTelemetryAt=performance.now();},onConfigApplied(){applied++;},onError(x:string){errors.push(x);},onParamRejected(x:string){errors.push(x);},onContextState(){},onPlaybackPos(){}});
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  let timer:ReturnType<typeof setInterval>|undefined;
  const c={...NOMINAL_DEFAULT_CONFIG,oversampling:automation?8:4,bypassOhms:47,pickup:{...PICKUP_PROFILES[0].config,enabled:automation,volume:.6,tone:.5}};
  try{
   await Promise.race([e.init(c),wait(15000).then(()=>{throw Error('Audio initialization timed out');})]);
   e.setMonitorVolume(0);const rate=e.getContext()!.sampleRate;
   e.setMonoBuffer(Float32Array.from({length:rate*4},(_,i)=>.25*Math.sin(2*Math.PI*220*i/rate)+.07*Math.sin(2*Math.PI*330*i/rate)),'M91 periodic two-tone numerical stress');e.play();await wait(500);
   e.setResearchIntegration(automation?20.833333333:0,1,automation,60);await wait(300);e.resetPerformanceMetrics();records.length=0;
   const start=performance.now(),audioStart=e.getContext()!.currentTime;
   if(automation)timer=setInterval(()=>{
    const i=requests++;
    e.setConfig({...c,bypassOhms:Math.floor(i/10)%2?47:470,biasTrim:1+.03*Math.sin(i*.015),boost:.85+.14*Math.sin(i*.025),pickup:{...c.pickup,volume:.6+.25*Math.sin(i*.04),tone:.5+.45*Math.sin(i*.03)}},'A',1);
   },50);
   await wait(600000);if(timer)clearInterval(timer);const elapsed=performance.now()-start,audioElapsed=e.getContext()!.currentTime-audioStart;
   await wait(1000);
   return {automation,elapsed_ms:elapsed,audio_elapsed_seconds:audioElapsed,last_telemetry_age_ms:performance.now()-lastTelemetryAt,sample_rate:rate,oversampling:c.oversampling,requests,applied,errors,records,userAgent:navigator.userAgent,scope:'Real wall-clock AudioWorklet run with muted monitoring. Callback clock source/resolution and budget estimates are retained. No claim of measured physical device dropouts. Main-thread record retention contributes intentional log memory.'};
  }finally{if(timer)clearInterval(timer);e.dispose();}
 },automation);
 fs.mkdirSync('../artifacts/m91',{recursive:true});fs.writeFileSync(`../artifacts/m91/soak-browser-${automation?'automation':'steady'}-${info.project.name}.json`,JSON.stringify(result,null,2));
 expect(result.elapsed_ms).toBeGreaterThanOrEqual(600000);expect(result.audio_elapsed_seconds).toBeGreaterThan(590);
 expect(result.last_telemetry_age_ms).toBeLessThan(2000);expect(result.errors).toEqual([]);expect(result.records.length).toBeGreaterThan(1000);
 expect(result.records.every((t:any)=>t.diag.nonFiniteEvents===0&&t.diag.convergenceFailures===0)).toBe(true);
 if(automation){expect(result.requests).toBeGreaterThan(10000);expect(result.records.some((t:any)=>t.dampingSamples>0)).toBe(true);}
});
