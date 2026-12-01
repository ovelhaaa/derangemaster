"""Measured trace viewer exports and fixed-gain listening renders, no peak normalization."""
import argparse,gzip,io,json,subprocess,hashlib
from pathlib import Path
import numpy as np
from m91_validate import default_probe
from scipy.signal import resample_poly
from scipy.io.wavfile import write
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'artifacts/m91'

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--probe',default=default_probe());ap.add_argument('--audio',action='store_true');args=ap.parse_args()
 manifest=[]
 existing=OUT/'audio-manifest.json'
 if existing.exists() and not args.audio:manifest=[m for m in json.loads(existing.read_text()) if m['kind']=='PEDAL']
 for file in sorted(OUT.glob('*-n*-theta*.csv.gz')):
  with gzip.open(file,'rt')as f:q=np.genfromtxt(f,delimiter=',',names=True)
  np.testing.assert_allclose(q['residual'],q['out']-q['ref_out'],atol=1e-14,rtol=1e-12)
  mask=(q['t']>=.0098)&(q['t']<=.0106)
  # Retain every event-window sample; never smooth or interpolate extrema.
  data=dict(name=file.name,columns=list(q.dtype.names),rows=np.column_stack([q[k][mask]for k in q.dtype.names]).tolist())
  (OUT/(file.name.removesuffix('.csv.gz')+'-viewer.json')).write_text(json.dumps(data),encoding='utf-8')
  if 'p0-a0.1-instant' in file.name:
   name=file.name.removesuffix('.csv.gz')+'-RESIDUAL-not-pedal.wav'
   audio=resample_poly(q['residual']/9,1,8)
   write(OUT/name,48000,audio.astype(np.float32))
   manifest.append(dict(file=name,kind='RESIDUAL',scale='(native minus matched SPICE)/9 V, then polyphase 8:1; diagnostic residual, NOT normal pedal audio',duration_seconds=len(audio)/48000,sha256=hashlib.sha256((OUT/name).read_bytes()).hexdigest()))
 if args.audio:
  for stimulus in ['slow','fast','abrupt','periodic','silence','sustain','chords','di']:
   for policy in range(4):
    text=subprocess.check_output([args.probe,'m91-audio',stimulus,str(policy)],text=True)
    q=np.genfromtxt(io.StringIO(text),delimiter=',',names=True)
    name=f'listen-{stimulus}-policy{policy}.wav'
    write(OUT/name,48000,q['out'].astype(np.float32))
    manifest.append(dict(file=name,kind='PEDAL',stimulus=stimulus,policy=['original','localized-BE','slew','combined'][policy],scale='Fixed 1 V/FS input, 9 V output reference, production 8x oversampling/decimation, Direct monitoring, no normalization or cabinet',duration_seconds=len(q)/48000,peak_fs=float(max(abs(q['out']))),sha256=hashlib.sha256((OUT/name).read_bytes()).hexdigest()))
 (OUT/'audio-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
 print(len(manifest),'audio entries; WAVs reproduced locally (gitignored)')
if __name__=='__main__':main()
