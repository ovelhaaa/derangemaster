"""Summarize measured arrays; output-error energy is V^2*s, not joules."""
import gzip,json
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts/m91'
summaries=[]
for source in [0,1]:
 for trajectory in ['instant','slew']:
  tag=f'p{source}-a0.1-{trajectory}'
  fig,axes=plt.subplots(4,1,figsize=(11,10),sharex=True)
  count=0
  for length,theta in [(0,1),(1,1),(8,1),(8,.55)]:
   path=OUT/f'{tag}-n{length}-theta{theta}.csv.gz'
   if not path.exists():continue
   with gzip.open(path,'rt')as f:q=np.genfromtxt(f,delimiter=',',names=True)
   np.testing.assert_allclose(q['residual'],q['out']-q['ref_out'],atol=1e-14,rtol=1e-12)
   label=f'trap' if not length else f'{length} event samples, theta={theta}'
   event=(q['t']>=.01-1/384000)&(q['t']<.0103)
   final=.01 if trajectory=='instant' else .024
   later=q['t']>=final
   exceed=np.flatnonzero(later&(abs(q['residual'])>.01))
   recovery=None if len(exceed) and exceed[-1]==len(q)-1 else (0 if not len(exceed) else float(q['t'][exceed[-1]]-final+1/384000))
   e=q['residual'][event];r=q['ref_out'][event]
   spectrum=np.fft.rfft(e*np.hanning(len(e)))
   refspec=np.fft.rfft(r*np.hanning(len(r)))
   summaries.append(dict(case=tag,length=length,theta=theta,peak_event_error_v=float(max(abs(e))),rms_event_error_v=float(np.sqrt(np.mean(e*e))),event_output_residual_v2s=float(np.sum(e*e)/384000),relative_spectral_l2=float(np.linalg.norm(spectrum)/max(1e-30,np.linalg.norm(refspec))),recovery_after_final_event_10mv_s=recovery,dc_settled_error_v=float(np.mean(q['residual'][q['t']>.03])),late_residual_v2s=float(np.sum(q['residual'][q['t']>.03]**2)/384000)))
   zoom=(q['t']>=.0099)&(q['t']<=.0106)
   x=q['t'][zoom]*1000
   for ax,k in zip(axes,['out','residual','vc2','ic2']):ax.plot(x,q[k][zoom],label=label,lw=1)
   if count==0:axes[0].plot(x,q['ref_out'][zoom],label='independent SPICE trap dt/32',color='black',ls='--',lw=1)
   count+=1
  if count:
   for ax,unit in zip(axes,['output V','native-reference V','C2 V','C2 A']):ax.set_ylabel(unit);ax.grid(alpha=.25)
   axes[0].legend(fontsize=8);axes[-1].set_xlabel('time (ms)');fig.suptitle(tag+' | same resistance trajectory, same excitation')
   fig.tight_layout();fig.savefig(OUT/f'{tag}-transition.png',dpi=160);fig.savefig(OUT/f'{tag}-transition.svg')
  plt.close(fig)
(OUT/'measured-summary.json').write_text(json.dumps(summaries,indent=2))
print(json.dumps(summaries,indent=2))
