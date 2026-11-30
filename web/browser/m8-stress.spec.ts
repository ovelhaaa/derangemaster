import {test,expect} from '@playwright/test';
import fs from 'node:fs';
test('M8 sustained physical transitions and monitoring',async({page},info)=>{
 test.skip(process.env.M8_SOAK!=='1','M8_SOAK=1 enables 60s physical/monitoring stress');
 test.setTimeout(120000);await page.goto('/');
 const result=await page.evaluate(async()=>{
 // @ts-ignore
 const {RangemasterAudioEngine}=await import('/src/audio/AudioEngine.ts');
 // @ts-ignore
 const {NOMINAL_DEFAULT_CONFIG}=await import('/src/state/presets.ts');
 const failures:string[]=[],records:any[]=[],applied:any[]=[];
 const engine=new RangemasterAudioEngine({onReady(){},onConfigApplied(c:any,s:any,k:any){applied.push({config:c,slot:s,kind:k});},onTelemetry(t:any){const {scopeInput,scopeOutput,...small}=t;records.push(small);},onError(e:string){failures.push(e);},onParamRejected(e:string){failures.push(e);},onContextState(){},onPlaybackPos(){}});
 await engine.init({...NOMINAL_DEFAULT_CONFIG,oversampling:8});engine.selectCabinet('synthetic');engine.setMonitorVolume(0);engine.play();
 let i=0;const start=performance.now();const timer=setInterval(()=>{
 const connected=i%5!==0;engine.setConfig({...NOMINAL_DEFAULT_CONFIG,oversampling:[4,8,16][i%3],emitterCapUf:[.1,1,4.7,47,100][i%5],bypassOhms:[0,47,220,1000,2200][i%5],emitterBypassEnabled:connected},i%2?'A':'B',1);
 engine.setMonitorMode(['direct','ir','aux-amp-ir'][i%3]);engine.setMonitoringSettings({ampDrive:.5,ampOutput:1,cabinetLevel:1,cabinetBypassed:i%7===0,compensate:false});if(i%13===0)engine.selectCabinet(i%2?'neutral':'synthetic');i++;
 },200);
 await new Promise(r=>setTimeout(r,60000));clearInterval(timer);engine.dispose();return {elapsed_ms:performance.now()-start,requests:i,failures,records,applied,userAgent:navigator.userAgent};
 });fs.writeFileSync(`../artifacts/m8/stress-${info.project.name}.json`,JSON.stringify(result,null,2));expect(result.failures).toEqual([]);expect(result.applied.length).toBeGreaterThan(10);expect(result.records.length).toBeGreaterThan(0);expect(result.records.every((t:any)=>t.diag.nonFiniteEvents===0)).toBe(true);
});
