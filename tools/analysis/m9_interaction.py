"""Native measured nonlinear source interactions; figures are computed, not decorative."""
import sys,json,gzip,subprocess,io
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly
root=Path(__file__).resolve().parents[2];sys.path.insert(0,str(root/'tools/analysis'))
from m9_validate import native,reference
out=root/'artifacts/m9';exe=root/'build/m8/m9-probe.exe'
def amplitude(x,t,f):
 w=np.hanning(len(x));return 2*np.sum((x-np.mean(x))*w*np.exp(-2j*np.pi*f*t))/sum(w)
def metrics(n):
 n=n[len(n)//2:];t=n['t'];a=amplitude(n['out'],t,500);v=amplitude(n['terminal'],t,500);i=amplitude(n['input_current'],t,500)
 return dict(out_fundamental_v=float(abs(a)),input_terminal_fundamental_v=float(abs(v)),input_current_fundamental_a=float(abs(i)),zin_re=float((v/i).real) if abs(i)>1e-14 else None,zin_im=float((v/i).imag) if abs(i)>1e-14 else None,h2_ratio=float(abs(amplitude(n['out'],t,1000))/max(abs(a),1e-20)),h3_ratio=float(abs(amplitude(n['out'],t,1500))/max(abs(a),1e-20)),im_213_v=float(abs(amplitude(n['out'],t,213))),peak_output_v=float(max(abs(n['out']))))
def main():
 rows=[]
 for mode in ['legacy','passive','feedforward','attenuated']:
  for volume in ([1] if mode=='legacy' else [1,.8,.6,.4,.2,.1,0]):
   n=native(exe,mode,volume,0,470e-12,4.7e-9,.35);m=metrics(n)
   rows.append(dict(mode=mode,volume=volume,character_ohms=0,**m))
   if mode=='passive' and volume in [1,.6]:
    with gzip.open(out/f'nonlinear-{volume}.csv.gz','wt') as f:np.savetxt(f,np.column_stack([n[k]for k in n.dtype.names]),delimiter=',',header=','.join(n.dtype.names))
 for r in [0,100,220,470,1000]:
  for amp in [.0001,.35,1]:
   n=native(exe,'passive',1,r,470e-12,4.7e-9,amp);rows.append(dict(mode='passive',volume=1,character_ohms=r,excitation_v=amp,**metrics(n)))
 for cable in [0,150,300,470,680,1000]:
  n=native(exe,'passive',1,0,cable*1e-12);rows.append(dict(mode='cable',cable_pf=cable,**metrics(n)))
 for nf in [2.2,4.7,10,22,47]:
  n=native(exe,'passive',1,220,470e-12,nf*1e-9);rows.append(dict(mode='range',range_nf=nf,**metrics(n)))
 (out/'nonlinear-interactions.json').write_text(json.dumps(rows,indent=2))
 bench=subprocess.check_output([str(exe),'bench'],text=True);(out/'performance.csv').write_text(bench)
 print('interaction rows',len(rows))
if __name__=='__main__':main()
