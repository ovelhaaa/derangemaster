"""Run reference/exact in alternating order and compare every paired row."""
import argparse
import csv
import json
from pathlib import Path
import platform
import statistics
import subprocess
import sys

IDENTITY = ('mode', 'profile', 'source', 'T', 'J', 'S', 'fs', 'os', 'blocks')
INVARIANTS = ('calls', 'iterations', 'evals', 'jacobians', 'backtracks', 'regularizations', 'recoveries',
              'budget_exhaustions', 'failures', 'nonfinite', 'output_hash')
TIMINGS = ('mean_us', 'p50_us', 'p95_us', 'p99_us', 'p999_us', 'max_us',
           'overruns', 'compute_headroom', 'prepare_us', 'apply_total_us')


def rows(text):
    records = list(csv.DictReader(text.splitlines()))
    result = {tuple(row[k] for k in IDENTITY): row for row in records}
    if len(result) != 80 or len(records) != 80:
        raise RuntimeError(f'Incomplete or duplicate benchmark matrix ({len(result)} cases)')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('binary', type=Path)
    parser.add_argument('--historical', type=Path, help='Optional copy of m105-bench linked to the audited M10.4 core')
    parser.add_argument('--blocks', type=int, default=1024)
    parser.add_argument('--repetitions', type=int, default=2)
    parser.add_argument('--out', type=Path, default=Path('artifacts/m105'))
    args = parser.parse_args()
    if min(args.blocks, args.repetitions) < 1:
        parser.error('blocks and repetitions must be positive')
    args.out.mkdir(parents=True, exist_ok=True)
    series = {policy: [] for policy in ('reference', 'exact')}
    for repeat in range(args.repetitions):
        order = ('reference', 'exact') if repeat % 2 == 0 else ('exact', 'reference')
        for policy in order:
            csv_text = subprocess.check_output([str(args.binary.resolve()), str(args.blocks), policy], text=True)
            series[policy].append(rows(csv_text))
            (args.out / f'native-{policy}-{repeat + 1}.csv').write_text(csv_text, encoding='utf-8')
    historical = None
    if args.historical:
        csv_text = subprocess.check_output([str(args.historical.resolve()), str(args.blocks)], text=True)
        historical = rows(csv_text)
        (args.out / 'native-audited-m104.csv').write_text(csv_text, encoding='utf-8')

    paired = []
    for identity, baseline in series['reference'][0].items():
        def compare(candidate):
            return all(candidate[k] == baseline[k] for k in INVARIANTS)

        values = {policy: [run[identity] for run in runs] for policy, runs in series.items()}
        entry = dict(zip(IDENTITY, identity))
        entry.update({
            'invariants_match': all(compare(row) for runs in values.values() for row in runs),
            'historical_invariants_match': compare(historical[identity]) if historical else None,
            'output_hash': baseline['output_hash'],
            'samples_per_run': args.blocks * 128,
            'metrics': {policy: {k: statistics.median(float(row[k]) for row in runs) for k in TIMINGS}
                        for policy, runs in values.items()},
        })
        ref, exact = entry['metrics']['reference'], entry['metrics']['exact']
        entry['mean_time_delta_pct'] = 100 * (exact['mean_us'] / ref['mean_us'] - 1)
        paired.append(entry)
    summary = dict(platform=platform.platform(), processor=platform.processor(),
                   audited_m104='7c06c5140c60ef6967e2bb24113391764abbeb83', paired=paired)
    (args.out / 'native-paired.json').write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
    if any(not entry['invariants_match'] or entry['historical_invariants_match'] is False for entry in paired):
        sys.exit('Paired numerical comparison failed. See native-paired.json.')


if __name__ == '__main__':
    main()
