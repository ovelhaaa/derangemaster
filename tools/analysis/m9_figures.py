"""Reproduce static scientific figures from retained numerical records."""
from pathlib import Path
import json,gzip,io
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from scipy.signal import resample_poly
from scipy.io import wavfile
root=Path(__file__).resolve().parents[2];out=root/'artifacts/m9'
rows=json.loads((out/'small-signal.json').read_text());p=[r for r in rows if r['mode']=='passive'];b=[r for r in rows if r['mode']=='legacy']
fig,ax=plt.subplots(2,1,figsize=(8,6),layout='constrained');ax[0].semilogx([r['hz']for r in p],[r['loaded_db']for r in p],label='Coupled GP-AC, 100 uV',color='#d96b20');ax[0].semilogx([r['hz']for r in p],[r['reference_db']for r in p],label='Analytic 1 Mohm reference',color='#555');ax[0].set(ylabel='Pickup terminal / excitation (dB)',title='Fixed nominal SC source, pots 100%, cable 470 pF');ax[0].legend();ax[0].grid(True)
ax[1].loglog([r['hz']for r in b],[r['zin_ohms']for r in b]);ax[1].set(xlabel='Frequency (Hz)',ylabel='Pedal input magnitude (ohm)');ax[1].grid(True);fig.savefig(out/'small-signal.png',dpi=160);plt.close(fig)
f=out/'transition-comparison.csv';data=np.loadtxt(f,delimiter=',')if f.exists()else np.loadtxt(gzip.open(str(f)+'.gz','rt'),delimiter=',')
fig,ax=plt.subplots(figsize=(8,3.5),layout='constrained');mask=(data[:,0]>.0098)&(data[:,0]<.0105);ax.plot(data[mask,0]*1000,data[mask,1],label='Native trapezoidal');ax.plot(data[mask,0]*1000,data[mask,4],label='ngspice adaptive',alpha=.8);ax.set(xlabel='Time (ms)',ylabel='Output (V)',title='Abrupt 47 to 470 ohm Character: short ringing remains');ax.legend();ax.grid(True);fig.savefig(out/'character-transition.png',dpi=160);plt.close(fig)
manifest=[]
for vol in [1,.6]:
 with gzip.open(out/f'nonlinear-{vol}.csv.gz','rt')as file:d=np.loadtxt(file,delimiter=',')
 y=resample_poly(d[:,2],1,8)/9;name=f'passive-volume-{vol}-multitone.wav';wavfile.write(out/name,48000,y.astype(np.float32));manifest.append(dict(file=name,source_trace=f'nonlinear-{vol}.csv.gz',sample_rate=48000,output_ref_volts=9,volume=vol,mode='passive',excitation='0.35 V times [sin500Hz + .25 sin713Hz]',duration_s=.2,level_match=False,monitoring=False,note='Short electrical fixture, not musical approval or a complete guitar listening pack'))
(out/'audio-manifest.json').write_text(json.dumps(manifest,indent=2))
