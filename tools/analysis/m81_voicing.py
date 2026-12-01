"""Reproduce physical Character exploration using the native GP-AC renderer.
No measurement is a musical preference. Requires numpy/scipy/soundfile/matplotlib.
"""
from pathlib import Path
import json, subprocess, tempfile, hashlib
import numpy as np
import soundfile as sf
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import m8_distortion as audit
ROOT=audit.ROOT
OUT=ROOT/'artifacts/m81'; OUT.mkdir(exist_ok=True,parents=True)
audit.EXE=ROOT/'build/m8/rangemaster-render.exe'
RESISTANCES=[0,10,22,33,47,68,100,150,220,330,470,680,1000,1500,2200]
def render_input(x,amp,args):
 with tempfile.TemporaryDirectory() as td:
  td=Path(td); sf.write(td/'in.wav',x,48000,subtype='FLOAT')
  subprocess.run([str(audit.EXE),'--input',str(td/'in.wav'),'--output',str(td/'out.wav'),'--diagnostics-json',str(td/'d.json'),'--engine','gp-ac','--transistor','oc44-02','--oversampling','8','--input-volts',str(amp),*map(str,args)],check=True,capture_output=True)
  return sf.read(td/'out.wav')[0],json.loads((td/'d.json').read_text())
def main():
 rows=[]
 for profile in ['oc44-02','oc44-01','ac128-02']:
  for r in RESISTANCES:
   for f in [110,500,3500]:
    for amp in [.01,.35,.75]:
     y,fs,d,_=audit.render(amp,f,profile,extra=['--bypass-ohms',str(r)])
     rows.append(dict(profile=profile,ohms=r,hz=f,input_v=amp,gain_db=float(20*np.log10(max(1e-20,audit.metrics(y,fs,f)['fundamental']*9/amp))),**audit.metrics(y,fs,f),diagnostics=d['solver_diagnostics']))
  (OUT/'character-sweep.json').write_text(json.dumps(rows,indent=2));print(profile,len(rows),flush=True)
 # A sparse structured map, including two C1 values and two bias settings.
 t=np.arange(48000)/48000; two=.5*(np.sin(2*np.pi*700*t)+np.sin(2*np.pi*900*t))
 maps=[]
 for nf,bias in [(4.7,1),(22,1),(4.7,1.3276624083518982)]:
  for r in [0,47,100,220,470,1000]:
   for amp in [.05,.1,.2,.35,.5,.75]:
    args=['--bypass-ohms',r,'--range-nf',nf,'--bias-trim',bias]
    y,fs,d,_=audit.render(amp,500,extra=list(map(str,args)))
    z,_=render_input(two,amp,args);z=z[24000:48000];n=np.arange(len(z));
    def amplitude(hz):return 2*abs(np.sum(z*np.exp(-2j*np.pi*hz*n/48000)))/len(z)
    fund=np.hypot(amplitude(700),amplitude(900));products=[amplitude(f) for f in [200,500,1100,1400,1600,1800]]
    harmonics=[products[3],products[5]];products=[products[i] for i in [0,1,2,4]]
    im=float(np.linalg.norm(products)/max(1e-20,fund))
    maps.append(dict(range_nf=nf,bias_trim=bias,ohms=r,input_v=amp,**audit.metrics(y,fs,500),im_relative=im,im_dbc=float(20*np.log10(max(1e-20,im))),im_products=products,im_selected_hz=[200,500,1100,1600],harmonic_products_hz=[1400,1800],harmonic_products=harmonics,im_fundamentals_rss=float(fund),im_level_matched_products=(np.array(products)/max(1e-20,fund)).tolist()))
 (OUT/'voicing-map.json').write_text(json.dumps(dict(note='Computed grid only. IM products normalized to RSS of both fundamentals; matched to unit RSS. Compression relative to 50mV row at same circuit.',rows=maps),indent=2))
 for row in maps:
  small=next(v for v in maps if v['range_nf']==row['range_nf'] and v['bias_trim']==row['bias_trim'] and v['ohms']==row['ohms'] and v['input_v']==.05)
  row['compression_db']=float(20*np.log10(max(1e-20,row['fundamental']/row['input_v'])/max(1e-20,small['fundamental']/.05)))
 (OUT/'voicing-map.json').write_text(json.dumps(dict(note='Computed sparse grid; no perceptual ranking. IM dBc uses RSS of both fundamentals. Compression relative to 50mV.',rows=maps),indent=2))
 fig,axes=plt.subplots(1,3,figsize=(13,4))
 nominal=[r for r in rows if r['profile']=='oc44-02' and r['hz']==500 and r['input_v']==.35]
 for ax,key,label in zip(axes,['gain_db','thd','high_order_energy_ratio'],['Fundamental gain dB','THD ratio','H10+ relative energy']):
  ax.plot([v['ohms'] for v in nominal],[v[key] for v in nominal],'o-');ax.set(xlabel='Rbypass Ω',ylabel=label);ax.set_xscale('symlog',linthresh=10)
 fig.tight_layout();fig.savefig(OUT/'character-sweep.png');plt.close(fig)
 fig,axes=plt.subplots(2,3,figsize=(12,7));nom=[r for r in maps if r['range_nf']==4.7 and r['bias_trim']==1]
 for ax,key in zip(axes.flat,['fundamental','thd','high_order_energy_ratio','im_dbc','compression_db','positive_peak']):
  z=np.array([[next(v[key] for v in nom if v['ohms']==r and v['input_v']==a) for r in [0,47,100,220,470,1000]] for a in [.05,.1,.2,.35,.5,.75]])
  im=ax.imshow(z,origin='lower',aspect='auto');ax.set(title=key,xlabel='Character anchors',ylabel='Drive V/FS');ax.set_xticks(range(6),['0','15','30','50','75','100']);ax.set_yticks(range(6),['.05','.1','.2','.35','.5','.75']);fig.colorbar(im,ax=ax)
 fig.tight_layout();fig.savefig(OUT/'voicing-map.png');plt.close(fig)
 y,_,_,_=audit.render(.35,500)
 actual=hashlib.sha256(y.astype('<f4').tobytes()).hexdigest();expected=json.loads((ROOT/'artifacts/m8/nominal-baseline-hash.json').read_text())['sha256']
 (OUT/'nominal-regression.json').write_text(json.dumps(dict(expected=expected,actual=actual,bitwise_equal=actual==expected),indent=2));assert actual==expected
 print('map complete',flush=True)
if __name__=='__main__': main()
