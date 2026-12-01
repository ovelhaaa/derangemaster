import {execFileSync} from 'node:child_process';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';
const {default:create}=await import(pathToFileURL(path.resolve('build-wasm/rangemaster_dsp.js')));
const M=await create(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'m9-'));
try {
 const exe=['build/m8/test_m9_pickup.exe','build/m8/test_m9_pickup','build/test_m9_pickup.exe','build/test_m9_pickup'].find(p=>fs.existsSync(p));if(!exe)throw Error('Build test_m9_pickup');
 const file=path.join(tmp,'trace.bin');execFileSync(path.resolve(exe),[file]);const native=fs.readFileSync(file);
 const h=M._rangemaster_create(),c=M._malloc(216),ip=M._malloc(1024),op=M._malloc(1024),v=new DataView(M.HEAPU8.buffer,c,216);
 v.setUint32(0,1,true);v.setUint32(4,104,true);v.setUint32(124,2,true);v.setUint32(128,3,true);v.setUint32(132,216,true);
 if(M._rangemaster_get_source_config(h,c)!==1)throw Error('get');v.setInt32(8,3,true);v.setInt32(16,8,true);v.setUint32(136,1,true);v.setFloat64(176,.6,true);v.setFloat64(192,.5,true);
 if(M._rangemaster_apply_source_config(h,c)!==1||M._rangemaster_prepare(h,48000,128)!==1)throw Error('prepare');
 const x=new Float64Array(M.HEAPF64.buffer,ip,128),y=new Float64Array(M.HEAPF64.buffer,op,128);let error=0;
 for(let b=0;b<60;b++){
  if(b%3===0){v.setFloat64(176,.35+.005*b,true);v.setFloat64(192,.4+.004*b,true);if(M._rangemaster_apply_source_config(h,c)!==1)throw Error('update');}
  for(let i=0;i<128;i++)x[i]=.5*Math.sin((b*128+i)*.057);M._rangemaster_process_f64(h,ip,op,128);
  for(let i=0;i<128;i++)error=Math.max(error,Math.abs(y[i]-native.readDoubleLE((b*128+i)*8)));
 }
 if(!(error<1e-10))throw Error(`Native/WASM error ${error}`);
 fs.mkdirSync('artifacts/m9',{recursive:true});fs.writeFileSync('artifacts/m9/native-wasm.json',JSON.stringify({max_error_fs:error,samples:7680,source:'passive',volume_and_tone_updates:20,oversampling:8},null,2));
 M._rangemaster_destroy(h);M._free(c);M._free(ip);M._free(op);console.log('M9 Native/WASM max error',error);
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
