import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const {default:create}=await import(pathToFileURL(path.resolve('build-wasm/rangemaster_dsp.js')));
const M=await create(), records=[];
const exe=['build/test_m91_integration.exe','build/test_m91_integration'].find(fs.existsSync);
if(!exe)throw Error('Build test_m91_integration');
for(const theta of [1,.55]) {
 const file=path.resolve(`build/m91-native-${theta}.bin`);
 execFileSync(path.resolve(exe),[file,...(theta===.55?['theta']:[])]);
 const native=fs.readFileSync(file);
 const h=M._rangemaster_create(),p=M._malloc(216),ip=M._malloc(1024),op=M._malloc(1024),sp=M._malloc(216);
 const v=new DataView(M.HEAPU8.buffer,p,216);
 v.setUint32(0,1,true);v.setUint32(4,104,true);v.setUint32(124,2,true);v.setUint32(128,3,true);v.setUint32(132,216,true);
 if(M._rangemaster_get_source_config(h,p)!==1)throw Error('get');
 v.setInt32(8,3,true);v.setInt32(16,8,true);v.setUint32(136,1,true);v.setFloat64(176,.6,true);v.setFloat64(192,.5,true);v.setFloat64(112,47,true);
 if(M._rangemaster_apply_source_config(h,p)!==1||M._rangemaster_prepare(h,48000,128)!==1)throw Error('prepare');
 if(M._rangemaster_set_research_integration(h,1,20.833333333,theta)!==1||M._rangemaster_set_research_integration(h,2,10,1)!==0)throw Error('research version');
 const x=new Float64Array(M.HEAPF64.buffer,ip,128),y=new Float64Array(M.HEAPF64.buffer,op,128);
 let offset=0,maxOutput=0,maxState=0;const maxSource=[0,0,0];let maxFullStorage=0;
 for(let b=0;b<80;b++) {
  if(b>=20 && b%3===0){v.setFloat64(112,47+30*((b-20)%15),true);if(M._rangemaster_apply_source_config(h,p)!==1)throw Error('update');}
  if(b===35){const old=v.getFloat64(112,true);v.setFloat64(112,NaN,true);if(M._rangemaster_apply_source_config(h,p)>=0)throw Error('rollback');v.setFloat64(112,old,true);}
  for(let i=0;i<128;i++)x[i]=.4*Math.sin((b*128+i)*.057);
  M._rangemaster_process_f64(h,ip,op,128);
  for(let i=0;i<128;i++,offset+=8)maxOutput=Math.max(maxOutput,Math.abs(y[i]-native.readDoubleLE(offset)));
  M._rangemaster_get_dynamic_state(h,sp,18);
  const state=new Float64Array(M.HEAPF64.buffer,sp,18);
  for(let i=0;i<18;i++,offset+=8)maxState=Math.max(maxState,Math.abs(state[i]-native.readDoubleLE(offset)));
  if(M._rangemaster_get_research_storage_state(h,1,sp,27)!==9)throw Error('full storage');
  const full=new Float64Array(M.HEAPF64.buffer,sp,27);
  for(let i=0;i<27;i++,offset+=8)maxFullStorage=Math.max(maxFullStorage,Math.abs(full[i]-native.readDoubleLE(offset)));
  if(M._rangemaster_get_research_storage_state(h,2,sp,27)!==0||M._rangemaster_get_research_storage_state(h,1,sp,26)!==0)throw Error('research snapshot version/size');
  if(M._rangemaster_get_source_probe(h,sp,3)!==1)throw Error('source probe');
  const source=new Float64Array(M.HEAPF64.buffer,sp,3);
  for(let i=0;i<3;i++,offset+=8)maxSource[i]=Math.max(maxSource[i],Math.abs(source[i]-native.readDoubleLE(offset)));
  if(M._rangemaster_get_research_damping_samples(h)!==native.readDoubleLE(offset))throw Error('transition decisions differ');offset+=8;
 }
 if(!(maxOutput<1e-10 && maxState<1e-9 && maxFullStorage<1e-9 && maxSource[0]<1e-10 && maxSource[1]<1e-12 && maxSource[2]<1e-12))throw Error(`equivalence ${maxOutput}, ${maxState}`);
 const damping=M._rangemaster_get_research_damping_samples(h);if(!(damping>0))throw Error('No event samples processed');
 records.push({theta,damping_samples:damping,max_output_error_fs:maxOutput,max_legacy_state_error:maxState,max_full_storage_and_history_error:maxFullStorage,max_source_probe_error_v_a_a:maxSource,samples:10240,scope:'Passive GP-AC, 8x, repeated localized integration and stepped resistance automation; ABI rollback and policy version rejection; five capacitor states exported by legacy telemetry plus pickup current/terminal/source-current probes. All nine physical/conjugate/history slots checked after processed blocks; exact damping sample count decisions.'});
 M._rangemaster_destroy(h);for(const ptr of [p,ip,op,sp])M._free(ptr);
}
fs.mkdirSync('artifacts/m91',{recursive:true});fs.writeFileSync('artifacts/m91/native-wasm.json',JSON.stringify(records,null,2));console.log(records);
