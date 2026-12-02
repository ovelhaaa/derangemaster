import {test,expect} from '@playwright/test';
import fs from 'node:fs';

test('M91 real Worklet policy comparison and physical controls',async({page},info)=>{
 test.setTimeout(180000);await page.goto('/');
 if(process.env.M91_DIAGNOSTIC)page.on('console',m=>{if(m.text().startsWith('M91 '))console.log(m.text());});
 const result=await page.evaluate(async(diagnostic)=>{
  // @ts-ignore qualification import served by Vite
  const {RangemasterAudioEngine}=await import('/src/audio/AudioEngine.ts');
  // @ts-ignore
  const {NOMINAL_DEFAULT_CONFIG}=await import('/src/state/presets.ts');
  // @ts-ignore
  const {PICKUP_PROFILES}=await import('/src/state/pickups.ts');
  const errors:string[]=[],records:any[]=[],applications:any[]=[],rows:any[]=[];
  const e=new RangemasterAudioEngine({onReady(){},onTelemetry(t:any){const {scopeInput,scopeOutput,...small}=t;records.push(small);},onConfigApplied(c:any,s:any,k:any){applications.push({c,s,k,at:performance.now()});},onError(x:string){errors.push(x);},onParamRejected(x:string){errors.push(x);},onContextState(){},onPlaybackPos(){}});
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  let c={...NOMINAL_DEFAULT_CONFIG,oversampling:8,bypassOhms:47,pickup:{...PICKUP_PROFILES[0].config,volume:.7,tone:.6}};
  try{
   if(diagnostic)console.log('M91 initializing audio');
   await Promise.race([e.init(c),wait(15000).then(()=>{throw Error(`Audio initialization exceeded 15 seconds (context ${e.getContext()?.state})`);})]);
   if(diagnostic)console.log('M91 audio initialized');
   e.setMonitorVolume(0);const rate=e.getContext()!.sampleRate;
   e.setMonoBuffer(Float32Array.from({length:rate*4},(_,i)=>.3*(Math.sin(i*.0288)+.25*Math.sin(i*.052))),'M91 deterministic induced-voltage approximation');e.play();await wait(300);
   const initial=structuredClone(c);
   for(const policy of ['original','be','slew','combined']){
    c=structuredClone(initial);e.setConfig(c,'A',1);await wait(3000);
    e.setResearchIntegration(policy==='be'||policy==='combined'?20.833333333:0,1,policy==='slew'||policy==='combined',60);await wait(150);
    for(const phase of ['stable','character','bias','boost','volume','tone','range','transistor','pickup','oversampling','ab']){
     if(diagnostic)console.log(`M91 ${policy}/${phase}`);
     e.resetPerformanceMetrics();const start=performance.now(),ri=records.length,ai=applications.length;
     if(phase==='character')c={...c,bypassOhms:c.bypassOhms===47?470:47};
     if(phase==='bias')c={...c,biasTrim:c.biasTrim===1?1.05:1};
     if(phase==='boost')c={...c,boost:c.boost===1?.7:1};
     if(phase==='volume')c={...c,pickup:{...c.pickup,volume:c.pickup.volume===.7?.3:.7}};
     if(phase==='tone')c={...c,pickup:{...c.pickup,tone:c.pickup.tone===.6?.2:.6}};
     if(phase==='range')c={...c,rangeNf:c.rangeNf===4.7?22:4.7};
     if(phase==='transistor')c={...c,transistorId:c.transistorId==='oc44-02'?'oc44-01':'oc44-02'};
     if(phase==='pickup')c={...c,pickup:{...PICKUP_PROFILES[3].config,volume:.7,tone:.6}};
     if(phase==='oversampling')c={...c,oversampling:c.oversampling===8?4:8};
     if(phase!=='stable')e.setConfig(c,phase==='ab'?'B':'A',1);
     await wait(['range','transistor','pickup','oversampling','ab'].includes(phase)?3000:700);
     rows.push({policy,phase,config:structuredClone(c),telemetry:records.slice(ri),applications:applications.slice(ai),application_latency_ms:applications.length>ai?applications[ai].at-start:null});
    }
   }
   return {rows,errors,userAgent:navigator.userAgent,scope:'Headless callback observations, not physical dropout measurements. Policy update rate held at 60 Hz; same deterministic stimulus and silent monitor. Clock resolution is reported in telemetry.'};
  }catch(error){return {rows,errors:[...errors,String(error)],userAgent:navigator.userAgent,scope:'Incomplete diagnostic: audio initialization or measurement failed'};}finally{e.dispose();}
 },Boolean(process.env.M91_DIAGNOSTIC));
 fs.mkdirSync('../artifacts/m91',{recursive:true});fs.writeFileSync(`../artifacts/m91/${process.env.M91_DIAGNOSTIC?'diagnostic-contended-':''}browser-${info.project.name}.json`,JSON.stringify(result,null,2));
 expect(result.errors).toEqual([]);
 for(const r of result.rows){expect(r.telemetry.length).toBeGreaterThan(0);expect(r.telemetry.every((t:any)=>t.diag.nonFiniteEvents===0)).toBe(true);if(r.phase!=='stable')expect(r.applications.length).toBeGreaterThan(0);}
 expect(result.rows.flatMap(r=>r.telemetry).some((t:any)=>t.dampingSamples>0)).toBe(true);
});

test('M91 research tools stay out of performance views',async({page})=>{
 await page.goto('/');await expect(page.getByLabel('Dynamic Integration Lab',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Research',exact:true}).click();
 await page.getByText('Dynamic Integration Lab - experimental',{exact:true}).click();
 await expect(page.getByLabel('Research integrator')).toHaveValue('original');
 await page.getByLabel('Research integrator').selectOption('be');
 await expect(page.getByText('Scientific Transition Viewer - measured offline traces',{exact:true})).toBeVisible();
 await page.screenshot({path:'test-results/m91-research.png',fullPage:true});
});
