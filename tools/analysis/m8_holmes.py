"""Descriptive comparison of public Holmes examples; third-party audio lives only
in a temporary directory and is never copied into repository artifacts.
No hardware equivalence: nominal device parameters and acquisition gain differ.
"""
from pathlib import Path
import urllib.request, tempfile, json, subprocess, hashlib
import soundfile as sf
import numpy as np
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts/m8'
def summary(y,fs):
 if y.ndim>1:y=y.mean(axis=1)
 peak=max(abs(y));rms=np.sqrt(np.mean(y*y));z=y/max(rms,1e-20);s=abs(np.fft.rfft(z*np.hanning(len(z))))**2;freq=np.fft.rfftfreq(len(z),1/fs)
 return dict(sample_rate=fs,samples=len(y),peak=float(peak),rms=float(rms),crest_db=float(20*np.log10(peak/max(rms,1e-20))),energy_above_5k_ratio=float(s[freq>5000].sum()/s.sum()),energy_above_10k_ratio=float(s[freq>10000].sum()/s.sum()))
rows=[]
with tempfile.TemporaryDirectory() as td:
 td=Path(td)
 for group,files in [('bjt',['ChordsPicking.wav','dynamic_ChordsPicking.wav']),('calibration',['chord.wav','chord-germanium-circuit.wav','chord-germanium-identified.wav'])]:
  dry=None;fs=0
  for i,file in enumerate(files):
   url=f'https://bholmesqub.github.io/thesis/audio/{group}/direct/{file}';data=urllib.request.urlopen(url).read();path=td/file;path.write_bytes(data);y,fs=sf.read(path)
   rows.append(dict(group=group,file=file,url=url,sha256=hashlib.sha256(data).hexdigest(),**summary(y,fs)))
   if i==0:dry=y;dryfs=fs
  if dry.ndim>1:dry=dry.mean(axis=1)
  # BJT page explicitly states 1V peak; calibration input scaling is unspecified.
  sf.write(td/'input.wav',dry/max(abs(dry)),dryfs,subtype='FLOAT')
  subprocess.run([str(ROOT/'build/m8/rangemaster-render.exe'),'--input',str(td/'input.wav'),'--output',str(td/'engine.wav'),'--engine','gp-ac','--transistor','oc44-02','--oversampling','8','--input-volts','1'],check=True,capture_output=True)
  engine,fs=sf.read(td/'engine.wav');rows.append(dict(group=group,file='Our Engine D, input normalized 1V peak (assumption for calibration)',**summary(engine,fs)))
(OUT/'holmes-comparison.json').write_text(json.dumps(dict(rights='No redistribution license found on companion pages. Audio used transiently for local analysis only; no audio included.',limitations='Descriptive spectra/crest only. Acquisition transfer/gains and individual transistor calibration not matched. Not a hardware validation.',rows=rows),indent=2));print('Holmes descriptive comparison complete')
