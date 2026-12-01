import { test,expect } from 'vitest';
import fs from 'node:fs';
import { syntheticCabinet } from '../src/audio/MonitoringGraph';
test('cepstral cabinets preserve reference passband and concentrate early energy',()=>{
 const sampleRate=48000;
 const ctx={sampleRate,createBuffer:(_c:number,n:number)=>{const a=new Float32Array(n);return {getChannelData:()=>a};}} as any;
 const rows:any[]=[];
 const response=(h:Float32Array,f:number)=>{let re=0,im=0;h.forEach((v,i)=>{re+=v*Math.cos(2*Math.PI*f*i/sampleRate);im-=v*Math.sin(2*Math.PI*f*i/sampleRate);});return {db:20*Math.log10(Math.max(1e-12,Math.hypot(re,im))),phase:Math.atan2(im,re)};};
 const reference=syntheticCabinet(ctx).getChannelData(0);
 for(const kind of ['linear','balanced','open','dark'] as const){
  const h=syntheticCabinet(ctx,kind).getChannelData(0);expect(h.every(Number.isFinite)).toBe(true);
  const energy=h.reduce((a,v)=>a+v*v,0),centroid=h.reduce((a,v,i)=>a+i*v*v,0)/energy;
  let cumulative=0,t50=0;for(let i=0;i<h.length;i++){cumulative+=h[i]*h[i];if(cumulative>=energy*.5){t50=i;break;}}
  const points=[80,110,200,500,1000,2000,3500,4200,5200,10000].map(hz=>({hz,...response(h,hz),group_delay_samples:-Math.atan2(Math.sin(response(h,hz+1).phase-response(h,hz-1).phase),Math.cos(response(h,hz+1).phase-response(h,hz-1).phase))*sampleRate/(4*Math.PI)}));
  let maxPassbandDb=0;for(let hz=200;hz<=3500;hz+=25)maxPassbandDb=Math.max(maxPassbandDb,Math.abs(response(h,hz).db-response(reference,hz).db));
  if(kind==='balanced'){expect(maxPassbandDb).toBeLessThan(.2);expect(centroid).toBeLessThan(100);expect(t50).toBeLessThan(100);}
  rows.push({kind,taps:h.length,centroid_samples:centroid,t50_samples:t50,max_reference_passband_difference_db:maxPassbandDb,response:points,impulse:Array.from(h)});
 }
 fs.mkdirSync('../artifacts/m81',{recursive:true});fs.writeFileSync('../artifacts/m81/cabinets.json',JSON.stringify(rows,null,2));
});
