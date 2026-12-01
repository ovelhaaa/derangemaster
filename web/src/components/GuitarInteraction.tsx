import measured from '../state/m9Measured.json';
import { useState } from 'react';
import { DspSlotConfig, PickupConfig } from '../state/types';
import { DEFAULT_PICKUP, PICKUP_PROFILES } from '../state/pickups';
export function GuitarInteraction({config,onUpdate,advanced,probe}:{config:DspSlotConfig;onUpdate:(c:Partial<DspSlotConfig>)=>void;advanced:boolean;probe?:number[]}) {
 const g=config.pickup ?? DEFAULT_PICKUP;
 const [error,setError]=useState(''),[customName,setCustomName]=useState('');
 const [saved,setSaved]=useState<Array<{name:string;config:PickupConfig}>>(()=>{try{const a=JSON.parse(localStorage.getItem('m9-pickups')||'[]');return Array.isArray(a)?a.filter(p=>p&&typeof p.name==='string'&&p.config&&typeof p.config.enabled==='boolean'&&Object.keys(DEFAULT_PICKUP).every(k=>typeof p.config[k]===typeof DEFAULT_PICKUP[k as keyof PickupConfig]&&(typeof p.config[k]!=='number'||Number.isFinite(p.config[k])))):[];}catch{return [];}});
 const profiles=[...PICKUP_PROFILES,...saved];
 const profileIndex=profiles.findIndex(p=>(['windingOhms','inductanceH','parasiticF','volumeOhms','toneOhms','toneF','volumeTaper'] as const).every(k=>p.config[k]===g[k]));
 const cablePf=Number((g.cableF*1e12).toPrecision(9));
 const update=(patch:Partial<PickupConfig>)=>onUpdate({pickup:{...g,...patch}});
 const fields: Array<[keyof PickupConfig,string,number,number,number]>=[['windingOhms','Rp (ohms)',1,100,50000],['inductanceH','Lp (H)',1,.1,15],['parasiticF','Cp (pF)',1e12,10,2000],['volumeOhms','Volume resistance (kohms)',.001,10,2000],['toneOhms','Tone resistance (kohms)',.001,10,2000],['toneF','Tone capacitor (nF)',1e9,1,100],['cableF','Cable (pF)',1e12,0,2000]];
 return <section className="panel" aria-label="Guitar Interaction"><h2 className="section-title">GUITAR INTERACTION</h2>
 <label>Input Mode <select aria-label="Input Mode" value={g.enabled?'passive':'buffered'} onChange={e=>update({enabled:e.target.value==='passive'})}><option value="buffered">Legacy / Buffered</option><option value="passive" disabled={config.engine==='calibrated-oc44'}>Virtual Passive Pickup</option><option disabled>DI Reconstruction - offline experimental</option></select></label>
 <label>Pickup <select aria-label="Pickup" value={profileIndex} onChange={e=>{const p=profiles[Number(e.target.value)];if(p)onUpdate({pickup:{...p.config,enabled:g.enabled}});}}><option value="-1">Custom electrical source</option>{profiles.map((p,i)=><option key={i} value={i}>{p.name}</option>)}</select></label>
 <div style={{display:'flex',gap:24,flexWrap:'wrap'}}>{(['volume','tone'] as const).map(key=><label key={key}>GUITAR {key.toUpperCase()} {(g[key]*100).toFixed(0)}%<input aria-label={`Guitar ${key}`} type="range" min="0" max="1" step=".01" value={g[key]} onChange={e=>update({[key]:Number(e.target.value)})}/></label>)}
 <label>Cable <select aria-label="Cable" value={cablePf} onChange={e=>update({cableF:Number(e.target.value)*1e-12})}>{[0,150,300,470,680,1000,cablePf].filter((v,i,a)=>a.indexOf(v)===i).map(v=><option key={v} value={v}>{v.toFixed(0)} pF</option>)}</select></label></div>
 <p>Input Loading: {g.enabled?'Active - coupled circuit':'Legacy resistive source'}</p>
 {g.enabled&&<p>A common DI already contains pickup, cable and interface coloration. This mode treats it as approximate induced voltage and may color it twice. Profiles are engineering hypotheses, not measurements of commercial pickups.</p>}
 {advanced&&<details><summary>Advanced Pickup Editor</summary><div className="guitar-fields">{fields.map(([key,label,scale,min,max])=><label key={key}>{label}<input aria-label={label} type="number" min={min} max={max} step="any" value={Number((Number(g[key])*scale).toPrecision(9))} onChange={e=>{const x=Number(e.target.value);if(Number.isFinite(x)&&x>=min&&x<=max)update({[key]:x/scale});}}/></label>)}
 <label>Volume taper<select aria-label="Volume taper" value={g.volumeTaper} onChange={e=>update({volumeTaper:Number(e.target.value) as 0|1})}><option value="0">Linear</option><option value="1">Logarithmic</option></select></label>
 <label>Profile name<input aria-label="Profile name" value={customName} onChange={e=>setCustomName(e.target.value)} maxLength={80}/></label><button className="btn" onClick={()=>{const next=[...saved,{name:customName.trim()||`Custom hypothesis ${saved.length+1}`,config:{...g},provenance:"User engineering hypothesis; unmeasured"}];try{localStorage.setItem('m9-pickups',JSON.stringify(next));setSaved(next);setError('');}catch{setError('Storage unavailable');}}}>Save custom electrical profile</button>{error&&<p role="alert">{error}</p>}</div>
 <p>Modern wiring: tone series R-C from pickup hot to ground; cable at volume wiper. No magnetic, string, eddy-current or cable transmission-line model.</p></details>}
 {advanced&&<details><summary>Calculated interaction reference</summary><p>{measured.scope}</p>
 <svg viewBox="0 0 520 180" width="520" style={{maxWidth:'100%'}} role="img" aria-label="Measured small signal response, 50 Hz to 16 kHz, minus 40 to plus 10 dB"><path d="M30 30H500M30 150H500" stroke="#888"/>{['loaded_db','reference_db'].map((key,i)=><polyline key={key} fill="none" stroke={i?'#888':'#E88132'} strokeWidth="2" points={measured.rows.filter(r=>r.mode==='passive').map(r=>`${30+470*Math.log(r.hz/50)/Math.log(320)},${30+(10-r[key as 'loaded_db'|'reference_db'])*2.4}`).join(' ')}/>)}</svg>
 <p>Orange: coupled pedal small signal. Gray: analytical 1 Mohm reference load. Frequency axis logarithmic, 50 Hz-16 kHz; magnitude -40 to +10 dB.</p>
 <table><thead><tr><th>Hz</th><th>Pedal input |Z| (ohms)</th><th>Phase (degrees)</th></tr></thead><tbody>{measured.rows.filter(r=>r.mode==='legacy').map(r=><tr key={r.hz}><td>{r.hz}</td><td>{r.zin_ohms.toFixed(0)}</td><td>{r.zin_phase.toFixed(1)}</td></tr>)}</tbody></table>
 <p>Live nonlinear observation (one internal sample, not a small signal curve): input {probe?.[0]?.toExponential(3) ?? 'unmeasured'} V; absorbed {probe?.[1]?.toExponential(3) ?? 'unmeasured'} A; inductor {probe?.[2]?.toExponential(3) ?? 'unmeasured'} A.</p>
 </details>}
 </section>;
}
