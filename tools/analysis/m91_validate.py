"""Matched-trajectory independent GP/SPICE qualification; never edits M9 artifacts."""
import argparse, io, json, subprocess, gzip, time
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/m91'
NET = ROOT / 'tests/spice/m91'


def default_probe():
    for relative in ['build/m9-probe.exe', 'build/m9-probe', 'build-rel/m9-probe', 'build/Release/m9-probe.exe']:
        path = ROOT / relative
        if path.is_file():
            return str(path)
    return str(ROOT / 'build/m9-probe')


def physical_metrics(values, passive):
    result = values.tolist()
    if not passive:
        result[3:] = [None, None]  # no pickup inductor in Legacy
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ngspice', required=True)
    ap.add_argument('--probe', default=default_probe())
    ap.add_argument('--quick', action='store_true')
    ap.add_argument('--reuse', action='store_true', help='Reuse retained aligned reference arrays; regenerate native comparisons')
    a = ap.parse_args()
    OUT.mkdir(exist_ok=True)
    NET.mkdir(exist_ok=True)
    scratch = ROOT / 'build/m91-spice'
    scratch.mkdir(exist_ok=True)
    fs = 384000.
    dt = 1 / fs
    rows, convergence = [], []
    (OUT / 'ngspice-version.txt').write_text(subprocess.check_output([a.ngspice, '--version'], text=True))
    for passive in [0, 1]:
        for amp in ([.1] if a.quick else [.01, .1, .35]):
            for trajectory in ['instant', 'slew']:
                tag = f'p{passive}-a{amp}-{trajectory}'
                base = (ROOT / 'tests/spice/m9/passive-guitar-rangemaster-gp.cir').read_text()
                if not passive:
                    start, end = base.index('Rp src'), base.index('Vcc rail')
                    base = base[:start] + 'Rin src input 1000\n' + base[end:]
                base = base.replace('SIN(0 .1 500)', f'SIN(0 {amp} 500)')
                resistance = f'(time<{.01-dt:.17g}?47:470)'
                if trajectory == 'slew':
                    resistance = '470'
                    for i in reversed(range(15)):
                        val = min(470, 47 + 30*i)
                        boundary = .01-dt+i*.001
                        resistance = f'(time<{boundary:.17g}?{val}:{resistance})'
                base = base.replace('Rbypass emit bypass 47', f'Bres emit bypass I={{v(emit,bypass)/{resistance}}}')
                base = base[:base.index('.options')]
                refs = []
                for method, divisor, tol in [('trap', 8, '1e-8'), ('trap', 32, '1e-9'), ('gear', 32, '1e-9')]:
                    name = f'{tag}-{method}-{divisor}'
                    probes = 'i(Lp) v(coil,hot)' if passive else 'v(output) v(output)'
                    saved_nodes = 'v(coil) v(hot) i(Lp)' if passive else ''
                    net = base + f'''.save v(output) v(bypass) @c2[i] {saved_nodes}
.options savecurrents method={method} maxord=2 reltol={tol} abstol=1e-14 vntol=1e-10
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
tran {dt:.17g} .04 0 {dt/divisor:.17g}
wrdata reference.dat v(output) v(bypass) @c2[i] {probes}
quit
.endc
.end
'''
                    path = NET / (name + '.cir')
                    path.write_text(net)
                    cached = OUT / (name + '-reference.csv.gz')
                    t = np.arange(int(fs*.04))/fs
                    if a.reuse and cached.exists():
                        with gzip.open(cached, 'rt') as f:
                            saved = np.loadtxt(f, delimiter=',', skiprows=1)
                        np.testing.assert_allclose(saved[:, 0], t, atol=1e-15, rtol=0)
                        ref = saved[:, 1:]
                    else:
                        run = subprocess.run([a.ngspice, '-b', str(path)], cwd=scratch, text=True, capture_output=True, timeout=1200)
                        (OUT / (name + '.log')).write_text(run.stdout + run.stderr)
                        run.check_returncode()
                        raw = np.loadtxt(scratch / 'reference.dat', skiprows=1)
                        assert np.isfinite(raw).all()
                        ref = np.column_stack([np.interp(t, raw[:, 0], raw[:, i]) for i in range(1, 6)])
                        with gzip.open(cached, 'wt') as f:
                            np.savetxt(f, np.column_stack([t, ref]), delimiter=',', header='t,out,vc2,ic2,il,vl')
                    assert ref.shape == (len(t), 5) and np.isfinite(ref).all()
                    refs.append(ref)
                convergence.append(dict(case=tag, trap_step_max_v=float(np.max(abs(refs[0][:, 0]-refs[1][:, 0]))), gear_trap_max_v=float(np.max(abs(refs[2][:, 0]-refs[1][:, 0])))))
                ref = refs[1]
                for length, theta in [(0, 1), (1, 1), (2, 1), (4, 1), (8, 1), (16, 1), (8, .55)]:
                    tic = time.perf_counter()
                    data = subprocess.check_output([a.probe, 'm91', str(length), str(theta), str(fs), str(passive), str(amp), trajectory, 'sine'], text=True)
                    elapsed = time.perf_counter()-tic
                    q = np.genfromtxt(io.StringIO(data), delimiter=',', names=True)
                    actual = np.column_stack([q[k] for k in ['out', 'vc2', 'ic2', 'il', 'vl']])
                    assert np.isfinite(actual).all()
                    err = actual-ref
                    windows = {}
                    for name, lo, hi in [('before', 0, .01-dt), ('event', .01-dt, .0103), ('recovery', .0103, .025), ('settled', .025, .04)]:
                        mask = (t >= lo) & (t < hi)
                        e, r = err[mask], ref[mask]
                        windows[name] = dict(max_error=physical_metrics(np.max(abs(e), axis=0),passive), rms_error=physical_metrics(np.sqrt(np.mean(e*e, axis=0)),passive), relative_output_rms=float(np.linalg.norm(e[:, 0])/max(1e-20, np.linalg.norm(r[:, 0]))), dc_error_v=float(np.mean(e[:, 0])), residual_energy_v2s=float(np.sum(e[:, 0]**2)/fs))
                    event = (t >= .01-dt) & (t < .0103)
                    e = err[event, 0]
                    freq = np.fft.rfftfreq(len(e), dt)
                    fft = np.fft.rfft(e*np.hanning(len(e)))
                    rows.append(dict(case=tag, length=length, theta=theta, inductor_qualified=bool(passive), windows=windows, hf_residual_energy=float(np.sum(abs(fft[freq > 20000])**2)/len(e)**2), solver_failures=int(np.sum(q['converged'] == 0)), max_solver_residual=float(max(q['residual'])), wall_seconds_including_csv=elapsed))
                    with gzip.open(OUT / f'{tag}-n{length}-theta{theta}.csv.gz', 'wt') as f:
                        f.write(','.join('solver_residual' if k=='residual' else k for k in q.dtype.names)+',ref_out,residual\n')
                        np.savetxt(f, np.column_stack([q[k] for k in q.dtype.names]+[ref[:, 0], err[:, 0]]), delimiter=',')
                    print(tag, length, theta, windows['event']['max_error'][0], flush=True)
                (OUT / 'validation-progress.json').write_text(json.dumps(dict(complete=False, reference_convergence=convergence, results=rows), indent=2))
    (OUT / 'validation.json').write_text(json.dumps(dict(columns=['output_V', 'C2_V', 'C2_A', 'L_A', 'L_V'], scope='Independent behavioral GP, OC44 #2, M9 terminal resistances and constant caps. Event at previous sample timestamp. Physical domain before decimation. Legacy L columns are placeholders, not qualified.', reference_convergence=convergence, results=rows), indent=2))
    assert all(r['solver_failures'] == 0 for r in rows), 'Native solver failure in qualified fixture'
    assert all(c['trap_step_max_v'] < .005 and c['gear_trap_max_v'] < .005 for c in convergence), 'Reference refinement exceeds 5 mV qualification bound'
    (OUT / 'validation-progress.json').write_text(json.dumps(dict(complete=True,final='validation.json',trajectories=len(convergence),candidate_results=len(rows)),indent=2))



if __name__ == '__main__':
    main()
