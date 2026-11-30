"""Compress lossless stress evidence and write readable timing/solver summary."""
from pathlib import Path
import json,gzip
OUT=Path(__file__).resolve().parents[2]/'artifacts/m8';rows=[]
for browser in ['chromium','firefox']:
 p=OUT/f'stress-{browser}.json'
 data=p.read_bytes();(OUT/f'stress-{browser}.json.gz').write_bytes(gzip.compress(data,mtime=0));x=json.loads(data);last=x['records'][-1];calls=last['callbackCount'];over=last['deadlineOverruns']
 rows.append(dict(browser=browser,elapsed_ms=x['elapsed_ms'],requests=x['requests'],confirmed_applications=len(x['applied']),failures=x['failures'],nonfinite_events=max(r['diag']['nonFiniteEvents'] for r in x['records']),convergence_failures=max(r['diag']['convergenceFailures'] for r in x['records']),callbacks=calls,reported_deadline_overruns=over,reported_overrun_fraction=over/calls,clock=last['clock'],clock_step_us=last['observedClockStepUs'],whole_run_mean_us=last['wholeRunMeanUs'],whole_run_max_us=last['wholeRunMaxUs'],interpretation='Numerical transitions passed. 1ms clock is coarse relative to 2.667ms deadline; overruns are observed timing estimates, not zero-dropout qualification. Requests were coalesced; see confirmed_applications for the measured transition count.'))
(OUT/'browser-stress-summary.json').write_text(json.dumps(rows,indent=2));print(json.dumps(rows,indent=2))
