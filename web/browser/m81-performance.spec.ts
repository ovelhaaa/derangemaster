import {test,expect} from '@playwright/test';
import fs from 'node:fs';
test('M81 continuous control response and separate structural costs',async({page},info)=>{
 test.setTimeout(120000);await page.goto('/');
 const result=await page.evaluate(async()=>{
 // @ts-ignore
 const {RangemasterAudioEngine}=await import('/src/audio/AudioEngine.ts');
 // @ts-ignore
 const {NOMINAL_DEFAULT_CONFIG}=await import('/src/state/presets.ts');
 const applied:any[]=[],records:any[]=[],errors:string[]=[];let requested=performance.now();
 const e=new RangemasterAudioEngine({onReady(){},onConfigApplied(c:any,s:any,k:any){applied.push({config:c,kind:k,ms:performance.now()-requested});},onTelemetry(t:any){const{scopeInput,scopeOutput,...small}=t;records.push(small);},onError(x:string){errors.push(x);},onParamRejected(x:string){errors.push(x);},onContextState(){},onPlaybackPos(){}});
 const base={...NOMINAL_DEFAULT_CONFIG,oversampling:8,bypassOhms:47};await e.init(base);e.setMonitorVolume(0);e.play();
 const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));await wait(500);const rows:any[]=[];
 for(const kind of ['stable','character','drive','bias','range','ab','transistor','ir','oversampling']){
  e.resetPerformanceMetrics();await wait(150);
  const start=performance.now(),ai=applied.length,ri=records.length;
  for(let i=0;i<(kind==='stable'?1:kind==='character'||kind==='drive'||kind==='bias'?12:2);i++){
   requested=performance.now();
   if(kind==='character')e.setConfig({...base,bypassOhms:47+60*i},'A',1);
   if(kind==='drive')e.setConfig({...base,inputVolts:.1+i*.05},'A',1);
   if(kind==='bias')e.setConfig({...base,biasTrim:1+i*.02},'A',1);
   if(kind==='range')e.setConfig({...base,rangeNf:i?4.7:22},'A',1);
   if(kind==='ab')e.setConfig(base,i?'A':'B',1);
   if(kind==='transistor')e.setConfig({...base,transistorId:i?'oc44-02':'ac128-02'},'A',1);
   if(kind==='ir')e.selectCabinet(i?'balanced':'synthetic');
   if(kind==='oversampling')e.setConfig({...base,oversampling:i?8:4},'A',1);
   await wait(['character','drive','bias'].includes(kind)?100:2000);
  }
  const a=applied.slice(ai),t=records.slice(ri);const sorted=a.map(v=>v.ms).sort((a,b)=>a-b);
  const p=(q:number)=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]:null;
  rows.push({kind,elapsed_ms:performance.now()-start,applied:a,p50_ms:p(.5),p95_ms:p(.95),p99_ms:p(.99),p999_ms:p(.999),max_ms:sorted.at(-1)??null,telemetry:t});
 }
 e.dispose();return {rows,errors,userAgent:navigator.userAgent,note:'Main-thread request to acknowledgement; single outstanding request, 100ms intervals for parametric controls. Callback histograms reset before each phase, 100us bins; observed clock resolution is reported. Overruns are not physical dropout counts.'};
 });fs.mkdirSync('../artifacts/m81',{recursive:true});fs.writeFileSync(`../artifacts/m81/performance-${info.project.name}.json`,JSON.stringify(result,null,2));expect(result.errors).toEqual([]);
 // Responsiveness goals are experimental measurements, not host-independent CI guarantees.
 for(const kind of ['character','drive','bias']){const row=result.rows.find(r=>r.kind===kind)!;expect(row.applied.length).toBeGreaterThan(0);expect(row.p50_ms).not.toBeNull();}
 expect(result.rows.every(r=>r.telemetry.length>0)).toBe(true);
 expect(result.rows.flatMap(r=>r.telemetry).every(t=>t.diag.nonFiniteEvents===0)).toBe(true);
});
test('M81 presentation, physical exact values and keyboard reset',async({page})=>{
 await page.goto('/');const knob=page.getByRole('slider',{name:'CHARACTER',exact:true});await expect(knob).toHaveAttribute('aria-valuenow','0');
 await knob.focus();await page.keyboard.press('ArrowRight');await expect(knob).toHaveAttribute('aria-valuenow','2.5');
 await page.getByRole('button',{name:'Classic',exact:true}).click();await expect(knob).toHaveCount(0);
 await page.getByRole('button',{name:'Extended',exact:true}).click();await expect(knob).toHaveAttribute('aria-valuenow','2.5');
 await knob.focus();await page.keyboard.press('Home');await expect(knob).toHaveAttribute('aria-valuenow','0');
 await page.getByRole('button',{name:'Research',exact:true}).click();await page.getByRole('button',{name:'Advanced & GP Ablation',exact:true}).click();
 await page.getByLabel('Bypass resistor',{exact:true}).fill('2200');await expect(knob).toHaveAttribute('aria-valuenow','100');await expect(page.getByText(/2200.00 Ω/)).toBeVisible();
 await page.screenshot({path:'test-results/m81-performance.png',fullPage:true});
});

