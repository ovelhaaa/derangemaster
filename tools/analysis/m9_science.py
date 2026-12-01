import json,sys
from pathlib import Path
import numpy as np
from m9_validate import native,reference
from m9_interaction import amplitude
root=Path(__file__).resolve().parents[2];out=root/'artifacts/m9';exe=root/'build/m8/m9-probe.exe'
rows=[]
for f in [50,100,200,500,1000,2000,4000,8000,16000]:
 for mode in ['legacy','passive']:
  n=native(exe,mode,1,0,470e-12,4.7e-9,.0001,f,0);n=n[len(n)//2:];t=n['t']
  v=amplitude(n['terminal'],t,f);i=amplitude(n['input_current'],t,f);z=v/i
  rows.append(dict(hz=f,mode=mode,loaded_db=float(20*np.log10(abs(v)/.0001)),loaded_phase=float(np.angle(v)*180/np.pi+90),zin_ohms=float(abs(z)),zin_phase=float(np.angle(z)*180/np.pi),reference_db=float(20*np.log10(abs(reference(f,1e6,1,1,470e-12))))))
(out/'small-signal.json').write_text(json.dumps(rows,indent=2))
(root/'web/src/state/m9Measured.json').write_text(json.dumps(dict(scope='Measured GP-AC OC44-02, C1=4.7nF, bypass=0, 384kHz, excitation 100uV peak, SC 5.8kohm/2.2H/100pF, pots250k, tone47nF, cable470pF, volume/tone100%. Fixed reference curves, not current control values.',rows=rows),indent=2))
