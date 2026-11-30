"""Small-signal candidate response and collector geometric headroom proxies."""
import m8_distortion as a
import json,numpy as np
from pathlib import Path
from scipy.signal import find_peaks
import matplotlib.pyplot as plt
a.EXE=a.ROOT/'build/m8/rangemaster-render.exe';rows=[]
candidates=json.loads((a.OUT/'candidates.json').read_text())['candidates']
for c in candidates:
 data=[]
 for f in a.FREQS:
  y,fs,d,_=a.render(.0001,f,extra=c['args']);m=a.metrics(y,fs,f);dc=d['dc_operating_point']
  data.append(dict(frequency=f,gain_db=float(20*np.log10(m['fundamental']*9/.0001)),thd=m['thd']))
 rows.append(dict(candidate=c['id'],response=data,collector_to_rail_v=dc['vc_v']+9,emitter_to_collector_v=dc['ve_v']-dc['vc_v']))
 plt.semilogx([v['frequency'] for v in data],[v['gain_db'] for v in data],label=c['id'])
(a.OUT/'candidate-response.json').write_text(json.dumps(dict(input_peak_v=.0001,headroom='Geometric DC voltage distances, not dynamic clip thresholds',rows=rows),indent=2));plt.xlabel('Frequency (Hz)');plt.ylabel('Physical fundamental gain (dB)');plt.legend();plt.tight_layout();plt.savefig(a.OUT/'candidate-response.png');print('Candidate responses complete')
