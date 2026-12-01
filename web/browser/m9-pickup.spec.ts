import {test,expect} from '@playwright/test';
import fs from 'node:fs';
test('M9 passive source real Worklet controls and separate transition phases',async({page},info)=>{
 await page.goto('/');
 const result=await page.evaluate(async()=>{
  // @ts-ignore Vite qualification import
  const {RangemasterAudioEngine}=await import('/src/audio/AudioEngine.ts');
  // @ts-ignore
  const {NOMINAL_DEFAULT_CONFIG}=await import('/src/state/presets.ts');
  // @ts-ignore
  const {PICKUP_PROFILES}=await import('/src/state/pickups.ts');
  const errors:string[]=[],records:any[]=[],applied:any[]=[];
  const e=new RangemasterAudioEngine({onReady(){},onTelemetry(t:any){const {scopeInput,scopeOutput,...small}=t;records.push(small);},onConfigApplied(c:any,s:any,k:any){applied.push({config:c,kind:k});},onError(x:string){errors.push(x);},onParamRejected(x:string){errors.push(x);},onContextState(){},onPlaybackPos(){}});
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  let base={...NOMINAL_DEFAULT_CONFIG,oversampling:8,pickup:{...PICKUP_PROFILES[0].config,volume:.7,tone:.6}};
  try{await e.init(base);e.setMonitorVolume(0);const fs=e.getContext()!.sampleRate;e.setMonoBuffer(Float32Array.from({length:fs*8},(_,i)=>.4*Math.sin(2*Math.PI*220*i/fs)),'M9 synthetic 220Hz induced-voltage approximation');e.play();await wait(500);
   const rows:any[]=[];
   for(const phase of ['stable','volume','tone','character','profile','ab','performance4x']){
    e.resetPerformanceMetrics();const ri=records.length,ai=applied.length;
    if(phase==='stable')await wait(600);
    else if(['volume','tone','character'].includes(phase)){
     for(let i=0;i<5;i++){const cfg=structuredClone(base);if(phase==='character')cfg.bypassOhms=47+40*i;else cfg.pickup[phase]=.35+.1*i;e.setConfig(cfg,'A',1);await wait(100);}await wait(2500);
    }else{
     if(phase==='profile')base={...base,pickup:{...PICKUP_PROFILES[3].config,volume:.7,tone:.6}};
     if(phase==='performance4x')base={...base,oversampling:4};
     e.setConfig(base,phase==='ab'?'B':'A',1);await wait(3000);
    }
    rows.push({phase,telemetry:records.slice(ri),applied:applied.slice(ai)});
   }
   return {rows,errors,userAgent:navigator.userAgent,note:'Headless browser callback observations; no physical dropout claim.'};
  }finally{e.dispose();}
 });
 fs.mkdirSync('../artifacts/m9',{recursive:true});fs.writeFileSync(`../artifacts/m9/browser-${info.project.name}.json`,JSON.stringify(result,null,2));
 expect(result.errors).toEqual([]);for(const r of result.rows){expect(r.telemetry.length).toBeGreaterThan(0);expect(r.telemetry.every(t=>t.diag.nonFiniteEvents===0)).toBe(true);if(r.phase!=='stable')expect(r.applied.length).toBeGreaterThan(0);}
 expect(result.rows.flatMap(r=>r.telemetry).some(t=>t.sourceProbe?.length===3)).toBe(true);
});
test('M9 guitar controls, profile provenance and calculated research reference',async({page})=>{
 await page.goto('/');await expect(page.getByLabel('Input Mode',{exact:true})).toHaveValue('buffered');
 await page.getByLabel('Input Mode',{exact:true}).selectOption('passive');await expect(page.getByText(/may color it twice/)).toBeVisible();
 await page.getByLabel('Pickup',{exact:true}).selectOption('3');await page.getByRole('button',{name:'Research',exact:true}).click();
 await page.getByText('Advanced Pickup Editor',{exact:true}).click();await expect(page.getByLabel('Lp (H)',{exact:true})).toHaveValue('4.5');
 await page.getByText('Calculated interaction reference',{exact:true}).click();await expect(page.getByRole('img',{name:/Measured small signal response/})).toBeVisible();
 await page.screenshot({path:'test-results/m9-guitar.png',fullPage:true});
});
