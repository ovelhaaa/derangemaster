"""Summarize serial native repetitions and accepted (not contended) browser phases."""
import csv,gzip,json,statistics
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts/m91'
groups={}
for path in OUT.glob('native-*-repeat*.csv'):
 label=path.name.split('-')[1]
 for row in csv.DictReader(path.open()):
  key=(label,*(int(float(row[k]))for k in ['fs','os','passive','policy']))
  groups.setdefault(key,[]).append({k:float(v)for k,v in row.items()})
native=[]
for key,rows in sorted(groups.items()):
 label,fs,os,passive,policy=key
 values=[r['ns_per_base_sample']for r in rows]
 item=dict(label=label,fs=fs,oversampling=os,passive=passive,policy=policy,repetitions=len(rows),median_ns_per_base_sample=statistics.median(values),min_ns=min(values),max_ns=max(values),relative_sample_stddev=statistics.pstdev(values)/statistics.mean(values),median_block_us=statistics.median(r['us_per_128_block']for r in rows),median_config_prepare_us=statistics.median(r['config_prepare_us']for r in rows),median_parameter_call_us=statistics.median(r['physical_update_us']for r in rows),matrix_rebuilds=rows[0]['matrix_rebuilds'],alternative_matrix_builds=rows[0]['alternative_matrix_builds'],integration_events=rows[0]['integration_events'],solver_failures=sum(r['failures']for r in rows))
 if label=='m91':
  baseline=groups.get(('m9',fs,os,passive,policy if policy==4 else 0))
  if baseline:item['ratio_to_m9_same_request_stream']=item['median_ns_per_base_sample']/statistics.median(r['ns_per_base_sample']for r in baseline)
 native.append(item)
browser=[]
paths={p.name.removesuffix('.gz'):p for pattern in ['browser-*.json','browser-*.json.gz']for p in OUT.glob(pattern)}
for name,path in sorted(paths.items()):
 opener=gzip.open if path.suffix=='.gz' else open
 with opener(path,'rt')as f:data=json.load(f)
 for row in data['rows']:
  t=row['telemetry'][-1]
  browser.append(dict(browser=name,policy=row['policy'],phase=row['phase'],sample_rate=t['sampleRate'],internal_rate=t['internalSampleRate'],callbacks=t['callbackCount'],p50_us=t['wholeRunP50Us'],p95_us=t['wholeRunP95Us'],p99_us=t['wholeRunP99Us'],p999_us=t['wholeRunP999Us'],maximum_us=t['wholeRunMaxUs'],estimated_budget_exceedances=t['deadlineOverruns'],clock=t['clock'],observed_min_clock_step_us=t['observedClockStepUs'],histogram_bin_us=t['histogramBinUs'],application_latency_ms=row['application_latency_ms'],coalesced_requests=t.get('coalescedRequests'),matrix_rebuilds=t.get('matrixRebuildCount'),alternate_matrix_builds=t.get('alternativeMatrixBuilds'),structural_transitions=t.get('structuralTransitions'),solver_failures=t['diag']['convergenceFailures']))
(OUT/'performance-summary.json').write_text(json.dumps(dict(native=native,browser=browser,scope='Native medians from serial repetitions; browser short-phase histogram estimates retain clock source/resolution. Contended diagnostic runs excluded. No physical dropout inference.'),indent=2))
print('native rows',len(native),'browser phase rows',len(browser))
for fs,os,passive in [(48000,4,0),(48000,8,1),(96000,16,1)]:
 print(fs,os,passive,[(r['policy'],round(r['median_block_us'],2),round(r.get('ratio_to_m9_same_request_stream',1),3))for r in native if r['label']=='m91'and r['fs']==fs and r['oversampling']==os and r['passive']==passive])
