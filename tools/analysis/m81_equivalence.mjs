import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
const {default:create}=await import(pathToFileURL(path.resolve('build-wasm/rangemaster_dsp.js')));
const M=await create(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'m81-'));
try {
 const executable=['build/m8/test_m81_state.exe','build/m8/test_m81_state','build/test_m81_state.exe','build/test_m81_state'].find(p=>fs.existsSync(p));if(!executable)throw Error('Build test_m81_state first');
 const file=path.join(tmp,'trace.bin');execFileSync(path.resolve(executable),[file]);const native=fs.readFileSync(file);
 const h=M._rangemaster_create(),c=M._malloc(128),ip=M._malloc(1024),op=M._malloc(1024),v=new DataView(M.HEAPU8.buffer,c,128);
 v.setUint32(0,1,true);v.setUint32(4,104,true);v.setUint32(124,2,true);
 if(M._rangemaster_get_physical_config(h,c)!==1)throw Error('get');v.setInt32(8,3,true);v.setInt32(16,8,true);v.setFloat64(112,47,true);
 if(M._rangemaster_apply_physical_config(h,c)!==1||M._rangemaster_prepare(h,48000,128)!==1)throw Error('prepare');
 const x=new Float64Array(M.HEAPF64.buffer,ip,128),y=new Float64Array(M.HEAPF64.buffer,op,128);let error=0;
 for(let b=0;b<60;b++){
  if(b%3===0){v.setFloat64(112,47+13*b,true);if(M._rangemaster_apply_physical_config(h,c)!==1)throw Error('update');}
  for(let i=0;i<128;i++)x[i]=.5*Math.sin((b*128+i)*.057);M._rangemaster_process_f64(h,ip,op,128);
  for(let i=0;i<128;i++){const n=native.readDoubleLE((b*128+i)*8);if(!Number.isFinite(n)||!Number.isFinite(y[i]))throw Error('nonfinite');error=Math.max(error,Math.abs(n-y[i]));}
 }
 if(error>1e-8)throw Error(`error ${error}`);
 fs.mkdirSync('artifacts/m81',{recursive:true});fs.writeFileSync('artifacts/m81/native-wasm-automation.json',JSON.stringify({samples:7680,updates:20,max_abs_error_fs:error},null,2));console.log({error});
 M._rangemaster_destroy(h);[c,ip,op].forEach(p=>M._free(p));
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
