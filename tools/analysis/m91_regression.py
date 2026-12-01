"""Compare independently linked M9/M91 binaries, including event-enabled idle policy."""
import argparse,hashlib,json,subprocess,tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
ap=argparse.ArgumentParser();ap.add_argument('--baseline-probe',required=True);ap.add_argument('--probe',required=True);args=ap.parse_args()
with tempfile.TemporaryDirectory(prefix='m91-regression-') as directory:
 paths=[Path(directory)/p for p in ['m9.bin','m91-original.bin','m91-event-free.bin']]
 for executable,path,extra in [(args.baseline_probe,paths[0],[]),(args.probe,paths[1],[]),(args.probe,paths[2],['enabled'])]:
  subprocess.run([str(Path(executable).resolve()),str(path),*extra],check=True)
 data=[p.read_bytes()for p in paths]
 assert len(data[0])==768*512*8 and data[0]==data[1]==data[2], 'Original or event-free policy changed the M9 output bits'
 report=dict(baseline='68d453ca35656fccfd3a0f4e26774ac6eba4fc87',cases=768,base_samples_per_case=512,total_base_samples=393216,profiles=8,sources=['Legacy','passive SC .6 volume .5 tone'],range_nf=[4.7,22],bypass_ohms=[0,47,220,470],oversampling=[4,8,16],sample_rates=[48000,96000],bit_identical=True,sha256={p.name:hashlib.sha256(v).hexdigest()for p,v in zip(paths,data)})
 (ROOT/'artifacts/m91').mkdir(exist_ok=True)
 (ROOT/'artifacts/m91/full-baseline-regression.json').write_text(json.dumps(report,indent=2))
 print(json.dumps(report,indent=2))
