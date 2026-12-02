"""Independent charge-controlled ngspice fixtures and internal-rate comparison."""
import argparse
import csv
import gzip
import io
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from scipy.integrate import trapezoid

from m101_spice_transient import COLUMNS, DURATION, metrics, netlist

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/m102'
FIXTURES = ROOT / 'tests/spice/m102'
CASES = (
    (1, 313.15, 0, 470, 4.7, .75, 'short-burst', 0),
    (1, 313.15, 0, 470, 4.7, .75, 'short-burst', 3),
    (1, 283.15, 1, 220, 22, .35, 'multi', 1),
    (0, 296.45, 2, 0, 22, .2, 'sine', 2),
    (1, 296.45, 0, 0, 4.7, .01, 'sine', 3),
    (4, 313.15, 2, 220, 22, .35, 'multi', 2),
    (1, 296.45, 0, 0, 4.7, .08, 'sine', 3),
)
EXTRA = ['qeb', 'qcb', 'ieb', 'icb', 'ib_total', 'ic_total', 'ie_total']
LAW = """
.func Qj(v) {(v<=0.125)?0.375*(1-pow(1-v/0.25,2.0/3.0)):0.375*(1-pow(0.5,2.0/3.0))+pow(2,1.0/3.0)*(v-0.125)*(1+4.0/3.0*(v-0.125))}
"""


def branch(tag, hot, cold, cap, nonlinear):
    v = f'v({hot},{cold})'
    if not nonlinear or cap == 0:
        return (f'Bq{tag} q{tag} 0 V={{ {cap*1e12:.17g}*{v} }}\n'
                f'Vs{tag} {hot} d{tag} 0\nCq{tag} d{tag} {cold} {cap:.17g}')
    q = f'Qj({v})' if nonlinear else v
    # A linear 1 pF capacitor differentiates a voltage numerically equal to
    # the target charge in pC. A CCCS routes that current to the real plates.
    return (f'Bq{tag} q{tag} 0 V={{ {cap*1e12:.17g}*{q} }}\n'
            f'Vs{tag} q{tag} d{tag} 0\nCq{tag} d{tag} 0 1p\n'
            f'Fq{tag} {hot} {cold} Vs{tag} 1')


def circuit_branch(tag, hot, cap, nonlinear):
    if nonlinear and cap > 0:
        return (f'D{tag} {hot} bi dep{tag}\n'
                f'.model dep{tag} D(IS=1e-40 CJO={cap:.17g} VJ=.25 M=.3333333333333333 FC=.5 TT=0)'), f'@d{tag}[id]'
    if cap == 0:
        return '', 'v(output)'
    return f'C{tag} {hot} bi {cap:.17g}', f'@c{tag}[i]'


def charge(voltages, cap, nonlinear):
    if not nonlinear:
        return cap * voltages
    knee = .125
    dv = np.maximum(voltages-knee, 0)
    return cap * (.375*(1-(1-np.minimum(voltages,knee)/.25)**(2/3))
                  + 2**(1/3)*dv*(1+4/3*dv))


def simulate(executable, deck, directory, tag):
    file = directory / f'{tag}.cir'
    file.write_text(deck)
    (directory / 'reference.dat').unlink(missing_ok=True)
    run = subprocess.run([str(executable), '-b', file.name], cwd=directory, text=True,
                         capture_output=True, timeout=120)
    (OUT / f'{tag}.log').write_text(run.stdout + run.stderr)
    run.check_returncode()
    data = np.loadtxt(directory / 'reference.dat', skiprows=1)
    assert np.isfinite(data).all()
    return data


def component(executable, directory):
    reference = """
.model isolated D(IS=1e-40 CJO=410p VJ=0.25 M=0.3333333333333333 FC=0.5 TT=0)
.options abstol=1e-13 gmin=1e-12 reltol=1e-7 method=trap
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
tran 0.2u 2m 0 0.2u
wrdata reference.dat v(a) v(b) i(VsEB) i(Vstandard) v(qEB)
quit
.endc
.end
"""
    results = {}
    for tag, network in {
        'isolated': 'Vdrive a 0 SIN(-0.15 0.55 1000)\nEcopy b 0 a 0 1',
        'rc': 'Vdrive src 0 SIN(-0.15 0.55 1000)\nR1 src a 10k\nR2 src b 10k',
        'rlc': ('Bdrive src 0 V={-0.15+0.55*cos(6.283185307179586*10000*time)}\nR1 src x 3300\nR2 src y 3300\n'
                'L1 x a 10m\nL2 y b 10m'),
    }.items():
        deck = (f'M102 {tag}\n{network}\n{LAW}\n{branch("EB", "a", "0", 410e-12, True)}\n'
                f'Vstandard b d 0\nDstandard d 0 isolated\n{reference}')
        (FIXTURES / f'{tag}.cir').write_text(deck)
        data = simulate(executable, deck, directory, tag)
        assert data[-1, 0] >= .002 - 1e-12, (tag, data[-1])
        np.savetxt(OUT / f'{tag}.csv.gz', data, delimiter=',', header='t,v_charge,v_standard,i_charge,i_standard,q_pc', comments='')
        energy = trapezoid(data[:, 1]*data[:, 3], data[:, 0])
        errors = metrics(data[:, [1, 3]] - data[:, [2, 4]])
        assert errors['max'][0] < 5e-5 and errors['max'][1] < 5e-8, (tag, errors)
        results[tag] = dict(errors=errors, net_work_j=float(energy), voltage_range_v=[float(data[:, 1].min()), float(data[:, 1].max())])
    return results


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--ngspice', type=Path, required=True)
    args.add_argument('--probe', type=Path, required=True)
    args.add_argument('--lab', type=Path, required=True)
    a = args.parse_args()
    a.ngspice, a.probe, a.lab = (p.resolve() for p in (a.ngspice, a.probe, a.lab))
    OUT.mkdir(parents=True, exist_ok=True)
    FIXTURES.mkdir(parents=True, exist_ok=True)
    report = {'columns': [*COLUMNS, *EXTRA], 'cases': []}
    fs = 192000
    with tempfile.TemporaryDirectory(prefix='m102-spice-') as scratch:
        directory = Path(scratch)
        report['component'] = component(a.ngspice, directory)
        for idx, case in enumerate(CASES):
            profile, temp, source, bypass, cap, amp, wave, j = case
            label = f'circuit-{idx}-j{j}'
            catalog = next(csv.DictReader(io.StringIO(subprocess.check_output(
                [str(a.probe), 'm91-model', str(profile)], text=True))))
            behavioral = idx == len(CASES)-1
            branch_data = []
            for k, (tag, hot) in enumerate([('EB','ei'), ('CB','ci')]):
                capacitance = float(catalog['C'+tag.lower()])
                if behavioral:
                    branch_data.append((branch(tag, hot, 'bi', capacitance, True), f'i(Vs{tag})'))
                else:
                    branch_data.append(circuit_branch(tag, hot, capacitance, j & (1 << k)))
            branches, currents = zip(*branch_data)
            probes = ' ' + ' '.join(currents)
            refs = []
            for divisor, tolerance in [(3, '1e-6'), (12, '1e-7')]:
                deck = netlist(catalog, case[:-1], fs, divisor, tolerance)
                deck = deck.replace('abstol=1e-13 vntol=1e-10', 'abstol=1e-12 vntol=2e-8')
                old_caps = '\n'.join(f'{key} {node} bi {catalog[key]}' for key, node in [('Ceb','ei'), ('Ccb','ci')]
                                     if float(catalog[key]) > 0)
                deck = deck.replace(old_caps, (LAW if behavioral else '') + '\n'.join(branches)).replace(
                    '\ntran ', '\n' + ('save all ' + ' '.join(v for v in currents if v.startswith('@'))).rstrip() + '\ntran ').replace(
                    '\nquit', probes + '\nquit').replace('M101B independent nonlinear thermal transient', 'M102 independent charge-based PNP Rangemaster')
                if divisor == 12:
                    (FIXTURES / f'{label}.cir').write_text(deck)
                raw = simulate(a.ngspice, deck, directory, f'{label}-{divisor}')
                assert raw[-1, 0] >= DURATION - 1e-12, (label, divisor, raw[-1, 0])
                ib, ic = [raw[:, 1+COLUMNS.index(k)] for k in ['ib', 'ic']]
                ieb, icb = [raw[:, -2+k] if name.startswith(('@', 'i(')) else np.zeros(len(raw)) for k, name in enumerate(currents)]
                qeb, qcb = [charge(raw[:, 1+COLUMNS.index('v'+suffix)], float(catalog['C'+suffix]), j & (1 << k))
                            for k, suffix in enumerate(['eb', 'cb'])]
                raw = np.column_stack((raw[:, :-2], qeb, qcb, ieb, icb, ib+ieb+icb, ic-icb, ib+ic+ieb))
                refs.append(raw)
            results = {}
            for rate in (fs, 2*fs, 4*fs):
                native = subprocess.check_output(list(map(str, [a.lab, 'junction-trace',
                    rate, profile, 2, temp, source, bypass, cap, amp, 1000, wave, DURATION, 0, .6, 0, j])))
                if rate == 2*fs:
                    (OUT / f'{label}-native.csv.gz').write_bytes(gzip.compress(native, mtime=0))
                data = np.genfromtxt(io.BytesIO(native), delimiter=',', names=True)
                columns = [*COLUMNS, *EXTRA]
                target = np.column_stack([np.interp(data['t'], refs[-1][:, 0], refs[-1][:, n+1])
                                          for n in range(len(columns))])
                actual = np.column_stack([data[n] for n in columns])
                error = actual - target
                if source == 0:
                    error[:, [columns.index(n) for n in ['pickup_cp', 'pickup_tone', 'pickup_cable', 'il']]] = 0
                assert data['converged'].all(), (label, rate)
                assert np.max(abs(error[:, 0])) < .04, (label, rate, np.max(abs(error[:, 0])))
                window = np.hanning(len(error))
                relative_spectral = np.linalg.norm(np.fft.rfft(window*error[:,0])) / np.linalg.norm(np.fft.rfft(window*target[:,0]))
                charge_error = [float(np.max(abs(np.diff(data[q])-(data[i][1:]+data[i][:-1])/(2*rate))))
                                for q, i in [('qeb','ieb'), ('qcb','icb')]]
                results[rate] = dict(**metrics(error), peak_terminal_kcl=float(np.max(abs(data['ib_total']+data['ic_total']-data['ie_total']))),
                    peak_output_common_192khz_v=float(np.max(abs(error[::rate//fs,0]))),
                    relative_spectral_output=float(relative_spectral), peak_charge_defect_c=charge_error,
                    veb_range=[float(data['veb'].min()), float(data['veb'].max())],
                    vcb_range=[float(data['vcb'].min()), float(data['vcb'].max())])
            np.savetxt(OUT / f'{label}-spice.csv.gz', refs[-1], delimiter=',', header=','.join(['t', *report['columns']]), comments='')
            refined = np.interp(refs[0][:,0], refs[-1][:,0], refs[-1][:,1])
            report['cases'].append(dict(case=case, name=label, reference='behavioral Q' if behavioral else 'standard depletion',
                refinement_peak_v=float(np.max(abs(refs[0][:,1]-refined))), rates=results))
            print(label, [f'{r["max"][0]*1000:.4f} mV' for r in results.values()], flush=True)
    (OUT / 'spice-validation.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main()
