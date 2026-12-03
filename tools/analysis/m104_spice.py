"""Qualify native small-signal results with independent nonlinear ngspice decks."""
import argparse
import io
import json
from itertools import product
from pathlib import Path
import subprocess
import tempfile

import numpy as np

from m103_spice import charge_reference, deck, model, run

ROOT = Path(__file__).resolve().parents[2]


def netlist(g, tag, temp, j, s, terminal, veb, vcb, drive):
    src = deck(g, (0, temp, 0, 0, 4.7, .1, 'sine', j, s, 30e-9, 300e-9), 12, False)
    branches = '\n'.join(line for line in src.splitlines() if line.startswith(
        ('.param ', '.func ', 'Btransport ', 'Bemitter ', 'Bcollector ', 'Bqf ', 'Bqr ',
         'Vsf ', 'Vsr ', 'Csf ', 'Csr ', 'Ff ', 'Fr ')))
    # Nonlinear depletion implemented as charge-controlled current. The
    # analytic continuation is integrated independently in the deck.
    caps = []
    for k, node, name in [(1, 'ei', 'Ceb'), (2, 'ci', 'Ccb')]:
        cap = float(g[name])
        if not cap:
            continue
        if not j & k:
            caps.append(f'{name} {node} bi {cap:.17g}')
            continue
        v = f'v({node},bi)'
        # Integral of the SPICE depletion law with Cj0 represented in pF.
        c = cap * 1e12
        qk = c * .25 / (2/3) * (1 - .5 ** (2/3))
        ck = c * .5 ** (-1/3)
        sk = ck / 3 / .125
        caps.extend([f'B{name} q{name} 0 V={{{v}<.125 ? '
                     f'{c*.25/(2/3):.17g}*(1-pow(1-{v}/.25,2/3)) : '
                     f'{qk:.17g}+{ck:.17g}*({v}-.125)+{.5*sk:.17g}*pow({v}-.125,2)}}',
                     f'V{name} q{name} n{name} 0',
                     f'C{name} n{name} 0 1p',
                     f'F{name} {node} bi V{name} 1'])
    terminals = '\n'.join(
        f'R{name} {node} {internal} {g[name]}' if terminal else f'V{name} {node} {internal} 0'
        for name, node, internal in [('Rb', 'base', 'bi'), ('Rc', 'coll', 'ci'), ('Re', '0', 'ei')])
    return f"""M10.4 {tag} independently linearized common-emitter transistor
VB base 0 DC {-veb:.17g} AC {int(drive == 0)}
VC coll 0 DC {vcb-veb:.17g} AC {int(drive == 1)}
{terminals}
{branches}
{chr(10).join(caps)}
.options reltol=1e-10 vntol=1e-12 abstol=1e-15 temp=27
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
ac dec 10 10 100meg
wrdata reference.dat i(VB) i(VC)
quit
.endc
.end
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('ngspice', 'probe', 'bench'):
        parser.add_argument('--' + arg, type=Path, required=True)
    args = parser.parse_args()
    results = []
    decks = ROOT / 'tests/spice/m104'
    decks.mkdir(parents=True, exist_ok=True)
    output = ROOT / 'artifacts/m104'
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='m104-spice-') as scratch:
        for profile, temp, (j, s), terminal in product(
            (0, 1, 4), (296.45, 313.15), ((0, 0), (3, 3)), (0, 1)
        ):
            tag = f'p{profile}-{temp:.2f}K-j{j}-s{s}-terminal{terminal}'
            g = model(args.probe.resolve(), profile)
            native = subprocess.check_output([str(args.bench.resolve()), *map(str,
                (profile, temp, j, s, terminal, .12, -4))], text=True)
            first, _, data = native.partition('\n')
            veb, vcb = map(float, first.split(','))
            ac = np.loadtxt(io.StringIO(data), delimiter=',', skiprows=1)
            ports = []
            for drive, name in [(0, 'base'), (1, 'collector')]:
                text = netlist(g, tag, temp, j, s, terminal, veb, vcb, drive)
                if (profile, temp, terminal) in ((1, 296.45, 0), (4, 313.15, 1)):
                    (decks / f'{tag}-{name}.cir').write_text(text)
                ports.append(run(args.ngspice.resolve(), Path(scratch), text, tag + '-' + name))
            base, coll = ports
            assert np.allclose(base[:, 0], ac[:, 0], rtol=2e-10)
            ybb, ycb, ybc, ycc = (-p[:, i] - 1j*p[:, i+1] for p, i in
                                  [(base, 1), (base, 3), (coll, 1), (coll, 3)])
            av = -ycb / (ycc + 1e-4)
            expected = np.column_stack((ycb/ybb, av, ybb + ybc*av, ycc, ycb))
            actual = ac[:, 1::2] + 1j*ac[:, 2::2]
            relative = abs(actual - expected) / np.maximum(abs(expected), 1e-12)
            phase = abs(np.angle(actual / expected, deg=True))
            metrics = dict(fixture=tag, points=len(ac), max_relative=relative.max(axis=0).tolist(),
                           max_phase_degrees=phase.max(axis=0).tolist())
            results.append(metrics)
            assert relative.max() < 2e-4, metrics
    (output / 'ac-validation.json').write_text(json.dumps({
        'reference': 'ngspice independent behavioral GP, depletion, and charge-controlled storage',
        'columns': ['short_circuit_beta', 'loaded_voltage_gain', 'loaded_input_admittance',
                    'short_circuit_output_admittance', 'transconductance'],
        'rows': results,
    }, indent=2) + '\n')
    print(f'{len(results)} fixtures, {sum(x["points"] for x in results)} points, '
          f'max relative error {max(max(x["max_relative"]) for x in results):.4g}')


if __name__ == '__main__':
    main()
