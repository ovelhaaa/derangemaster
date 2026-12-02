import {test,expect} from 'vitest';
import fs from 'node:fs';
import {instantiateRangemasterWasm,applyFullConfigToHandle} from '../src/wasm/rangemasterWasm';
import {NOMINAL_DEFAULT_CONFIG} from '../src/state/presets';
import {DEFAULT_PICKUP} from '../src/state/pickups';
test('passive WASM endpoints, automation, rollback and old preset semantics',async()=>{
 const M=await instantiateRangemasterWasm(new Uint8Array(fs.readFileSync('public/wasm/rangemaster_dsp.wasm')).buffer);
 const h=M._rangemaster_create(),ptr=M._malloc(216),ip=M._malloc(1024),op=M._malloc(1024);
 try{
  const base={...NOMINAL_DEFAULT_CONFIG,oversampling:8 as const,pickup:{...DEFAULT_PICKUP,enabled:true}};
  expect(applyFullConfigToHandle(M,h,base).ok).toBe(true);expect(M._rangemaster_prepare(h,48000,128)).toBe(1);
  const input=new Float64Array(M.HEAPF64.buffer,ip,128);input.forEach((_,i)=>input[i]=.2*Math.sin(i*.04));
  for(const volume of [1,.8,.6,.4,.2,.1,0])for(const tone of [1,.4,0]){
   expect(applyFullConfigToHandle(M,h,{...base,pickup:{...base.pickup,volume,tone}}).ok, `volume=${volume},tone=${tone}`).toBe(true);
   M._rangemaster_process_f64(h,ip,op,128);
   expect(M._rangemaster_get_dynamic_state(h,ptr,18)).toBe(5);
   expect(Array.from(new Float64Array(M.HEAPF64.buffer,op,128)).every(Number.isFinite)).toBe(true);
  }
  expect(applyFullConfigToHandle(M,h,{...base,pickup:{...base.pickup,inductanceH:NaN}}).ok).toBe(false);
  expect(applyFullConfigToHandle(M,h,NOMINAL_DEFAULT_CONFIG).ok).toBe(true);
  const v=new DataView(M.HEAPU8.buffer,ptr,216);v.setUint32(0,1,true);v.setUint32(4,104,true);v.setUint32(124,2,true);v.setUint32(128,3,true);v.setUint32(132,216,true);
  expect(M._rangemaster_get_source_config(h,ptr)).toBe(1);expect(v.getUint32(136,true)).toBe(0);
 }finally{M._rangemaster_destroy(h);M._free(ptr);M._free(ip);M._free(op);}
});
