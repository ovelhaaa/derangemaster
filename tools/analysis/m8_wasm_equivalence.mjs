import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),{default:create}=await import(pathToFileURL(path.join(root,'build-wasm/rangemaster_dsp.js')).href),M=await create();
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'m8-equivalence-'));const rows=[];
try {
for(const v of [{cap:47,r:0,on:1},{cap:4.7,r:220,on:1},{cap:47,r:0,on:0},{cap:.1,r:2200,on:1}]){
 const args=['--c2-uf',String(v.cap),'--bypass-ohms',String(v.r),...(v.on?[]:['--emitter-open'])];
 const dst=path.join(temp,'out.wav');execFileSync(path.join(root,'build/m8/rangemaster-render.exe'),['--gen','sine','--duration','.1','--freq','500','--amp','1','--engine','gp-ac','--transistor','oc44-02','--oversampling','8','--input-volts','.35','--output',dst,...args]);
 const bytes=fs.readFileSync(dst);let off=12;while(bytes.toString('ascii',off,off+4)!=='data')off+=8+bytes.readUInt32LE(off+4);const n=bytes.readUInt32LE(off+4)/4;off+=8;
 const h=M._rangemaster_create(),c=M._malloc(128),input=M._malloc(n*8),output=M._malloc(n*8),state=M._malloc(144);
 try {
 const b=new DataView(M.HEAPU8.buffer,c,128);b.setUint32(0,1,true);b.setUint32(4,104,true);if(M._rangemaster_get_config(h,c)!==1)throw Error('get config');
 b.setFloat64(40,.35,true);b.setFloat64(104,v.cap,true);b.setFloat64(112,v.r,true);b.setUint32(120,v.on,true);b.setUint32(124,2,true);
 if(M._rangemaster_apply_physical_config(h,c)!==1||M._rangemaster_prepare(h,48000,128)!==1)throw Error('prepare');
 const x=new Float64Array(M.HEAPF64.buffer,input,n);for(let i=0;i<n;i++)x[i]=Math.sin(2*Math.PI*500*i/48000);M._rangemaster_process_f64(h,input,output,n);const y=new Float64Array(M.HEAPF64.buffer,output,n);let err=0;for(let i=0;i<n;i++){const native=bytes.readFloatLE(off+4*i);if(!Number.isFinite(native)||!Number.isFinite(y[i]))throw Error(`nonfinite audio sample ${i}`);err=Math.max(err,Math.abs(y[i]-native));}
 const capCount=M._rangemaster_get_dynamic_state(h,state,18);if(!Number.isFinite(err)||err>1e-6||capCount!==(v.on?5:4))throw Error(`equivalence ${err}, cap count ${capCount}`);
 const dynamics=Array.from(new Float64Array(M.HEAPF64.buffer,state,18));if(!dynamics.every(Number.isFinite))throw Error('nonfinite probe');
 b.setFloat64(112,NaN,true);if(M._rangemaster_apply_physical_config(h,c)!==-118)throw Error('invalid accepted');
 rows.push({...v,max_abs_error:err,capCount,dynamics});
 }finally{for(const p of[c,input,output,state])M._free(p);M._rangemaster_destroy(h);}
}
}finally{fs.rmSync(temp,{recursive:true,force:true});}
fs.writeFileSync('artifacts/m8/native-wasm-physical.json',JSON.stringify(rows,null,2));console.log('M8 Native/WASM physical variants passed',rows.map(r=>r.max_abs_error));
