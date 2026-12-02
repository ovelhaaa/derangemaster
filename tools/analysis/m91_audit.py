"""Diagnostic ablation before oversampling/input gain: no perceptual click ranking."""
import io,json,subprocess,argparse
from pathlib import Path
import numpy as np
from m91_validate import default_probe
ROOT=Path(__file__).resolve().parents[2]
ap=argparse.ArgumentParser();ap.add_argument('--probe',default=default_probe());args=ap.parse_args()
rows=[]
for passive in [0,1]:
 for caps in [0,1]:
  for amp,stimulus in [(0,'silence'),(.01,'sine'),(.1,'sine'),(.35,'sine'),(1,'sine'),(.1,'impulse'),(.1,'burst'),(.1,'multitone')]:
   for length in [0,1,8]:
    q=np.genfromtxt(io.StringIO(subprocess.check_output([args.probe,'m91',str(length),'1','384000',str(passive),str(amp),'instant',stimulus,str(caps)],text=True)),delimiter=',',names=True)
    mask=(q['t']>=.01)&(q['t']<.0103);y=q['out'][mask]
    # Alternating second difference highlights a two-sample mode but also responds
    # to legitimate broadband physical transients. Independent SPICE decides error.
    rows.append(dict(passive=passive,junction_caps=caps,amplitude_v=amp,stimulus=stimulus,event_length=length,max_adjacent_step_v=float(max(abs(np.diff(y)))),alternating_projection_v=float(abs(np.mean(y*(-1.)**np.arange(len(y))))),solver_failures=int(np.sum(q['converged']==0)),max_solver_residual_v=float(max(q['residual']))))
(ROOT/'artifacts/m91/transition-audit.json').write_text(json.dumps(dict(scope='No oversampler, decimator, or input-scaling change: physical circuit only. Ablation changes circuit physics and cannot establish a preferred tone. Alternating projection and adjacent steps are diagnostics, not isolated click metrics.',results=rows),indent=2))
print(len(rows),'physical-domain audit cases')
