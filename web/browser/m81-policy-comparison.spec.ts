import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
test.beforeAll(()=>execFileSync(process.execPath,['scripts/build-m8-policy.mjs']));
for(const policy of ['m8','m81'])test(`${policy} Character request policy comparison`,async({page},info)=>{
 test.setTimeout(30000);
 await page.goto('/');
 const result=await page.evaluate(async(policy)=>{
 const add=AudioWorklet.prototype.addModule;
 AudioWorklet.prototype.addModule=function(url,opts){return add.call(this,policy==='m8'?'/worklet/m8-policy.js':url,opts);};
 // @ts-ignore
 const {RangemasterAudioEngine}=await import('/src/audio/AudioEngine.ts');
 // @ts-ignore
 const {NOMINAL_DEFAULT_CONFIG}=await import('/src/state/presets.ts');
 const requests=new Map<number,number>(),applied:any[]=[],records:any[]=[],errors:string[]=[];
 const engine=new RangemasterAudioEngine({onReady(){},onConfigApplied(c:any,_s:any,kind:any){const at=requests.get(c.bypassOhms);if(at!==undefined)applied.push({r:c.bypassOhms,ms:performance.now()-at,kind});},onTelemetry(t:any){const {scopeInput,scopeOutput,...small}=t;records.push(small);},onError(e:string){errors.push(e);},onParamRejected(e:string){errors.push(e);},onContextState(){},onPlaybackPos(){}});
 const base={...NOMINAL_DEFAULT_CONFIG,oversampling:8,bypassOhms:47};await engine.init(base);engine.setMonitorVolume(0);engine.play();
 const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));await wait(300);
 for(let i=0;i<12;i++){const r=60+70*i;requests.set(r,performance.now());engine.setConfig({...base,bypassOhms:r},'A',1);await wait(100);}
 await wait(4500);engine.dispose();return {requests:Array.from(requests),applied,records,errors,userAgent:navigator.userAgent,note:'M8 vs M8.1 worklet policy on the same M8.1 WASM core, 8×. This isolates scheduling/replay; not a full historical binary comparison.'};
 },policy);fs.mkdirSync('../artifacts/m81',{recursive:true});fs.writeFileSync(`../artifacts/m81/policy-${policy}-${info.project.name}.json`,JSON.stringify(result,null,2));expect(result.errors).toEqual([]);expect(result.applied.at(-1)?.r).toBe(830);expect(result.records.length).toBeGreaterThan(0);
 if(policy==='m8')expect(result.applied.every(v=>v.kind==='transition-complete')).toBe(true);
 if(policy==='m81'){expect(result.applied.length).toBeGreaterThan(0);expect(result.applied.every(v=>v.kind==='physical')).toBe(true);}
});
