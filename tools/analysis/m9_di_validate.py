import json
from pathlib import Path
import numpy as np
from m9_di_reconstruct import DEFAULT_CAPTURE,transfer,reconstruct
out=Path(__file__).resolve().parents[2]/'artifacts/m9';fs=48000;n=48000;t=np.arange(n)/fs;rng=np.random.default_rng(9)
rows=[]
for kind,x in [('sine',.1*np.sin(2*np.pi*500*t)),('noise',rng.normal(0,.02,n)),('multitone',.03*sum(np.sin(2*np.pi*f*t)for f in [110,500,1300,5000])),('impulse',np.eye(1,n,n//2)[0]*.1),('note',.2*np.exp(-t*8)*np.sin(2*np.pi*220*t)),('chord',.06*np.exp(-t*4)*sum(np.sin(2*np.pi*f*t)for f in [110,138.59,164.81]))]:
 h=transfer(np.fft.rfftfreq(n,1/fs),DEFAULT_CAPTURE);di=np.fft.irfft(np.fft.rfft(x)*h,n)
 for noise in [0,.0001,.001]:
  observed=di+rng.normal(0,noise,n)
  for mismatch in [1,1.2]:
   c={**DEFAULT_CAPTURE,'inductance_h':2.2*mismatch};y,m=reconstruct(observed,fs,c)
   sl=slice(2000,-2000);rows.append(dict(kind=kind,noise_rms=noise,L_error_factor=mismatch,relative_rms_error=float(np.sqrt(np.mean((y[sl]-x[sl])**2))/max(1e-20,np.sqrt(np.mean(x[sl]**2)))),peak_inverse_gain=m['max_applied_gain']))
for x,c in [(np.ones(n),DEFAULT_CAPTURE),(np.full(n,np.nan),DEFAULT_CAPTURE),(np.zeros(n),{**DEFAULT_CAPTURE,'volume':.001})]:
 try:reconstruct(x,fs,c);raise AssertionError('rejection missing')
 except ValueError:pass
(out/'reference-capture.json').write_text(json.dumps(DEFAULT_CAPTURE,indent=2));(out/'di-validation.json').write_text(json.dumps(rows,indent=2));print('DI cases',len(rows))
