"""M8 physical candidate exploration. Writes measurements and reproducible candidates.
Selections are engineering hypotheses, never user-approved musical winners.
"""
import m8_distortion as audit
from pathlib import Path
import json, numpy as np, soundfile as sf, subprocess, tempfile
from scipy.signal import firwin, freqz, fftconvolve
import matplotlib.pyplot as plt
ROOT=audit.ROOT; OUT=audit.OUT; audit.EXE=ROOT/'build/m8/rangemaster-render.exe'

def measure(extra=(),amp=.35,f=500):
 y,fs,d,_=audit.render(amp,f,extra=extra)
 return dict(**{k:v for k,v in audit.metrics(y,fs,f).items() if k != 'dc'},dc=d['dc_operating_point'],diagnostics=d['solver_diagnostics'],elapsed_ms=d['elapsed_ms'],latency=d['latency_samples'])

def bias_target(target):
 lo,hi=.25,4.
 samples=[]
 for b in [lo,hi]:
  d=measure(['--bias-trim',str(b)],amp=.005);samples.append(d['dc']['vc_v'])
 if not min(samples)<=target<=max(samples): return dict(target=target,reachable=False,endpoints=samples)
 for _ in range(22):
  mid=(lo+hi)/2;d=measure(['--bias-trim',str(mid)],amp=.005);vc=d['dc']['vc_v']
  if (vc<target)==(samples[0]<samples[1]):lo=mid
  else:hi=mid
 return dict(target=target,reachable=True,biasTrim=mid,R2_ohms=68000*mid,**measure(['--bias-trim',str(mid)]))

def main():
 baseline=measure(); bias=[bias_target(t) for t in [-3,-4,-4.5,-5,-5.5,-6,-6.5,-7,-8]]
 (OUT/'bias-sweep.json').write_text(json.dumps(bias,indent=2));print('bias complete',flush=True)
 emitter=[]
 for cap in [.1,.47,1,2.2,4.7,10,22,47,100]: emitter.append(dict(capUf=cap,bypassOhms=0,**measure(['--c2-uf',str(cap)])))
 for r in [47,100,220,470,1000,2200]: emitter.append(dict(capUf=47,bypassOhms=r,**measure(['--bypass-ohms',str(r)])))
 emitter.append(dict(capUf=47,bypassOhms=0,open=True,**measure(['--emitter-open'])))
 (OUT/'emitter-sweep.json').write_text(json.dumps(emitter,indent=2)); print('emitter complete',flush=True)
 # Balanced candidates: closest to half the baseline THD, retaining fundamental.
 sweet=min([b for b in bias if b.get('reachable')],key=lambda b:abs(b['thd']-baseline['thd']*.75))
 soft=min([e for e in emitter if e['bypassOhms']>0],key=lambda e:abs(e['thd']-baseline['thd']*.5))
 candidates=[dict(id='A',name='Original',config={},args=[]),dict(id='B',name='Bias hypothesis',config=dict(biasTrim=sweet['biasTrim']),args=['--bias-trim',str(sweet['biasTrim'])]),dict(id='C',name='Partial bypass',config=dict(bypassOhms=soft['bypassOhms']),args=['--bypass-ohms',str(soft['bypassOhms'])]),dict(id='D',name='Controlled drive hypothesis',config=dict(biasTrim=sweet['biasTrim'],bypassOhms=soft['bypassOhms']),args=['--bias-trim',str(sweet['biasTrim']),'--bypass-ohms',str(soft['bypassOhms'])]),dict(id='E',name='Wide partial bypass',config=dict(rangeNf=22,bypassOhms=soft['bypassOhms']),args=['--range-nf','22','--bypass-ohms',str(soft['bypassOhms'])])]
 for c in candidates: c['measurement_500Hz_350mV']=measure(c['args'])
 (OUT/'candidates.json').write_text(json.dumps(dict(selection='Target THD ratios at 500Hz/350mV, exploratory only; subjective ranking pending',candidates=candidates),indent=2))
 # Deterministic original synthetic guitar-like notes/attack/chord/riff; no third-party recording.
 fs=48000; t=np.arange(fs*4)/fs; x=np.zeros(len(t))
 for at,notes,strength in [(0,[110],.2),(.5,[220],1),(1,[164.81],.6),(1.8,[110,164.81,220,277.18],.5),(2.6,[82.4],.8),(2.9,[110],.7),(3.2,[146.83],.8),(3.5,[164.81],.7)]:
  u=t-at;mask=u>=0;u=np.maximum(u,0)
  for f in notes:
   tone=sum(np.sin(2*np.pi*f*k*u+.13*k)/k**1.5 for k in range(1,18))
   x+=mask*strength/len(notes)*tone*(1-np.exp(-u*1800))*np.exp(-u*4)
 x/=max(abs(x));sf.write(OUT/'synthetic-di.wav',x,fs,subtype='FLOAT')
 # Exact same synthetic cabinet FIR as browser, DC and 4.2k band limits.
 n=1025;v=np.arange(n)-(n-1)/2
 cabinet=(2*4200/fs*np.sinc(2*4200*v/fs)-2*110/fs*np.sinc(2*110*v/fs))*np.hanning(n)
 pack=[]
 for amp in [.1,.35,.75]:
  rendered=[]
  for c in candidates:
   dst=OUT/f"{c['id']}-{amp:g}-raw-direct.wav";diag=OUT/f"{c['id']}-{amp:g}-diagnostics.json"
   subprocess.run([str(audit.EXE),'--input',str(OUT/'synthetic-di.wav'),'--output',str(dst),'--diagnostics-json',str(diag),'--engine','gp-ac','--transistor','oc44-02','--oversampling','8','--input-volts',str(amp),*c['args']],check=True,capture_output=True)
   y,_=sf.read(dst);rendered.append((c,y))
  target=np.sqrt(np.mean(rendered[0][1]**2))
  for c,y in rendered:
   gain=target/max(1e-20,np.sqrt(np.mean(y*y)))
   for tag,g in [('raw',1),('rms',gain)]:
    for context,z in [('direct',y),('cabinet',fftconvolve(y,cabinet))]:
     name=f"{c['id']}-{amp:g}-{tag}-{context}.wav";sf.write(OUT/name,z*g,fs,subtype='FLOAT');pack.append(dict(file=name,candidate=c['id'],input_peak_v=amp,match_gain=g,context=context,peak=float(max(abs(z*g)))))
 (OUT/'listening-manifest.json').write_text(json.dumps(dict(source='original deterministic additive plucks/chords; synthetic, not real guitar',cabinet='Synthetic FIR v1, 1025 taps',amp_context='Generated separately with browser m8-render; see amp-listening-manifest.json',files=pack),indent=2))
 y,_,_,_=audit.render(.35,500)
 ref=np.load(OUT/'nominal-reference.npy');diff=float(max(abs(y-ref)));import hashlib
 known=json.loads((OUT/'nominal-baseline-hash.json').read_text())['sha256'];actual=hashlib.sha256(y.astype('<f4').tobytes()).hexdigest()
 (OUT/'nominal-regression.json').write_text(json.dumps(dict(max_abs_difference=diff,bitwise_equal=bool(np.array_equal(y,ref)),canonical_baseline_sha256=known,current_sha256=actual,canonical_baseline_match=known==actual)))
 fig,ax=plt.subplots(1,2,figsize=(10,4));b=[v for v in bias if v.get('reachable')];ax[0].plot([v['dc']['vc_v'] for v in b],[100*v['thd'] for v in b],'o-');ax[0].set(xlabel='Collector DC (V)',ylabel='THD (%) at 500Hz/350mV');e=[v for v in emitter if v['bypassOhms']>0];ax[1].semilogx([v['bypassOhms'] for v in e],[100*v['thd'] for v in e],'o-');ax[1].set(xlabel='Rbypass (ohm)',ylabel='THD (%)');fig.tight_layout();fig.savefig(OUT/'physical-exploration.png');print('candidates and renders complete',flush=True)
if __name__=='__main__':
 import argparse
 parser=argparse.ArgumentParser();parser.add_argument('--target-vc',type=float);args=parser.parse_args()
 if args.target_vc is not None: print(json.dumps(bias_target(args.target_vc),indent=2))
 else:main()
