import { NOMINAL_DEFAULT_CONFIG, PresetDefinition } from './presets';
// Hypotheses for audition, not quality rankings. Persist every physical value.
export const M81_PRESETS: PresetDefinition[] = [
 ['original-rangemaster','Original Rangemaster',{}],
 ['sweet-bias','Sweet Bias',{biasTrim:1.3276624083518982}],
 ['soft-treble','Soft Treble',{bypassOhms:100}],
 ['controlled-germanium','Controlled Germanium',{bypassOhms:220}],
 ['midrange-drive','Midrange Drive',{rangeNf:10,bypassOhms:100,inputVolts:.5}],
 ['wide-germanium','Wide Germanium',{rangeNf:22,bypassOhms:220}],
 ['clean-germanium','Clean Germanium',{bypassOhms:470,inputVolts:.1}],
 ['full-range-overdrive','Full Range Overdrive',{rangeNf:47,bypassOhms:100,inputVolts:.75}],
].map(([id,name,patch])=>({id:`m81-${id}`,name:`${name} · experimental`,description:'M8.1 audition hypothesis; no approved musical ranking.',config:{...structuredClone(NOMINAL_DEFAULT_CONFIG),emitterCapUf:47,bypassOhms:0,emitterBypassEnabled:true,oversampling:8,...(patch as object)}})) as PresetDefinition[];
