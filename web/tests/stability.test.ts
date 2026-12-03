import { beforeAll, describe, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import { applyFullConfigToHandle, CONFIG_OFFSETS, instantiateRangemasterWasm, writeConfig, verifyWasmBytes } from '../src/wasm/rangemasterWasm';
import { NOMINAL_DEFAULT_CONFIG } from '../src/state/presets';
import { computeFileLevelMatchGains, renderWasmSlice } from '../src/audio/LevelMatch';
import { encodeFloat32Wav, exportWavAndManifest } from '../src/audio/OfflineExport';
import type { RangemasterWasmModule } from '../src/wasm/rangemasterWasm';
import { fractionalCoefficients } from '../src/audio/LatencyAlignment';

const wasm = fs.readFileSync('public/wasm/rangemaster_dsp.wasm');
let M: RangemasterWasmModule;
let Processor: any;
class BaseProcessor { port = { messages: [] as any[], onmessage: null, postMessage(msg: unknown) { this.messages.push(structuredClone(msg)); } }; }
beforeAll(async () => {
  M = await instantiateRangemasterWasm(new Uint8Array(wasm).buffer);
  Object.assign(globalThis, { sampleRate: 48000, AudioWorkletProcessor: BaseProcessor, registerProcessor: (_: string, p: any) => { Processor = p; } });
  await import('../src/worklet/rangemaster-processor');
});
const cfg = () => structuredClone(NOMINAL_DEFAULT_CONFIG);
async function processor() {
  const p = new Processor(); await p.initWasm(new Uint8Array(wasm).buffer, cfg(), 'A');
  expect(p.ready).toBe(true); return p;
}
function block(p: any, phase: number, kind = 'sine') {
  const input = new Float32Array(128), out = new Float32Array(128);
  for (let i = 0; i < 128; ++i) {
    const t = phase * 128 + i;
    input[i] = kind === 'silence' ? 0 : kind === 'impulse' ? (t === 0 ? 0.5 : 0) : kind === 'noise' ? Math.sin(t * 123.4567) * .3 : kind === 'multitone' ? .2 * (Math.sin(t * .02) + Math.sin(t * .131)) : kind === 'di' ? Math.exp(-(t%12000)/3000)*.3*(Math.sin(t*.02)+.5*Math.sin(t*.04)) : .4 * Math.sin(t * .057);
  }
  p.process([[input]], [[out]]); expect(Array.from(out).every(Number.isFinite)).toBe(true); return out;
}
describe('C ABI on real WASM', () => {
  test('runtime integrity rejects stale or corrupted WASM', async () => {
    await expect(verifyWasmBytes(new Uint8Array(wasm).buffer)).resolves.toBeUndefined();
    await expect(verifyWasmBytes(new ArrayBuffer(80))).rejects.toThrow(/hash mismatch/);
  });
  test('binary layout, rollback and rebuild count', () => {
    expect(CONFIG_OFFSETS).toEqual([0,4,8,12,16,20,24,32,40,48,56,64,72,80,88,96,100]);
    expect(M._rangemaster_get_config_struct_size()).toBe(104);
    const h = M._rangemaster_create(), ptr = M._malloc(104);
    try {
      expect(applyFullConfigToHandle(M,h,cfg()).ok).toBe(true);
      expect(M._rangemaster_prepare(h,48000,128)).toBe(1);
      const before = M._rangemaster_get_matrix_rebuild_count(h);
      const invalid = { ...cfg(), engine: 'em-dc', boost: .3, outputRefVolts: -1 } as any;
      expect(applyFullConfigToHandle(M,h,invalid).error).toContain('outputRefVolts');
      const view = new DataView(M.HEAPU8.buffer,ptr,104); writeConfig(view,cfg());
      expect(M._rangemaster_get_config(h,ptr)).toBe(1);
      expect(view.getInt32(8,true)).toBe(3); expect(view.getFloat64(24,true)).toBe(cfg().boost);
      expect(M._rangemaster_get_matrix_rebuild_count(h)).toBe(before);
      expect(applyFullConfigToHandle(M,h,{...cfg(),inputVolts:.6}).ok).toBe(true);
      expect(M._rangemaster_get_matrix_rebuild_count(h)).toBe(before);
    } finally { M._free(ptr); M._rangemaster_destroy(h); }
  });
  test('invalid imported names are rejected, never replaced by nominal defaults', () => {
    expect(() => writeConfig(new DataView(new ArrayBuffer(104)), {...cfg(),transistorId:'unknown'})).toThrow();
    expect(() => writeConfig(new DataView(new ArrayBuffer(104)), {...cfg(),oversampling:8.7} as any)).toThrow(/integer/);
    expect(() => writeConfig(new DataView(new ArrayBuffer(104)), {...cfg(),gpAblation:{a:true,b:true,c:true,d:true,e:true}} as any)).toThrow(/ablation/);
  });
  test('latency table', () => {
    const h = M._rangemaster_create();
    try { for (const [os, latency] of [[1,0],[2,30.5],[4,37.75],[8,39.875],[16,40.6875]]) {
      expect(applyFullConfigToHandle(M,h,{...cfg(),oversampling:os} as any).ok).toBe(true);
      expect(M._rangemaster_prepare(h,48000,128)).toBe(1); expect(M._rangemaster_get_latency_samples(h)).toBe(latency);
    } } finally { M._rangemaster_destroy(h); }
  });
});
describe('quantum state machine', () => {
  test('a match-gain change during fade remains smoothed across commit', async () => {
    const p = await processor();
    p.currentLevelMatchGain=.25; p.targetLevelMatchGain=.25;
    p.handleMessage({type:'set-config',requestId:1,slot:'B',config:{...cfg(),oversampling:1},levelMatchGain:.25});
    block(p,0); expect(p.state).toBe('CROSSFADE');
    p.handleMessage({type:'set-level-match',gainA:.5,gainB:1});
    expect(p.targetLevelMatchGain).toBe(.5); expect(p.candLevelMatchGain).toBe(1);
    block(p,1); expect(p.state).toBe('COMMIT');
    expect(p.currentCandLevelMatchGain).toBeLessThan(1);
    block(p,2); expect(p.activeSlot).toBe('B');
    expect(p.currentLevelMatchGain).toBeGreaterThan(.9); expect(p.currentLevelMatchGain).toBeLessThan(1);
  });
  test('identical A/B is sample-exact and preserves state', async () => {
    const p = await processor(), reference = await processor(); let max = 0;
    for (let b=0;b<100;b++) {
      if (b===50) p.handleMessage({type:'set-config',requestId:1,slot:'B',config:cfg(),levelMatchGain:1});
      const a=block(p,b), r=block(reference,b); for(let i=0;i<128;i++) max=Math.max(max,Math.abs(a[i]-r[i]));
    }
    expect(max).toBe(0); expect(p.activeSlot).toBe('B');
  });
  test.each(['sine','impulse','noise','multitone'])('transitions and latest valid request with %s', async kind => {
    const p = await processor();
    for(let b=0;b<150;b++) block(p,b,kind);
    const inputPtr = p.inPtr;
    p.handleMessage({type:'set-config',requestId:1,slot:'B',config:{...cfg(),oversampling:1},levelMatchGain:.8});
    block(p,150,kind); expect(p.state).toBe('WARMUP');
    p.handleMessage({type:'set-config',requestId:2,slot:'A',config:{...cfg(),oversampling:16},levelMatchGain:.7});
    p.handleMessage({type:'set-config',requestId:3,slot:'B',config:{...cfg(),rangeNf:22},levelMatchGain:.6});
    p.handleMessage({type:'set-config',requestId:4,slot:'A',config:{...cfg(),outputRefVolts:-1},levelMatchGain:1});
    for(let b=151;b<1600;b++) { const h=p.hActive; block(p,b,kind); if(h!==p.hActive) expect(p.xfadePos).toBeLessThan(128); }
    expect(p.activeSlot).toBe('B'); expect(p.activeRequestId).toBe(3);
    expect(p.activeConfig.rangeNf).toBe(22); expect(p.currentLevelMatchGain).toBeCloseTo(.6);
    expect(p.inPtr).toBe(inputPtr); expect(p.warmPtr).not.toBe(p.inPtr);
    expect(p.port.messages.some((m:any)=>m.type==='param-rejected'&&m.requestId===4)).toBe(true);
  });
  test('dry and bypass have exactly 73 samples delay', async () => {
    const p = await processor(); p.bypassed=true; p.bypassMix=1;
    const out=block(p,0,'impulse'); expect(out[73]).toBe(.5);
    expect(out.filter((v:number)=>v!==0).length).toBe(1);
  });
  test('largest supported quantum catches up without reusing current input', async () => {
    const p = await processor(), input = new Float32Array(1024).fill(.1), out = new Float32Array(1024);
    for (let b=0;b<32;b++) p.process([[input]],[[out]]);
    p.handleMessage({type:'set-config',requestId:1,slot:'B',config:{...cfg(),oversampling:1},levelMatchGain:1});
    for (let b=0;b<100;b++) p.process([[input]],[[out]]);
    expect(p.activeSlot).toBe('B'); expect(p.state).toBe('IDLE');
    expect(Array.from(p.inView.slice(0,1024))).toEqual(Array.from(input));
  });
  test('WASM initialization failure is reported', async () => {
    const p=new Processor(); await p.initWasm(new ArrayBuffer(20),cfg(),'A');
    expect(p.ready).toBe(false); expect(p.port.messages.at(-1).type).toBe('wasm-error');
  });
});
describe('offline listening and export', () => {
  test('Raw export cannot silently include requested RMS gain or monitoring', async () => {
    const input=Float32Array.from({length:1024},(_,i)=>.2*Math.sin(i*.057));
    const options={mode:'raw',target:'A',levelMatched:true,matchGain:4,includeMonitoring:true,monitorMode:'direct',cabinetIrBuffer:null,monitorVolume:.2,inputLabel:'test',slotConfig:cfg()} as const;
    const raw=await exportWavAndManifest(M,input,48000,options);
    const reference=await exportWavAndManifest(M,input,48000,{...options,levelMatched:false,includeMonitoring:false});
    expect(new Uint8Array(await raw.wavBlob.arrayBuffer())).toEqual(new Uint8Array(await reference.wavBlob.arrayBuffer()));
    const manifest=JSON.parse(raw.manifestJson);
    expect(manifest.level_matching.enabled).toBe(false); expect(manifest.monitoring_chain.included).toBe(false);
  });
  test('identical RMS match, silence handling and no excerpt truncation', () => {
    const input=Float32Array.from({length:48000},(_,i)=>.2*Math.sin(i*.057));
    const gains=computeFileLevelMatchGains(M,input,48000,cfg(),cfg());
    expect(gains.gainA).toBe(gains.gainB);
    expect(()=>computeFileLevelMatchGains(M,new Float32Array(48000),48000,cfg(),cfg())).toThrow(/Silent/);
  });
  test('WAV and manifest include build, ABI, hash and tail semantics', async () => {
    const input=Float32Array.from({length:1024},(_,i)=>.2*Math.sin(i*.057));
    const result=await exportWavAndManifest(M,input,48000,{mode:'full-tail',target:'A',levelMatched:false,matchGain:1,includeMonitoring:false,monitorMode:'direct',cabinetIrBuffer:null,monitorVolume:1,inputLabel:'test',slotConfig:cfg()});
    const manifest=JSON.parse(result.manifestJson); expect(manifest.input_sha256).toHaveLength(64); expect(manifest.config_abi_version).toBe(1);
    expect(result.wavBlob.size).toBe(44+(1024+96000)*4);
    const wav=new DataView(await encodeFloat32Wav(input,48000).arrayBuffer()); expect(wav.getUint16(20,true)).toBe(3); expect(wav.getUint32(40,true)).toBe(4096);
  });
});

test('warmup history length investigation on every engine', () => {
  const history=Float32Array.from({length:48000},(_,i)=>(i<43000?.6:.2)*Math.sin(i*.057));
  const rows=[];
  for(const engine of ['em-dc','em-ac','gp-dc','gp-ac','calibrated-oc44']) {
    const config={...cfg(),engine} as any;
    const full=renderWasmSlice(M,history,48000,config);
    for(const n of [256,512,1024,2048,4096,8192,16384,32768]) {
      const start=history.length-128-n;
      const short=renderWasmSlice(M,history.slice(start),48000,config);
      let sq=0, max=0;
      for(let i=0;i<128;i++){const d=short[n+i]-full[full.length-128+i];sq+=d*d;max=Math.max(max,Math.abs(d));}
      rows.push({engine,historySamples:n,rmsResidual:Math.sqrt(sq/128),maxResidual:max});
    }
  }
  fs.mkdirSync('../artifacts/m71',{recursive:true}); fs.writeFileSync('../artifacts/m71/warmup.json',JSON.stringify(rows,null,2));
  expect(rows.every(r=>Number.isFinite(r.rmsResidual))).toBe(true);
});

test('fractional delay magnitude and phase investigation', () => {
  const rows=[];
  for (const frac of [.125,.25,.3125,.5]) {
    for (const method of ['linear','cubic','sinc63']) {
      const taps=method==='linear' ? [1-frac,frac] : method==='cubic' ? [(1-frac)*(2-frac)*(3-frac)/6,frac*(2-frac)*(3-frac)/2,-frac*(1-frac)*(3-frac)/2,frac*(1-frac)*(2-frac)/6] : Array.from(fractionalCoefficients(frac));
      let maxDb=0,maxPhase=0;
      for(let f=20;f<=20000;f+=20){
        const w=2*Math.PI*f/48000;
        let re=0,im=0;
        taps.forEach((t,j)=>{const phase=-w*(j-(method==='sinc63'?31:0));re+=t*Math.cos(phase);im+=t*Math.sin(phase);});
        const db=20*Math.log10(Math.hypot(re,im));
        const phase=Math.atan2(im,re)+w*frac;
        maxDb=Math.max(maxDb,Math.abs(db));maxPhase=Math.max(maxPhase,Math.abs(phase));
      }
      rows.push({frac,method,maxMagnitudeErrorDb:maxDb,maxPhaseErrorRadians:maxPhase});
      if(method==='sinc63'){expect(maxDb).toBeLessThan(.01);expect(maxPhase).toBeLessThan(.001);}
    }
  }
  fs.writeFileSync('../artifacts/m71/fractional-delay.json',JSON.stringify(rows,null,2));
});


test('M8 physical topology transitions, rejection and restoration', async () => {
  const p=await processor();
  let b=0;
  for(const [id,patch] of [{bypassOhms:220,emitterCapUf:4.7},{emitterBypassEnabled:false},{bypassOhms:0,emitterCapUf:47,emitterBypassEnabled:true}].entries()) {
    p.handleMessage({type:'set-config',requestId:id+1,slot:'B',config:{...cfg(),...patch},levelMatchGain:1});
    for(let i=0;i<700;i++) block(p,b++,'sine');
    expect(p.state).toBe('IDLE'); expect(p.activeRequestId).toBe(id+1);
    expect(p.activeConfig).toMatchObject(patch);
  }
  p.handleMessage({type:'set-config',requestId:4,slot:'A',config:{...cfg(),bypassOhms:-1},levelMatchGain:1});
  for(let i=0;i<20;i++)block(p,b++,'sine');
  expect(p.activeRequestId).toBe(3);expect(p.port.messages.some((m:any)=>m.type==='param-rejected'&&m.requestId===4)).toBe(true);
  const telemetry=p.port.messages.filter((m:any)=>m.type==='telemetry').at(-1).telemetry;
  expect(telemetry.capCount).toBe(5);expect(telemetry.dynamicState.every(Number.isFinite)).toBe(true);
});

test('M81 positive resistance automation, rates and measured discontinuities', async () => {
  const rows:any[]=[];
  for (const hz of [10,20,30,60]) for (const stimulus of ['sine','impulse','multitone','noise','di','silence']) {
    const p=new Processor(); const initial={...cfg(),bypassOhms:47,oversampling:8};
    await p.initWasm(new Uint8Array(wasm).buffer,initial,'A');p.physicalUpdateHz=hz;
    let id=0,previous=0,maxDelta=0,peak=0;const latencies:number[]=[];
    for(let b=0;b<300;b++) {
      if(b%6===0) {
        p.handleMessage({type:'set-config',requestId:++id,slot:'A',config:{...initial,bypassOhms:47+800*(.5+.5*Math.sin(b*.04))},levelMatchGain:1});
        p.handleMessage({type:'set-config',requestId:++id,slot:'A',config:{...initial,bypassOhms:-1},levelMatchGain:1});
      }
      const out=block(p,b,stimulus);
      for(const y of out){maxDelta=Math.max(maxDelta,Math.abs(y-previous));peak=Math.max(peak,Math.abs(y));previous=y;}
      expect(['WARMUP','CROSSFADE']).not.toContain(p.state);
    }
    p.handleMessage({type:'set-config',requestId:++id,slot:'A',config:{...initial,bypassOhms:220},levelMatchGain:1});
    let waited=0;while(p.activeRequestId!==id && waited<50){block(p,300+waited,stimulus);waited++;}
    expect(p.activeRequestId).toBe(id);latencies.push(waited*128/48);
    expect(p.structuralTransitions).toBe(0);expect(p.parametricApplications).toBeGreaterThan(1);
    const t=p.port.messages.filter((m:any)=>m.type==='telemetry').at(-1).telemetry;
    expect(t.diag.nonFiniteEvents).toBe(0);expect(t.diag.convergenceFailures).toBe(0);
    expect(peak).toBeLessThan(2); // numerical excursion bound, not a perceptual click threshold
    rows.push({hz,stimulus,max_adjacent_delta_fs:maxDelta,peak_fs:peak,final_request_ms:latencies[0],applications:p.parametricApplications,coalesced:p.coalescedRequests});
    p.handleMessage({type:'dispose'});
  }
  fs.mkdirSync('../artifacts/m81',{recursive:true});fs.writeFileSync('../artifacts/m81/automation.json',JSON.stringify(rows,null,2));
},120000);


test('M91 research slew supersedes targets, bounds updates and preserves rollback', async()=>{
 const p=await processor();let id=1;const a=cfg();a.bypassOhms=47;
 p.handleMessage({type:'set-config',config:a,slot:'A',requestId:id,levelMatchGain:1});
 for(let n=0;n<10;n++)block(p,n);
 p.handleMessage({type:'research-integration',microseconds:20.833333333,theta:1,slew:true,hz:100});block(p,10);
 expect(p.researchPolicy.slew).toBe(true);
 const b=structuredClone(a);b.bypassOhms=470;
 p.handleMessage({type:'set-config',config:b,slot:'A',requestId:++id,levelMatchGain:1});
 for(let n=11;n<20;n++)block(p,n);
 expect(p.activeConfig.bypassOhms).toBeGreaterThan(47);expect(p.activeConfig.bypassOhms).toBeLessThan(470);
 const appliedBeforeDigital=p.activeConfig.bypassOhms;
 const rebuildsBeforeDigital=p.M._rangemaster_get_matrix_rebuild_count(p.hActive);
 p.handleMessage({type:'set-config',config:{...b,inputVolts:.75},slot:'A',requestId:++id,levelMatchGain:1});block(p,20);
 expect(p.activeConfig.inputVolts).toBe(.75);expect(p.activeConfig.bypassOhms).toBe(appliedBeforeDigital);
 expect(p.M._rangemaster_get_matrix_rebuild_count(p.hActive)).toBe(rebuildsBeforeDigital);
 const appliedBeforeRejection=p.activeConfig.bypassOhms;
 p.handleMessage({type:'set-config',config:{...b,bypassOhms:NaN},slot:'A',requestId:++id,levelMatchGain:1});
 expect(p.activeConfig.bypassOhms).toBe(appliedBeforeRejection);expect(p.pendingConfig.config.bypassOhms).toBe(470);
 const latest=structuredClone(a);latest.bypassOhms=68;
 p.handleMessage({type:'set-config',config:latest,slot:'A',requestId:++id,levelMatchGain:1});
 for(let n=20;n<120;n++)block(p,n);
 expect(p.activeConfig.bypassOhms).toBe(68);expect(p.activeRequestId).toBe(id);expect(p.pendingConfig).toBeNull();
 expect(p.parametricApplications).toBeLessThanOrEqual(30);
 expect(p.M._rangemaster_get_research_damping_samples(p.hActive)).toBeGreaterThan(0);
 p.handleMessage({type:'set-config',config:{...latest,bypassOhms:NaN},slot:'A',requestId:++id,levelMatchGain:1});block(p,121);
 expect(p.activeConfig.bypassOhms).toBe(68);
 p.handleMessage({type:'set-config',config:b,slot:'A',requestId:1,levelMatchGain:1});block(p,122);
 expect(p.activeConfig.bypassOhms).toBe(68);
 p.handleMessage({type:'research-integration',microseconds:0,theta:1,slew:false,hz:20});block(p,123);
 expect(p.researchPolicy.microseconds).toBe(0);expect(p.physicalUpdateHz).toBe(20);
});


test('M91 research policy waits for structural replay and crossfade commit',async()=>{
 const p=await processor();for(let n=0;n<80;n++)block(p,n);
 const target=cfg();target.rangeNf=22;
 p.handleMessage({type:'set-config',config:target,slot:'A',requestId:1,levelMatchGain:1});block(p,80);
 expect(p.state).toBe('WARMUP');
 p.handleMessage({type:'research-integration',microseconds:20.833333333,theta:1,slew:false,hz:60});block(p,81);
 expect(p.researchPolicy.microseconds).toBe(0);expect(p.pendingResearch).not.toBeNull();
 for(let n=82;n<500;n++)block(p,n);
 expect(p.activeConfig.rangeNf).toBe(22);expect(p.researchPolicy.microseconds).toBe(20.833333333);
 expect(p.pendingResearch).toBeNull();expect(p.state).toBe('IDLE');
});
test('budgeted replay discards one obsolete candidate and confirms the latest request', async () => {
  const p = await processor();
  for (let n = 0; n < 150; n++) block(p, n);
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += .025));
  try {
    p.handleMessage({ type: 'set-transition-policy', policy: 'budgeted' });
    p.handleMessage({ type: 'set-config', requestId: 1, slot: 'B', config: { ...cfg(), rangeNf: 10 } });
    block(p, 150);
    expect(p.state).toBe('WARMUP');
    p.handleMessage({ type: 'set-config', requestId: 2, slot: 'B', config: { ...cfg(), rangeNf: 22 } });
    for (let n = 151; n < 500; n++) block(p, n);
    expect(p.coalescedRequests).toBe(1);
    expect(p.activeRequestId).toBe(2);
    expect(p.activeConfig.rangeNf).toBe(22);
    expect(p.port.messages.some((m: any) => m.type === 'config-applied' && m.requestId === 1)).toBe(false);
  } finally { clock.mockRestore(); }
});

test('budgeted replay retains the active signal when the prospective candidate times out', async () => {
  const p = await processor(), control = await processor();
  for (let n = 0; n < 150; n++) { block(p, n); block(control, n); }
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 5));
  try {
    p.handleMessage({ type: 'set-transition-policy', policy: 'budgeted' });
    p.handleMessage({ type: 'set-config', requestId: 1, slot: 'B', config: { ...cfg(), rangeNf: 22 } });
    for (let n = 150; n < 920; n++) expect(block(p, n)).toEqual(block(control, n));
    expect(p.activeRequestId).toBe(0);
    expect(p.state).toBe('REJECTED');
    expect(p.port.messages).toContainEqual(expect.objectContaining({
      type: 'param-rejected', requestId: 1, reason: expect.stringContaining('could not catch up'),
    }));
  } finally { clock.mockRestore(); }
});
