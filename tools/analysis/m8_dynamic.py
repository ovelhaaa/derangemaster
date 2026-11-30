"""M8 two-tone, physical trajectory and candidate linear-response diagnostics."""
from pathlib import Path
import json,tempfile,subprocess
import numpy as np,soundfile as sf
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import m8_distortion as audit
ROOT=audit.ROOT;OUT=audit.OUT;EXE=ROOT/'build/m8/rangemaster-render.exe'
C=json.loads((OUT/'candidates.json').read_text())['candidates'];fs=48000
rows=[]
with tempfile.TemporaryDirectory() as td:
 td=Path(td);t=np.arange(fs)/fs
 for stimulus in ['two-tone','burst']:
  x=(np.sin(2*np.pi*500*t)+np.sin(2*np.pi*1200*t))/2 if stimulus=='two-tone' else np.sin(2*np.pi*500*t)*(t<.4)
  sf.write(td/'input.wav',x,fs,subtype='FLOAT')
  for c in C:
   dst=td/'output.wav';nodes=td/'nodes.csv';diag=td/'diag.json'
   subprocess.run([str(EXE),'--input',str(td/'input.wav'),'--output',str(dst),'--export-nodes-csv',str(nodes),'--diagnostics-json',str(diag),'--engine','gp-ac','--transistor','oc44-02','--oversampling','8','--input-volts','.35',*c['args']],check=True,capture_output=True)
   y,_=sf.read(dst);p=np.genfromtxt(nodes,delimiter=',',names=True);d=json.loads(diag.read_text());vc=p['vc_v'];veb=p['veb_v'];vcb=p['vcb_v'];data=dict(candidate=c['id'],stimulus=stimulus,peak=float(max(abs(y))),vc_min=float(min(vc)),vc_max=float(max(vc)),vc_tail_shift=float(vc[-2400:].mean()-d['dc_operating_point']['vc_v']),forward_junction_saturation_fraction=float(np.mean(vcb>0)),reverse_eb_fraction=float(np.mean(veb<=0)),max_solver_residual=float(max(p['residual'])),convergence_failures=d['solver_diagnostics']['convergence_failures'])
   if stimulus=='two-tone':
    # Steady 0.5s FFT: bins exactly coherent for every listed intermodulation line.
    z=y[24000:];s=2*abs(np.fft.rfft(z))/len(z)
    freqs=[500,1200,700,1700,200,1900,2200,2900]
    data['spectral_line_peak']={str(f):float(s[int(f*.5)]) for f in freqs}
   else:
    data['attack_to_sustain_rms_ratio']=float(np.sqrt(np.mean(y[:4800]**2))/max(1e-20,np.sqrt(np.mean(y[14400:19200]**2))))
    data['tail_rms_500_to_600ms']=float(np.sqrt(np.mean(y[24000:28800]**2)))
   rows.append(data)
   if stimulus=='burst' and c['id'] in ['A','D']:
    plt.plot(vcb[:19200:8],p['ic_a'][:19200:8]*1000,label=c['id'],alpha=.7)
(OUT/'dynamic-character.json').write_text(json.dumps(dict(junction_classification='Junction polarity only, not a charge-storage-aware region model. Probes sample the last internal sub-sample per base sample.',rows=rows),indent=2));plt.xlabel('Vcb (V)');plt.ylabel('Ic (mA)');plt.legend();plt.tight_layout();plt.savefig(OUT/'dynamic-trajectory.png');print('M8 dynamic diagnostics complete')
