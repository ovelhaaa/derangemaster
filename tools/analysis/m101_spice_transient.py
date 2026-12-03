"""Independent thermally transformed ngspice transients against the internal-rate circuit."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import io
import json
from pathlib import Path
import subprocess

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/m101'
CASES = (
    # ID, K, source (Legacy/SC/HB), Character ohms, Range nF, peak V, waveform
    (0, 283.15, 0, 0, 4.7, .01, 'sine'),
    (0, 296.45, 1, 100, 22, .2, 'multi'),
    (1, 303.15, 2, 220, 22, .35, 'sine'),
    (1, 313.15, 0, 470, 4.7, .75, 'short-burst'),
    (4, 303.15, 1, 0, 22, .5, 'short-burst'),
    (4, 313.15, 2, 220, 22, .75, 'multi'),
    (4, 323.15, 0, 100, 4.7, .35, 'short-burst'),
)
COLUMNS = ['out', 'vc', 'vb', 've', 'veb', 'vcb', 'ib', 'ic', 'c1', 'c2', 'c3', 'vbint', 'veint', 'vcint', 'pickup_cp', 'pickup_tone', 'pickup_cable', 'il']
DURATION = .012
FREQUENCY = 1000


def trace(probe, fs, case, model=2, r2=0, volume=.6, frequency=FREQUENCY, duration=DURATION, beta=0, mechanism=None):
    idx, temp, source, bypass, cap, amp, wave = case
    cmd = [str(probe), 'trace', fs, idx, model, temp, source, bypass, cap, amp, frequency, wave, duration, r2, volume, beta]
    if mechanism is not None:
        cmd.append(mechanism)
    return np.genfromtxt(io.BytesIO(subprocess.check_output(list(map(str, cmd)))), delimiter=',', names=True)


def netlist(g, case, fs, factor, tolerance):
    _, temp, source, bypass, cap, amp, wave = case
    sine = f'sin(2*pi*{FREQUENCY}*time)'
    expr = f'{amp}*{sine}'
    if wave == 'multi':
        expr = f'{amp/2}*({sine}+sin(2*pi*{FREQUENCY+200}*time))'
    if wave == 'short-burst':
        expr = f'(time<0.004?{expr}:0)'
    pickup = 'Rin src input 1000'
    if source:
        resistance, inductance, parasitic, pot, tonecap = ((5800, 2.2, 100, 250000, 47) if source == 1
                                                          else (8000, 4.5, 120, 500000, 22))
        fraction = (10**(2*(.6-1))-.01)/.99
        pickup = f'''Rp src coil {resistance}
Lp coil hot {inductance}
Cp hot 0 {parasitic}p
Rupper hot input {pot*(1-fraction):.17g}
Rlower input 0 {pot*fraction:.17g}
Rtone hot tc {pot*.5}
Ctone tc 0 {tonecap}n
Ccable input 0 470p'''
    bypass_net = f'Rbypass emit bypass {bypass}\nC2 bypass 0 47u' if bypass else 'C2 emit 0 47u'
    junction_caps = '\n'.join(f'{key} {node} bi {g[key]}' for key, node in [('Ceb','ei'), ('Ccb','ci')]
                              if float(g[key]) > 0)
    return f'''M101B independent nonlinear thermal transient
.param pi={np.pi:.17g}
.param tk={temp:.17g} tr=296.45 kb={1.380649e-23/1.602176634e-19:.17g}
.param logscale={{3*ln(tk/tr)+0.66/kb*(1/tr-1/tk)}}
.param vt={g['Vt']}*tk/tr
.param iss={g['Is']}*exp(logscale)
.param ise={g['Ise']}*exp(logscale/{g['Ne']})
.param isc={g['Isc']}*exp(logscale/{g['Nc']})
Bexc src 0 V={{{expr}}}
{pickup}
Vcc rail 0 -9
C1 input base {cap}n
R1 base rail 470k
R2 base 0 68k
R3 emit 0 3.9k
{bypass_net}
Rpot coll rail 10k
C3 coll output 10n
R4 output 0 1meg
.func If(v) {{iss*(exp(v/({g['Nf']}*vt))-1)}}
.func Ir(v) {{iss*(exp(v/({g['Nr']}*vt))-1)}}
.func Ibe(v) {{If(v)/{g['betaF']}+ise*(exp(v/({g['Ne']}*vt))-1)}}
.func Ibc(v) {{Ir(v)/{g['betaR']}+isc*(exp(v/({g['Nc']}*vt))-1)}}
.func Icc(a,b) {{(1-a/{g['Var']}-b/{g['Vaf']})*2/(1+sqrt(1+4*(If(a)/{g['Ikf']}+Ir(b)/{g['Ikr']})))*(If(a)-Ir(b))}}
Btransport ei ci I={{Icc(v(ei,bi),v(ci,bi))}}
Bemitter ei bi I={{Ibe(v(ei,bi))}}
Bcollector ci bi I={{Ibc(v(ci,bi))}}
Bib ib 0 V={{Ibe(v(ei,bi))+Ibc(v(ci,bi))}}
Bic ic 0 V={{Icc(v(ei,bi),v(ci,bi))-Ibc(v(ci,bi))}}
Rb base bi {g['Rb']}
Re emit ei {g['Re']}
Rc coll ci {g['Rc']}
{junction_caps}
.options method=trap maxord=2 reltol={tolerance} abstol=1e-13 vntol=1e-10
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
tran {1/fs:.17g} {DURATION} 0 {1/fs/factor:.17g}
wrdata reference.dat v(output) v(coll) v(base) v(emit) v(ei,bi) v(ci,bi) v(ib) v(ic) v(input,base) v({'bypass' if bypass else 'emit'}) v(coll,output) v(bi) v(ei) v(ci) {'v(hot) v(tc) v(input) i(Lp)' if source else 'v(output) v(output) v(output) v(output)'}
quit
.endc
.end
'''


def metrics(error):
    return {'max': np.max(abs(error), axis=0).tolist(), 'rms': np.sqrt(np.mean(error**2, axis=0)).tolist()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ngspice', type=Path, required=True)
    ap.add_argument('--probe', type=Path, required=True)
    ap.add_argument('--lab', type=Path, required=True)
    a = ap.parse_args()
    scratch = ROOT / 'build/m101-transient-qualified'
    fixture = ROOT / 'tests/spice/m101/transient'
    fixture.mkdir(parents=True, exist_ok=True)
    fs = 192000
    def measure(case):
        idx, temp, source, _, _, _, wave = case
        tag = f'p{idx}-{temp:.2f}k-s{source}'
        work = scratch / tag
        work.mkdir(parents=True, exist_ok=True)
        model = next(csv.DictReader(io.StringIO(subprocess.check_output(
            [str(a.probe.resolve()), 'm91-model', str(idx)], text=True))))
        native = trace(a.lab.resolve(), fs, case)
        native2 = trace(a.lab.resolve(), 2*fs, case)
        samples = np.column_stack([native[k] for k in COLUMNS])
        samples2 = np.column_stack([native2[k][::2] for k in COLUMNS])
        refs = []
        time = native['t']
        for factor, tol in [(3, '1e-7'), (12, '1e-9')]:
            path = work / f'{tag}-{factor}.cir'
            path.write_text(netlist(model, case, fs, factor, tol))
            if factor == 12:
                (fixture / f'{tag}.cir').write_bytes(path.read_bytes())
            reference = work / 'reference.dat'
            reference.unlink(missing_ok=True)
            run = subprocess.run([str(a.ngspice.resolve()), '-b', str(path)], cwd=work,
                                 capture_output=True, text=True, timeout=240)
            (work / f'{tag}-{factor}.log').write_text(run.stdout + run.stderr)
            run.check_returncode()
            raw = np.loadtxt(reference, skiprows=1)
            assert raw[-1, 0] >= DURATION - 1e-12 and np.isfinite(raw).all()
            refs.append(np.column_stack([np.interp(time, raw[:, 0], raw[:, col]) for col in range(1, len(COLUMNS)+1)]))
        error = samples - refs[-1]
        window = np.hanning(len(time))
        fft = np.fft.rfft(window*error[:, 0])
        target_fft = np.fft.rfft(window*refs[-1][:, 0])
        row = dict(case=list(case), fixture=tag, solver_failures=int((1-native['converged']).sum()),
                   standard_vs_refined=metrics(error),
                   doubled_vs_refined=metrics(samples2-refs[-1]),
                   reference_refinement=metrics(refs[0]-refs[-1]),
                   spectral_error_relative=float(np.linalg.norm(fft)/np.linalg.norm(target_fft)),
                   dc_error=(samples[0]-refs[-1][0]).tolist(),
                   recovery=metrics(error[time >= .004]) if wave == 'short-burst' else None)
        if not source:
            for field in ('standard_vs_refined', 'doubled_vs_refined', 'reference_refinement', 'recovery'):
                if row[field] is not None:
                    row[field]['max'][-4:] = row[field]['rms'][-4:] = [None] * 4
            row['dc_error'][-4:] = [None] * 4
        print(tag, row['standard_vs_refined']['max'][0], 'V, 2x', row['doubled_vs_refined']['max'][0], flush=True)
        return row

    with ThreadPoolExecutor(max_workers=3) as pool:
        rows = list(pool.map(measure, CASES))
    version = subprocess.check_output([str(a.ngspice.resolve()), '--version'], text=True, timeout=30)
    (OUT / 'spice_transient.json').write_text(json.dumps({
        'internal_rate_hz': fs, 'columns': COLUMNS, 'frequency_hz': FREQUENCY,
        'duration_s': DURATION, 'burst_stop_s': .004,
        'reference_max_step_divisors': [3, 12], 'reference_relative_tolerances': [1e-7, 1e-9],
        'ngspice': version.strip(), 'cases': rows}, indent=2) + '\n')
    if any(r['solver_failures'] for r in rows):
        raise SystemExit('Native solver reported failed samples; see metrics')


if __name__ == '__main__':
    main()
