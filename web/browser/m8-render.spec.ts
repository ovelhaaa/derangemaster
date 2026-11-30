import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
test('M8 reproducible Aux Amp + Cabinet listening renders',async({page},info)=>{
 test.skip(process.env.M8_RENDER_PACK!=='1'||info.project.name!=='chromium','M8_RENDER_PACK=1 renders original synthetic listening files in Chromium');
 await page.goto('/');const root=path.resolve('../artifacts/m8'),manifest=JSON.parse(fs.readFileSync(path.join(root,'listening-manifest.json'),'utf8'));
 const files=[];const targets:Record<string,number>={};
 for(const entry of manifest.files.filter((e:any)=>e.context==='direct' && e.file.includes('-raw-direct'))){
  const encoded=fs.readFileSync(path.join(root,entry.file)).toString('base64');
  const result=await page.evaluate(async({encoded,target})=>{
   // @ts-ignore
   const {applyMonitoringOffline,encodeFloat32Wav}=await import('/src/audio/OfflineExport.ts');
   // @ts-ignore
   const {syntheticCabinet,DEFAULT_MONITORING}=await import('/src/audio/MonitoringGraph.ts');
   const ctx=new OfflineAudioContext(1,1,48000),bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),decoded=await ctx.decodeAudioData(bytes.buffer);
   const y=await applyMonitoringOffline(decoded.getChannelData(0),48000,'aux-amp-ir',syntheticCabinet(ctx),.75,true,{...DEFAULT_MONITORING,ampDrive:.5});
   const encode=async(z:Float32Array)=>{const wav=new Uint8Array(await encodeFloat32Wav(z,48000).arrayBuffer());let binary='';for(let i=0;i<wav.length;i+=16384)binary+=String.fromCharCode(...wav.subarray(i,i+16384));return btoa(binary);};
   let peak=0,sum=0;for(const v of y){peak=Math.max(peak,Math.abs(v));sum+=v*v;}const rms=Math.sqrt(sum/y.length),gain=(target||rms)/rms;
   return {wav:await encode(y),matched:await encode(Float32Array.from(y,v=>v*gain)),peak,rms,gain};
  },{encoded,target:targets[String(entry.input_peak_v)]||null});
  targets[String(entry.input_peak_v)] ||= result.rms;
  const name=entry.file.replace('-direct.wav','-amp-cabinet.wav');fs.writeFileSync(path.join(root,name),Buffer.from(result.wav,'base64'));files.push({...entry,file:name,context:'amp-cabinet',peak:result.peak});
  const matched=name.replace('-raw-', '-rms-');fs.writeFileSync(path.join(root,matched),Buffer.from(result.matched,'base64'));files.push({...entry,file:matched,context:'amp-cabinet',peak:result.peak*result.gain,match_gain:result.gain});
 }
 fs.writeFileSync(path.join(root,'amp-listening-manifest.json'),JSON.stringify({browser:'Chromium',chain:{mode:'aux-amp-ir',ampDrive:.5,ampOutput:1,cabinetLevel:1,monitorVolume:.75,compensate:false,cabinet:'Synthetic FIR v1'},level_matching:'Static scalar after the complete monitor chain, matched to candidate A within each input level; preserves identical Aux Amp excitation in raw/matched exports',files},null,2));
});
