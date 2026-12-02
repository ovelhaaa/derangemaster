"""Summarize retained real wall-clock browser qualifications, without dropout inference."""
import gzip
import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'artifacts/m91'
paths = {p.name.removesuffix('.gz'): p for pattern in
         ('soak-browser-*.json', 'soak-browser-*.json.gz') for p in OUT.glob(pattern)}
rows = []
for name, path in sorted(paths.items()):
    with (gzip.open(path, 'rt') if path.suffix == '.gz' else path.open()) as stream:
        data = json.load(stream)
    records = data['records']
    last = records[-1]
    row = {k: v for k, v in data.items() if k not in ('records', 'scope')}
    row.update(artifact=name, telemetry_records=len(records))
    row['all_records_finite_and_converged'] = all(
        t['diag']['nonFiniteEvents'] == 0 and t['diag']['convergenceFailures'] == 0
        for t in records)
    row['final_telemetry'] = {k: last.get(k) for k in (
        'callbackCount', 'wholeRunP50Us', 'wholeRunP95Us', 'wholeRunP99Us',
        'wholeRunP999Us', 'wholeRunMaxUs', 'deadlineOverruns', 'clock',
        'observedClockStepUs', 'histogramBinUs', 'dampingSamples',
        'coalescedRequests', 'matrixRebuildCount', 'alternativeMatrixBuilds', 'diag')}
    assert data['elapsed_ms'] >= 600000 and data['audio_elapsed_seconds'] > 590
    assert not data['errors'] and row['all_records_finite_and_converged']
    assert len(records) > 1000 and data['last_telemetry_age_ms'] < 2000
    if data['automation']:
        assert data['requests'] > 10000 and any(t['dampingSamples'] > 0 for t in records)
    rows.append(row)
result = dict(runs=rows, scope='Serial real ten-minute Chromium runs; muted monitor. '
              'Date.now callback timings retain coarse clock resolution. Budget '
              'exceedances are estimates, not measured physical device dropouts. '
              'Main-thread telemetry retention intentionally consumes log memory; '
              'WASM memory remains fixed at 16 MiB. Selected networks only.')
(OUT / 'soak-summary.json').write_text(json.dumps(result, indent=2))
print(json.dumps(result, indent=2))
