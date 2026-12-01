"""Run native comparisons serially; start only after reference/render jobs finish."""
import argparse,csv,hashlib,io,json,os,platform,subprocess,time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts/m91'
ap=argparse.ArgumentParser();ap.add_argument('--probe',default=str(ROOT/'build/m91-bench.exe'));ap.add_argument('--baseline',default=str(ROOT/'build/m91-baseline-bench.exe'));ap.add_argument('--soak',action='store_true');args=ap.parse_args()
OUT.mkdir(exist_ok=True)
exe=str(Path(args.probe).resolve());baseline=str(Path(args.baseline).resolve())
env=dict(platform=platform.platform(),processor=platform.processor(),logical_cpus=os.cpu_count(),python=platform.python_version(),host_perf_counter=vars(time.get_clock_info('perf_counter')),baseline_commit='68d453ca35656fccfd3a0f4e26774ac6eba4fc87',current_head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),core_source_sha256=(ROOT/'web/src/wasm/source.sha256').read_text().strip(),run_order='three interleaved baseline/current repetitions, then optional offline soaks; no concurrent benchmark suite',native_clock=json.loads(subprocess.check_output([exe,'clock'],text=True)),baseline_clock=json.loads(subprocess.check_output([baseline,'clock'],text=True)),binary_sha256={Path(x).name:hashlib.sha256(Path(x).read_bytes()).hexdigest()for x in [exe,baseline]})
(OUT/'benchmark-environment.json').write_text(json.dumps(env,indent=2))
for repetition in range(3):
 for label,program in [('m9',baseline),('m91',exe)]:
  text=subprocess.check_output([program],text=True)
  rows=list(csv.DictReader(io.StringIO(text)))
  assert len(rows)==(24 if label=='m9' else 60)
  assert all(float(r['failures'])==0 for r in rows)
  (OUT/f'native-{label}-repeat{repetition}.csv').write_text(text)
  print(label,repetition,len(rows),'rows',flush=True)
if args.soak:
 for automation in [0,1]:
  result=json.loads(subprocess.check_output([exe,'soak',str(automation)],text=True))
  (OUT/f'offline-soak-{automation}.json').write_text(json.dumps(result,indent=2))
  print('offline soak',automation,result,flush=True)
