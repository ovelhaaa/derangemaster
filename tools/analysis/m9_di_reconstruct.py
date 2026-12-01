"""Experimental OFFLINE electrical load reconstruction; output is volts of excitation.
No real-time inverse or recovery of string motion is claimed. numpy + scipy required.
"""
import argparse,json
from pathlib import Path
import numpy as np
from scipy.io import wavfile
DEFAULT_CAPTURE=dict(winding_ohms=5800,inductance_h=2.2,parasitic_pf=100,volume_ohms=250000,volume=1,volume_taper='log',tone_ohms=250000,tone=1,tone_nf=47,cable_pf=470,interface_ohms=1000000,interface_pf=100,acquisition_gain=1,volts_per_fs=1,provenance='estimated')
def transfer(freq,c):
 required=set(DEFAULT_CAPTURE)
 if set(c)!=required:raise ValueError('Capture config requires exactly documented fields')
 for k in required-{'provenance','volume_taper'}:
  if not np.isfinite(c[k]):raise ValueError('Non-finite capture field '+k)
 bounds={'winding_ohms':(100,50000),'inductance_h':(.1,15),'parasitic_pf':(10,2000),'volume_ohms':(10000,2e6),'volume':(.05,1),'tone_ohms':(10000,2e6),'tone':(0,1),'tone_nf':(1,100),'cable_pf':(0,2000),'interface_ohms':(10000,1e8),'interface_pf':(0,2000),'acquisition_gain':(.01,100),'volts_per_fs':(.01,100)}
 for k,(lo,hi) in bounds.items():
  if not lo<=c[k]<=hi:raise ValueError('Unreliable/out-of-range capture '+k)
 if c['volume_taper'] not in ['linear','log']:raise ValueError('Unknown taper')
 s=2j*np.pi*np.maximum(freq,1e-12);v=c['volume'];a=v if c['volume_taper']=='linear' else (10**(2*(v-1))-.01)/.99
 ru=(1-a)*c['volume_ohms'];rd=a*c['volume_ohms']
 zw=1/(1/c['interface_ohms']+s*(c['cable_pf']+c['interface_pf'])*1e-12+1/rd)
 yh=s*c['parasitic_pf']*1e-12+1/(c['tone']*c['tone_ohms']+1/(s*c['tone_nf']*1e-9))+1/(ru+zw)
 return zw/(ru+zw)/(1+(c['winding_ohms']+s*c['inductance_h'])*yh)*c['acquisition_gain']/c['volts_per_fs']
def inverse(freq,c,regularization=.01,max_gain_db=18):
 if not np.isfinite(regularization) or not 1e-6<=regularization<=1:raise ValueError('Regularization outside [1e-6,1]')
 if not np.isfinite(max_gain_db) or not 0<=max_gain_db<=30:raise ValueError('Inverse gain limit outside [0,30] dB')
 h=transfer(freq,c);lam=regularization*(1+(freq/12000)**8)
 inv=h.conj()/(abs(h)**2+lam);inv*=np.minimum(1,10**(max_gain_db/20)/np.maximum(abs(inv),1e-30))
 inv[0]=inv[0].real
 return inv

def reconstruct(di,fs,c,regularization=.01,max_gain_db=18):
 x=np.asarray(di,dtype=float)
 if x.ndim!=1 or len(x)<32 or not np.all(np.isfinite(x)):raise ValueError('Require finite mono DI')
 if max(abs(x))>=.999:raise ValueError('Possible clipped acquisition; reconstruction rejected')
 if fs<32000 or fs>192000:raise ValueError('Unqualified acquisition sample rate')
 # Zero padding reduces circular wrap. Noncausal offline spectral estimate; edges remain uncertain.
 n=1<<(2*len(x)-1).bit_length();f=np.fft.rfftfreq(n,1/fs);inv=inverse(f,c,regularization,max_gain_db)
 y=np.fft.irfft(np.fft.rfft(x,n)*inv,n)[:len(x)]
 return y,dict(mode='experimental offline noncausal electrical estimate',capture=c,regularization=regularization,max_gain_db=max_gain_db,fft_size=n,max_applied_gain=float(max(abs(inv))),edge_warning='Do not interpret beginning/end as recovered physical excitation',units='volts of estimated induced excitation')
def main():
 p=argparse.ArgumentParser();p.add_argument('input');p.add_argument('capture_json');p.add_argument('output');p.add_argument('--regularization',type=float,default=.01);p.add_argument('--max-gain-db',type=float,default=18);a=p.parse_args()
 fs,x=wavfile.read(a.input)
 if np.issubdtype(x.dtype,np.unsignedinteger):
  midpoint=(int(np.iinfo(x.dtype).max)+1)//2
  x=(x.astype(float)-midpoint)/midpoint
 elif np.issubdtype(x.dtype,np.signedinteger):
  x=x.astype(float)/max(abs(np.iinfo(x.dtype).min),np.iinfo(x.dtype).max)
 y,manifest=reconstruct(x,fs,json.loads(Path(a.capture_json).read_text()),a.regularization,a.max_gain_db)
 wavfile.write(a.output,fs,y.astype(np.float32));Path(a.output+'.json').write_text(json.dumps(manifest,indent=2))
if __name__=='__main__':main()
