// Run against a deliberately small checked-stack build or the production module.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const modulePath=path.resolve(process.argv[2]||'build-wasm/rangemaster_dsp.js');
const expectOverflow=process.argv.includes('--expect-overflow');
let completed=0,error=null;
try {
 const {default:create}=await import(pathToFileURL(modulePath));
 const M=await create();
 const h=M._rangemaster_create(),p=M._malloc(216),ip=M._malloc(1024),op=M._malloc(1024);
 const v=new DataView(M.HEAPU8.buffer,p,216);
 v.setUint32(0,1,true);v.setUint32(4,104,true);v.setUint32(124,2,true);v.setUint32(128,3,true);v.setUint32(132,216,true);
 if(M._rangemaster_get_source_config(h,p)!==1)throw Error('source get');
 v.setInt32(8,3,true);v.setInt32(16,8,true);v.setUint32(136,1,true);
 if(M._rangemaster_apply_source_config(h,p)!==1||M._rangemaster_prepare(h,48000,128)!==1)throw Error('prepare');
 const input=new Float64Array(M.HEAPF64.buffer,ip,128);
 for(let i=0;i<128;i++)input[i]=.2*Math.sin(i*.04);
 for(const volume of [1,.8,.6,.4,.2,.1,0])for(const tone of [1,.4,0]) {
  v.setFloat64(176,volume,true);v.setFloat64(192,tone,true);
  if(M._rangemaster_apply_source_config(h,p)!==1)throw Error(`update ${volume},${tone}`);
  M._rangemaster_process_f64(h,ip,op,128);completed++;
 }
 M._rangemaster_destroy?.(h);for(const ptr of [p,ip,op])M._free(ptr);
}catch(e){error=String(e);}
const overflow=error!==null && /stack overflow|stack limits/i.test(error);
const report={expected_overflow:expectOverflow,detected_overflow:overflow,completed_endpoint_blocks:completed,error,scope:'Controlled stack-bound regression, not measured maximum production stack use'};
fs.mkdirSync('artifacts/m91',{recursive:true});
fs.writeFileSync(`artifacts/m91/stack-${expectOverflow?'64k':'256k'}.json`,JSON.stringify(report,null,2));
console.log(report);
if(expectOverflow?!overflow:error!==null||completed!==21)process.exitCode=1;
