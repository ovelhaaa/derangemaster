"""Independent behavioral-GP DC comparison; no native thermal parameters exported.

Usage: python tools/analysis/m101_spice_dc.py --ngspice PATH --probe PATH
Run m101-dc-sweep first and redirect it to artifacts/m101/dc_t2_uncompensated.csv.
"""
import argparse
import csv
import io
import json
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/m101'
NET = ROOT / 'tests/spice/m101'
ap = argparse.ArgumentParser()
ap.add_argument('--ngspice', required=True)
ap.add_argument('--probe', required=True)
args = ap.parse_args()
spice = str(Path(args.ngspice).resolve())
probe = str(Path(args.probe).resolve())
NET.mkdir(parents=True, exist_ok=True)
work = ROOT / 'build/m101-spice'
work.mkdir(parents=True, exist_ok=True)
with (OUT / 'dc_t2_uncompensated.csv').open(encoding='utf-8-sig', newline='') as f:
    native = list(csv.DictReader(f))
results = []
for index, name in [(0, 'oc44-01'), (1, 'oc44-02'), (4, 'ac128-01')]:
    profile = next(csv.DictReader(io.StringIO(subprocess.check_output(
        [probe, 'm91-model', str(index)], text=True))))
    for temp in (283.15, 296.45, 313.15, 323.15):
        row = next(r for r in native if r['profile'] == name and abs(float(r['temperature_k']) - temp) < 1e-7)
        if row['valid'] != '1':
            raise RuntimeError(f'native point rejected: {name}, {temp}')
        g = profile
        # Model temperature is explicitly calculated here; do not set ngspice TEMP
        # or use any effective parameters exported by the native transformer.
        net = f'''M101 independently transformed behavioral GP DC
.param tk={temp:.17g} tr=296.45 kb={1.380649e-23/1.602176634e-19:.17g}
.param logscale={{3*ln(tk/tr)+0.66/kb*(1/tr-1/tk)}}
.param vt={g['Vt']}*tk/tr
.param iss={g['Is']}*exp(logscale)
.param ise={g['Ise']}*exp(logscale/{g['Ne']})
.param isc={g['Isc']}*exp(logscale/{g['Nc']})
Vcc rail 0 -9
R1 base rail 470k
R2 base 0 68k
R3 emit 0 3.9k
Rpot coll rail 10k
.func If(v) {{iss*(exp(v/({g['Nf']}*vt))-1)}}
.func Ir(v) {{iss*(exp(v/({g['Nr']}*vt))-1)}}
.func Ibe(v) {{If(v)/{g['betaF']}+ise*(exp(v/({g['Ne']}*vt))-1)}}
.func Ibc(v) {{Ir(v)/{g['betaR']}+isc*(exp(v/({g['Nc']}*vt))-1)}}
.func Icc(a,b) {{(1-a/{g['Var']}-b/{g['Vaf']})*2/(1+sqrt(1+4*(If(a)/{g['Ikf']}+Ir(b)/{g['Ikr']})))*(If(a)-Ir(b))}}
Btransport ei ci I={{Icc(v(ei,bi),v(ci,bi))}}
Bemitter ei bi I={{Ibe(v(ei,bi))}}
Bcollector ci bi I={{Ibc(v(ci,bi))}}
Rb base bi {g['Rb']}
Re emit ei {g['Re']}
Rc coll ci {g['Rc']}
.options reltol=1e-9 abstol=1e-13 vntol=1e-10
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
op
wrdata dc.dat v(base) v(emit) v(coll) v(ei,bi) v(ci,bi)
quit
.endc
.end
'''
        tag = f'{name}-{temp:.2f}K'
        path = NET / (tag + '.cir')
        path.write_text(net, encoding='utf-8')
        output = work / 'dc.dat'
        output.unlink(missing_ok=True)
        run = subprocess.run([spice, '-b', str(path)], cwd=work, capture_output=True, text=True, timeout=60)
        (OUT / (tag + '.log')).write_text(run.stdout + run.stderr, encoding='utf-8')
        if run.returncode or not output.exists():
            raise RuntimeError(f'ngspice failed for {tag}: {run.stdout} {run.stderr}')
        lines = output.read_text().splitlines()
        vals = [float(x) for x in lines[-1].split()][1:]
        actual = [float(row[k]) for k in ('vb', 've', 'vc', 'veb', 'vcb')]
        if len(vals) != 5 or not all(math.isfinite(v) for v in vals):
            raise RuntimeError(f'invalid output for {tag}: {lines[-1]}')
        errors = [a-b for a, b in zip(actual, vals)]
        # This is intentionally a second, different model. Its built-in
        # temperature scaling runs once, from the nominal values. We report
        # differences without requiring equality to the behavioral equations.
        standard = f'''M101 standard ngspice PNP comparison
.temp {temp-273.15:.17g}
Vcc rail 0 -9
R1 base rail 470k
R2 base 0 68k
R3 emit 0 3.9k
Rpot coll rail 10k
Q1 coll base emit germanium
.model germanium PNP (IS={g['Is']} BF={g['betaF']} BR={g['betaR']}
+ NF={g['Nf']} NR={g['Nr']} VAF={g['Vaf']} VAR={g['Var']}
+ IKF={g['Ikf']} IKR={g['Ikr']} ISE={g['Ise']} ISC={g['Isc']}
+ NE={g['Ne']} NC={g['Nc']} RB={g['Rb']} RE={g['Re']} RC={g['Rc']}
+ TNOM=23.3 EG=0.66 XTI=3 XTB=0)
.options reltol=1e-9 abstol=1e-13 vntol=1e-10
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
op
wrdata dc.dat v(base) v(emit) v(coll)
quit
.endc
.end
'''
        standard_path = NET / (tag + '-standard.cir')
        standard_path.write_text(standard, encoding='utf-8')
        output.unlink(missing_ok=True)
        run_standard = subprocess.run([spice, '-b', str(standard_path)], cwd=work,
                                      capture_output=True, text=True, timeout=60)
        (OUT / (tag + '-standard.log')).write_text(run_standard.stdout + run_standard.stderr, encoding='utf-8')
        if run_standard.returncode or not output.exists():
            raise RuntimeError(f'standard ngspice failed for {tag}: {run_standard.stdout} {run_standard.stderr}')
        standard_values = [float(x) for x in output.read_text().splitlines()[-1].split()][1:]
        if len(standard_values) != 3 or not all(math.isfinite(v) for v in standard_values):
            raise RuntimeError(f'invalid standard BJT output for {tag}')
        results.append(dict(profile=name, temperature_k=temp, native_v=actual,
                            spice_v=vals, error_v=errors, max_abs_error_v=max(map(abs, errors)),
                            standard_bjt_external_v=standard_values,
                            native_minus_standard_v=[a-b for a, b in zip(actual[:3], standard_values)]))
        print(tag, 'max error V', results[-1]['max_abs_error_v'], flush=True)
report = dict(scope='Behavioral GP DC with independent thermal expression and SPICE circuit solve; nominal parameters from catalog probe. Standard PNP is a separate non-identical model using TNOM=23.3 C and built-in temperature handling. Not hardware validation.',
              columns=['vb', 've', 'vc', 'veb', 'vcb'], results=results)
(OUT / 'spice_dc_validation.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
if any(r['max_abs_error_v'] > 1e-4 for r in results):
    raise SystemExit('DC comparison exceeded 100 µV')
