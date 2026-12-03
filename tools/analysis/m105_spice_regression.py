"""Repeat independent SPICE cases with byte-paired native reference and exact traces."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile

import numpy as np

from m103_spice import CASES, DURATION, RATE, REF_K, deck, model, peak, run

FIXTURES = [
    ('oc44-warm-j0-s3-burst', CASES[3], None),
    ('oc44-warm-j3-s3-burst', CASES[7], None),
    ('oc44-single-coil-j3-s3', CASES[8], None),
    ('oc44-small-signal-j3-s3', CASES[9], None),
    ('ac128-warm-humbucker-j3-s3', CASES[10], None),
    ('ac128-custom-warm-humbucker-j3-s3', CASES[10], (.9, 95e-12, 82e-12)),
]


def native_trace(lab, case, rate, exact, custom):
    profile, temp, source, character, cap, peak_v, stimulus, j, s, tf, tr = case
    mode = 'custom-storage-trace' if custom else 'storage-trace'
    cmd = [lab, mode, rate, profile, 0 if temp == REF_K else 2, temp,
           source, character, cap, peak_v, 1000, stimulus, DURATION, 0, .6, 0,
           j, 1 / 3, .25, .5, s, 0, tf, tr, *(custom or ())]
    env = {**os.environ, 'M105_OPTIMIZATION_POLICY': 'exact' if exact else 'reference'}
    return subprocess.check_output(list(map(str, cmd)), env=env)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('ngspice', 'probe', 'lab'):
        parser.add_argument('--' + arg, type=Path, required=True)
    parser.add_argument('--out', type=Path, default=Path('artifacts/m105'))
    args = parser.parse_args()
    spice, probe, lab = (p.resolve() for p in (args.ngspice, args.probe, args.lab))
    args.out.mkdir(parents=True, exist_ok=True)
    output = []
    with tempfile.TemporaryDirectory(prefix='m105-spice-') as tmp:
        for label, case, custom in FIXTURES:
            g = model(probe, case[0])
            if custom:
                beta_scale, ceb, ccb = custom
                g.update(betaF=format(float(g['betaF']) * beta_scale, '.17g'), Ceb=format(ceb, '.17g'), Ccb=format(ccb, '.17g'))
            reference = run(spice, Path(tmp), deck(g, case, 12, False), label)
            conventional = run(spice, Path(tmp), deck(g, case, 12, True), label + '-bjt')
            assert reference[-1, 0] >= DURATION - 1e-12
            rows = []
            for rate in (RATE, 2 * RATE, 4 * RATE):
                exact = native_trace(lab, case, rate, True, custom)
                baseline = native_trace(lab, case, rate, False, custom)
                x = np.genfromtxt(io.BytesIO(exact), names=True, delimiter=',')
                target = np.interp(x['t'], reference[:, 0], reference[:, 1])
                bjt = np.interp(x['t'], conventional[:, 0], conventional[:, 1])
                assert baseline == exact, f'Native reference differs from exact for {label}/{rate}'
                assert np.all(x['converged'])
                residual = x['out'] - target
                q_defect = [peak(np.diff(x[charge]) - (x[current][1:] + x[current][:-1]) / (2 * rate))
                            for charge, current in (('qeb', 'ieb'), ('qcb', 'icb'))]
                rows.append(dict(rate=rate, samples=len(x), native_trace_equal=True,
                                 trace_sha256=hashlib.sha256(exact).hexdigest(),
                                 behavioral_peak_v=peak(residual), behavioral_common_grid_peak_v=peak(residual[::rate // RATE]),
                                 behavioral_rms_v=float(np.sqrt(np.mean(residual ** 2))),
                                 conventional_bjt_peak_v=peak(x['out'] - bjt),
                                 charge_defect_c=q_defect, terminal_kcl_a=peak(x['ib_total'] + x['ic_total'] - x['ie_total'])))
            output.append(dict(fixture=label, config=case, custom=custom, simulations=rows))
            print(label, [round(r['behavioral_common_grid_peak_v'] * 1000, 5) for r in rows], flush=True)
    (args.out / 'spice-regression.json').write_text(json.dumps(output, indent=2, allow_nan=False) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
