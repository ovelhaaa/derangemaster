import { DspSlotConfig, PickupConfig } from './types';
export const DEFAULT_PICKUP: PickupConfig = {enabled:false,windingOhms:5800,inductanceH:2.2,parasiticF:100e-12,volumeOhms:250e3,volume:1,volumeTaper:1,toneOhms:250e3,tone:1,toneF:47e-9,cableF:470e-12};
export const PICKUP_PROFILES = [
  ['Vintage Single Coil',5800,2.2,100,250000,47],
  ['Higher Output Single Coil',7500,3,120,250000,47],
  ['P90-style',8000,5,150,500000,22],
  ['Vintage Humbucker',8000,4.5,120,500000,22],
  ['High Output Humbucker',14000,7,180,500000,22],
].map(([name,r,l,c,p,t])=>({name:String(name),provenance:'Engineering hypothesis; not a measured commercial pickup',
  config:{...DEFAULT_PICKUP,enabled:true,windingOhms:Number(r),inductanceH:Number(l),parasiticF:Number(c)*1e-12,volumeOhms:Number(p),toneOhms:Number(p),toneF:Number(t)*1e-9}}));
export function pickupListening(base: DspSlotConfig) {
 const passive={...base,pickup:{...PICKUP_PROFILES[0].config}};
 return [{name:'Buffered Classic',config:{...base,pickup:{...DEFAULT_PICKUP}}},
 {name:'Passive Classic',config:passive},
 {name:'Passive Sweet Treble',config:{...passive,bypassOhms:100}},
 {name:'Dynamic Single Coil · volume 60%',config:{...passive,pickup:{...passive.pickup,volume:.6}}},
 {name:'Humbucker Controlled Drive',config:{...passive,bypassOhms:220,pickup:{...PICKUP_PROFILES[3].config}}},
 {name:'Wide Germanium',config:{...passive,rangeNf:22,pickup:{...PICKUP_PROFILES[3].config}}}];
}
