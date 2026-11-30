"""Reproducible M8 baseline: physical amplitude/frequency audit, no monitoring.
Harmonic least-squares projection after settling; H30 limited by Nyquist.
No claim that off-harmonic residual is solely aliasing.
"""
from pathlib import Path
import json, subprocess, tempfile, argparse, time
import numpy as np
import soundfile as sf
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'artifacts/m8'; OUT.mkdir(parents=True,exist_ok=True)
EXE=ROOT/'build/rangemaster-render.exe'
AMPS=[.005,.01,.02,.05,.1,.2,.35,.5,.75,1,1.5]
FREQS=[82.4,110,220,440,500,1200,2000,3500,5000]

def render(amp,freq,profile='oc44-02',os=8,extra=(),duration=.75,probe=False):
    with tempfile.TemporaryDirectory() as td:
        td=Path(td); cmd=[str(EXE),'--gen','sine','--engine','gp-ac','--transistor',profile,'--oversampling',str(os),'--input-volts',str(amp),'--amp','1','--freq',str(freq),'--sample-rate','48000','--duration',str(duration),'--output',str(td/'out.wav'),'--diagnostics-json',str(td/'diag.json'),*map(str,extra)]
        if probe: cmd+=['--export-nodes-csv',str(td/'nodes.csv')]
        subprocess.run(cmd,check=True,capture_output=True)
        y,fs=sf.read(td/'out.wav'); d=json.loads((td/'diag.json').read_text())
        nodes=np.genfromtxt(td/'nodes.csv',delimiter=',',names=True) if probe else None
        return y,fs,d,nodes

def metrics(y,fs,f):
    # Fit constant and sine/cosine bases, including non-integer-period frequencies.
    y=y[int(.5*fs):]; t=np.arange(len(y))/fs
    count=min(30,int((fs/2-1)//f))
    basis=np.column_stack([np.ones(len(y))]+[v for h in range(1,count+1) for v in (np.sin(2*np.pi*f*h*t),np.cos(2*np.pi*f*h*t))])
    coef=np.linalg.lstsq(basis,y,rcond=None)[0]; hs=np.hypot(coef[1::2],coef[2::2]); residual=y-basis@coef
    return dict(fundamental=hs[0], thd=float(np.linalg.norm(hs[1:])/max(hs[0],1e-20)),harmonic_count=count,harmonics=hs.tolist(), high_order_energy_ratio=float(np.sum(hs[9:]**2)/max(np.sum(hs**2),1e-30)),nonharmonic_residual_rms=float(np.sqrt(np.mean(residual**2))),positive_peak=float(max(y)),negative_peak=float(min(y)),dc=float(coef[0]),rms=float(np.sqrt(np.mean(y*y))))

def main():
    p=argparse.ArgumentParser();p.add_argument('--quick',action='store_true');a=p.parse_args()
    rows=[]
    for profile in ['oc44-02','oc44-01','ac128-02']:
      for f in (FREQS if not a.quick else [110,500,3500]):
       for amp in AMPS:
        y,fs,d,_=render(amp,f,profile)
        rows.append(dict(profile=profile,freq_hz=f,input_peak_v=amp,oversampling=8,**metrics(y,fs,f),diagnostics=d))
      (OUT/'distortion-sweep.json').write_text(json.dumps(dict(baseline_commit='d5c5a77',analysis='least-squares H1-H30, 0.5s settle, 0.25s measurement, normalized output; residual is not pure aliasing',rows=rows),indent=2))
      print(profile,len(rows),flush=True)
    fig,ax=plt.subplots(1,2,figsize=(11,4))
    for f in sorted(set(r['freq_hz'] for r in rows)):
      data=[r for r in rows if r['profile']=='oc44-02' and r['freq_hz']==f]
      ax[0].semilogx(AMPS,[20*np.log10(r['fundamental']*9/r['input_peak_v']) for r in data],label=f'{f:g} Hz')
      ax[1].loglog(AMPS,[r['thd']*100 for r in data])
    ax[0].set(ylabel='Physical fundamental gain (dB)',xlabel='Input peak (V)');ax[1].set(ylabel='THD (%)',xlabel='Input peak (V)');ax[0].legend(fontsize=7);fig.tight_layout();fig.savefig(OUT/'distortion-sweep.png')
    # Preserve a bitwise float baseline for regression after topology additions.
    y,fs,d,nodes=render(.35,500,probe=True)
    np.save(OUT/'nominal-reference.npy',y)
    np.savetxt(OUT/'nominal-trajectory.csv',np.column_stack([nodes[k] for k in nodes.dtype.names]),delimiter=',',header=','.join(nodes.dtype.names),comments='')
    print('complete',flush=True)
if __name__=='__main__': main()
