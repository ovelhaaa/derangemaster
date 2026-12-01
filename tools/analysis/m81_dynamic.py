"""Sparse dynamic interactions and reproducible mapping comparison, not rankings."""
import json
from pathlib import Path
import numpy as np
import m81_voicing as v
import m8_distortion as audit
OUT=v.OUT
def main():
 sweep=json.loads((OUT/'character-sweep.json').read_text());nom=[r for r in sweep if r['profile']=='oc44-02' and r['hz']==500 and r['input_v']==.35]
 p=np.linspace(0,1,101);anchors=np.array([0,.15,.3,.5,.75,1]);ohms=np.array([0,47,100,220,470,1000]);curves={'linear':1000*p,'exponential':1000*np.expm1(3*p)/np.expm1(3),'modified-log':1000*np.log1p(9*p)/np.log(10),'piecewise':np.interp(p,anchors,ohms)}
 result=[]
 for name,r in curves.items():
  gain=np.interp(r,[x['ohms'] for x in nom],[x['gain_db'] for x in nom]);thd=np.interp(r,[x['ohms'] for x in nom],[x['thd'] for x in nom]);result.append(dict(curve=name,resistance=r.tolist(),gain_db=gain.tolist(),thd=thd.tolist(),max_gain_step_db=float(max(abs(np.diff(gain)))),note='Interpolated from measured sweep for curve comparison; not a new DSP simulation or perceptual distance.'))
 (OUT/'mapping-comparison.json').write_text(json.dumps(result,indent=2))
 fs=48000;t=np.arange(fs)/fs;low=.02*np.sin(2*np.pi*500*t);burst=low.copy();burst[:19200]=np.sin(2*np.pi*110*t[:19200])*(1-np.exp(-t[:19200]*2000));rows=[]
 # Structured, not Cartesian: nominal, degeneration, wider C1, wide + bias.
 for nf,r,bias in [(4.7,0,1),(4.7,100,1),(4.7,220,1),(4.7,1000,1),(22,220,1),(47,100,1.3276624083518982)]:
  args=['--range-nf',nf,'--bypass-ohms',r,'--bias-trim',bias];y,d=v.render_input(burst,.75,args);reference,_=v.render_input(low,.75,args)
  delta=np.abs(y-reference);threshold=max(.001,float(max(abs(reference)))*.01);settled=None
  for i in range(19200,len(y)-960):
   if max(delta[i:i+960])<=threshold:settled=(i-19200)/48;break
  _,_,_,nodes=audit.render(.75,500,extra=list(map(str,args)),probe=True)
  active=(nodes['veb_v']>0)&(nodes['vcb_v']<=0);sat=(nodes['veb_v']>0)&(nodes['vcb_v']>0)
  rows.append(dict(range_nf=nf,ohms=r,bias_trim=bias,peak_fs=float(max(abs(y))),recovery_ms=settled,recovery_threshold_fs=threshold,recovery_measurement='After 400ms 110Hz burst into low 500Hz sine, first 20ms window matching low-level reference. null means not recovered within record.',collector_min_v=float(min(nodes['vc_v'])),collector_max_v=float(max(nodes['vc_v'])),forward_active_fraction=float(np.mean(active)),both_junctions_forward_fraction=float(np.mean(sat)),nonforward_emitter_fraction=float(np.mean(nodes['veb_v']<=0)),region_note='Separate steady 500 Hz render: junction-voltage sign proxies over the entire 750ms record; not the burst and not an exact cutoff-current classification.',diagnostics=d['solver_diagnostics']))
 (OUT/'dynamic-interactions.json').write_text(json.dumps(rows,indent=2));print('dynamic complete')
if __name__=='__main__':main()
