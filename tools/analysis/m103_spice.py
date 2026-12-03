"""Drive the independent behavioral and conventional ngspice references."""
import argparse
import csv
import gzip
import io
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np

from m101_spice_transient import DURATION, netlist
from m102_spice import circuit_branch

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/m103'
NETS = ROOT / 'tests/spice/m103'
RATE = 192000
REF_K = 296.45
# profile, temperature, source, Character, Range, peak, shape, J, S, TF, TR
CASES = [
    (1, 313.15, 0, 470, 4.7, .75, 'short-burst', j, s, 10e-9, 300e-9)
    for j in (0, 3) for s in (0, 1, 2, 3)
] + [
    (0, REF_K, 1, 220, 22, .35, 'multi', 3, 3, 30e-9, 300e-9),
    (1, REF_K, 0, 0, 4.7, .01, 'sine', 3, 3, 10e-9, 300e-9),
    (4, 313.15, 2, 220, 22, .35, 'multi', 3, 3, 100e-9, 300e-9),
    (4, REF_K, 1, 0, 22, .5, 'short-burst', 0, 3, 100e-9, 300e-9),
]


def model(probe, index):
    return next(csv.DictReader(io.StringIO(subprocess.check_output(
        [str(probe), 'm91-model', str(index)], text=True))))


def native(lab, case, rate=RATE, freq=1000, duration=DURATION, anchor=0, volume=.6, grading=1/3, capacitances=(), r2=0):
    profile, temp, source, character, cap, amp, wave, j, s, tf, tr = case
    args = [lab, 'storage-trace', rate, profile, 0 if temp == REF_K else 2, temp,
            source, character, cap, amp, freq, wave, duration, r2, volume, 0,
            j, grading, .25, .5, s, anchor, tf, tr, *capacitances]
    return np.genfromtxt(io.BytesIO(subprocess.check_output(list(map(str, args)))), delimiter=',', names=True)


def charge_reference(g, tf, tr):
    return f"""
.func invqb(a,b) {{(1-a/{g['Var']}-b/{g['Vaf']})*2/(1+sqrt(1+4*(If(a)/{g['Ikf']}+Ir(b)/{g['Ikr']})))}}
Bqf qf 0 V={{{tf*1e12:.17g}*If(v(ei,bi))*(v(ei,bi)>0 ? (invqb(v(ei,bi),v(ci,bi))) : 1)}}
Bqr qr 0 V={{{tr*1e12:.17g}*Ir(v(ci,bi))}}
Vsf qf nf 0
Vsr qr nr 0
Csf nf 0 1p
Csr nr 0 1p
Ff ei bi Vsf 1
Fr ci bi Vsr 1
"""


def standard_bjt(g, temperature, tf, tr, j):
    vt = float(g['Vt'])*temperature/REF_K
    scaling = 3*np.log(temperature/REF_K) + .66/(1.380649e-23/1.602176634e-19)*(1/REF_K-1/temperature)
    # Hold ngspice at a fixed TNOM. Map the laboratory T2 law explicitly.
    emission = vt/(1.380649e-23/1.602176634e-19*300.15)
    return f"""
Qreference ci bi ei standard
.model standard PNP (IS={float(g['Is'])*np.exp(scaling):.17g} BF={g['betaF']} BR={g['betaR']}
+ NF={float(g['Nf'])*emission:.17g} NR={float(g['Nr'])*emission:.17g}
+ ISE={float(g['Ise'])*np.exp(scaling/float(g['Ne'])):.17g} NE={float(g['Ne'])*emission:.17g}
+ ISC={float(g['Isc'])*np.exp(scaling/float(g['Nc'])):.17g} NC={float(g['Nc'])*emission:.17g}
+ VAF={g['Vaf']} VAR={g['Var']} IKF={g['Ikf']} IKR={g['Ikr']} TNOM=27
+ RB=0 RE=0 RC=0
+ CJE={float(g['Ceb']) if j & 1 else 0} CJC={float(g['Ccb']) if j & 2 else 0}
+ VJE=.25 VJC=.25 MJE=.3333333333333333 MJC=.3333333333333333 FC=.5 XCJC=1
+ TF={tf:.17g} TR={tr:.17g} XTF=0 PTF=0)
""".strip()


def deck(g, case, divisor, conventional):
    *circuit, j, s, tf, tr = case
    tf, tr = tf if s & 1 else 0, tr if s & 2 else 0
    text = netlist(g, circuit, RATE, divisor, '1e-6' if divisor == 3 else '1e-7')
    text = text.replace('abstol=1e-13 vntol=1e-10', 'abstol=1e-12 vntol=2e-8 temp=27')
    for k, (tag, node) in enumerate([('EB', 'ei'), ('CB', 'ci')]):
        cap = float(g['C' + tag.lower()])
        if cap > 0 and j & (1 << k):
            original = f'C{tag.lower()} {node} bi {g["C"+tag.lower()]}'
            branch, _ = circuit_branch(tag, node, cap, True)
            text = text.replace(original, '' if conventional else branch)
    if not conventional:
        return text.replace('.options', charge_reference(g, tf, tr) + '\n.options').replace(
            '\nquit', ' v(qf) v(qr) i(Vsf) i(Vsr)\nquit')
    text = '\n'.join(line for line in text.splitlines()
                     if not line.startswith(('Btransport ', 'Bemitter ', 'Bcollector ', 'Bib ', 'Bic ')))
    return text.replace('.options', standard_bjt(g, circuit[1], tf, tr, j) + '\n.options').replace(
        'v(ib) v(ic)', 'v(output) v(output)') + '\n'


def run(executable, directory, text, label):
    path = directory / 'model.cir'
    path.write_text(text)
    data = directory / 'reference.dat'
    data.unlink(missing_ok=True)
    result = subprocess.run([str(executable), '-b', path.name], cwd=directory, text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
    (directory / f'{label}.log').write_text(result.stdout)
    if result.returncode:
        raise RuntimeError(f'{label}: {result.stdout}')
    result = np.loadtxt(data, skiprows=1)
    assert np.isfinite(result).all(), label
    return result


def peak(x):
    return float(np.max(abs(x)))


def isolated(spice, directory, g):
    data = []
    def charge(eb, cb, tf, tr):
        gf, gr = (float(g['Is'])*np.expm1(v/(float(g[n])*float(g['Vt'])))
                  for v, n in ((eb, 'Nf'), (cb, 'Nr')))
        q2 = gf/float(g['Ikf']) + gr/float(g['Ikr'])
        factor = (1-eb/float(g['Var'])-cb/float(g['Vaf'])) * 2/(1+np.sqrt(1+4*q2))
        return np.array([tf*gf*(factor if eb > 0 else 1), tr*gr])
    for eb, cb in ((-.06, -4), (.10, -4), (.13, .05), (.17, .13)):
        for driven in ('eb', 'cb'):
            for s in (0, 3):
                tf, tr = (30e-9, 300e-9) if s else (0, 0)
                text = f"""Isolated intrinsic PNP
Veb ei 0 {eb} AC {int(driven == 'eb')}
Vcb ci 0 {cb} AC {int(driven == 'cb')}
{standard_bjt(g, REF_K, tf, tr, 0).replace('ci bi ei', 'ci 0 ei')}
.options temp=27
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
ac dec 30 1k 1G
wrdata reference.dat i(Veb) i(Vcb)
quit
.endc
.end
"""
                tag = f'isolated-{eb}-{cb}-{driven}-s{s}'
                (NETS / f'{tag}.cir').write_text(text)
                result = run(spice, directory, text, tag)
                if s == 0:
                    static_admittance = result[0, [2, 4]]
                    continue
                ic = result[:, 3] + 1j*result[:, 4]
                ie = result[:, 1] + 1j*result[:, 2]
                beta = abs(ic/(ie+ic))
                f = result[:, 0]
                e, c = (1e-6, 0) if driven == 'eb' else (0, 1e-6)
                finite_difference = (charge(eb+e, cb+c, tf, tr)-charge(eb-e, cb-c, tf, tr))/(2e-6)
                measured = -(result[0, [2, 4]]-static_admittance)/(2*np.pi*f[0])
                ft = None
                if driven == 'eb' and eb > 0 and cb < 0:
                    crossing = np.flatnonzero((beta[:-1] > 1) & (beta[1:] <= 1))
                    if len(crossing):
                        k = crossing[0]
                        ft = float(np.exp(np.interp(0, np.log(beta[k:k+2][::-1]), np.log(f[k:k+2][::-1]))))
                data.append(dict(eb=eb, cb=cb, driven=driven,
                    charge_pc=(charge(eb, cb, tf, tr)*1e12).tolist(),
                    capacitance_pf=(measured*1e12).tolist(),
                    finite_difference_pf=(finite_difference*1e12).tolist(),
                    capacitance_absolute_error_pf=(abs(measured-finite_difference)*1e12).tolist(),
                    low_frequency_current_gain=float(beta[0]),
                    unity_crossing_hz=ft))
    return data


def isolated_pulse(spice, directory, g):
    case = (1, REF_K, 0, 0, 4.7, .75, 'short-burst', 0, 3, 30e-9, 300e-9)
    # Retain the independently expressed GP conduction equations from the
    # existing thermal reference and replace the topology with a pulse bench.
    gp = '\n'.join(line for line in deck(g, case, 12, False).splitlines()
                   if line.startswith(('.param ', '.func ', 'Btransport ', 'Bemitter ', 'Bcollector ')))
    results = []
    push_off = 7.6e-6
    for s in (0, 1, 2, 3):
        tf, tr = (case[-2] if s & 1 else 0), (case[-1] if s & 2 else 0)
        raw = {}
        for kind, transistor in [('behavioral', gp+'\n'+charge_reference(g, tf, tr)),
                                 ('bjt', standard_bjt(g, REF_K, tf, tr, 0))]:
            name = f'transistor-pulse-s{s}-{kind}'
            probes = ' v(qf) v(qr) i(Vsf) i(Vsr)' if kind == 'behavioral' else ''
            text = f"""M103 isolated intrinsic PNP storage pulse
Vemit ei 0 0
Vrail rail 0 -5
Rload ci rail 1k
Vbase drive 0 PULSE(0 -.34 2u 300n 300n 5u 30u)
Rdrive drive bi 100
Ceb ei bi {g['Ceb']}
Ccb ci bi {g['Ccb']}
{transistor}
.options temp=27 reltol=1e-7 abstol=1e-12 vntol=2e-8 method=trap
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
tran 2n 15u 0 2n
wrdata reference.dat v(ei,bi) v(ci,bi) v(ci) i(Vemit) i(Vrail) i(Vbase){probes}
quit
.endc
.end
"""
            (NETS / f'{name}.cir').write_text(text)
            raw[kind] = run(spice, directory, text, name)
            assert raw[kind][-1, 0] >= 15e-6 - 1e-12, (name, raw[kind][-1, 0])
        behavioral, conventional = raw['behavioral'], raw['bjt']
        windows = {}
        for kind, x in raw.items():
            off_value = x[0, 3]
            plateau = np.interp(6.9e-6, x[:, 0], x[:, 3])
            threshold = off_value+.1*(plateau-off_value)
            exit_times = x[(x[:, 0] >= push_off) & (x[:, 3] <= threshold), 0]
            windows[kind] = dict(time_to_tenth_us=float((exit_times[0]-push_off)*1e6) if len(exit_times) else None,
                peak_terminal_kcl_a=peak(np.sum(x[:, 4:7], axis=1)),
                peak_forward_vcb=float(np.max(x[:, 2])))
        results.append(dict(model=s, **windows,
            peak_collector_voltage_disagreement_v=peak(behavioral[:, 3] -
                np.interp(behavioral[:, 0], conventional[:, 0], conventional[:, 3])),
            peak_diffusion_pc=np.max(abs(behavioral[:, -4:-2]), axis=0).tolist()))
        if s in (0, 3):
            with gzip.GzipFile(OUT / f'transistor-pulse-s{s}.csv.gz', 'wb', mtime=0) as data:
                np.savetxt(data, behavioral, delimiter=',', comments='',
                    header='t,veb,vcb,vc,ie_supply,ic_supply,ib_supply,qf_pc,qr_pc,iqf,iqr')
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ('ngspice', 'probe', 'lab'):
        parser.add_argument('--' + option, type=Path, required=True)
    a = parser.parse_args()
    spice, probe, lab = (p.resolve() for p in (a.ngspice, a.probe, a.lab))
    NETS.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'cases': []}
    with tempfile.TemporaryDirectory(prefix='m103-spice-') as tmp:
        directory = Path(tmp)
        report['isolated'] = isolated(spice, directory, model(probe, 1))
        report['isolated_pulse'] = isolated_pulse(spice, directory, model(probe, 1))
        for idx, case in enumerate(CASES):
            label = f'circuit-{idx:02d}-j{case[7]}-s{case[8]}'
            g = model(probe, case[0])
            refs = {}
            for kind, conventional, divisor in (('coarse', False, 3), ('behavioral', False, 12), ('bjt', True, 12)):
                text = deck(g, case, divisor, conventional)
                if kind != 'coarse':
                    (NETS / f'{label}-{kind}.cir').write_text(text)
                raw = run(spice, directory, text, f'{label}-{kind}')
                assert raw[-1, 0] >= DURATION - 1e-12, (label, kind, raw[-1, 0])
                refs[kind] = raw
            refined = refs['behavioral']
            results = {}
            for rate in (RATE, 2*RATE, 4*RATE):
                signal = native(lab, case, rate)
                target = np.interp(signal['t'], refined[:, 0], refined[:, 1])
                bjt = np.interp(signal['t'], refs['bjt'][:, 0], refs['bjt'][:, 1])
                delta = signal['out'] - target
                dq = lambda q, i: abs(np.diff(signal[q]) - (signal[i][1:]+signal[i][:-1])/(2*rate))
                results[rate] = dict(behavioral_peak_v=peak(delta), behavioral_rms_v=float(np.sqrt(np.mean(delta**2))),
                    behavioral_common_grid_peak_v=peak(delta[::rate//RATE]), bjt_peak_v=peak(signal['out']-bjt),
                    forward_charge_peak_error_c=peak(signal['qf']-np.interp(signal['t'], refined[:,0], refined[:,-4])*1e-12),
                    reverse_charge_peak_error_c=peak(signal['qr']-np.interp(signal['t'], refined[:,0], refined[:,-3])*1e-12),
                    charge_defect_c=[peak(dq('qeb', 'ieb')), peak(dq('qcb', 'icb'))],
                    terminal_kcl_a=peak(signal['ib_total']+signal['ic_total']-signal['ie_total']),
                    peak_condition=peak(signal['jacobian_condition']), failures=int(np.count_nonzero(signal['converged'] == 0)),
                    saturation_samples=int(np.count_nonzero((signal['veb'] > 0) & (signal['vcb'] > 0))))
                if rate == 384000 and idx in (0, 3, 7, 10):
                    columns = ('t', 'in', 'out', 'veb', 'vcb', 'qf', 'qr', 'ieb', 'icb', 'c1', 'c2', 'c3')
                    with gzip.GzipFile(OUT / f'{label}-native.csv.gz', 'wb', mtime=0) as data:
                        np.savetxt(data, np.column_stack([signal[k] for k in columns]), delimiter=',',
                                   header=','.join(columns), comments='')
            coarse = np.interp(refined[:,0], refs['coarse'][:,0], refs['coarse'][:,1])
            bjt = np.interp(refined[:,0], refs['bjt'][:,0], refs['bjt'][:,1])
            report['cases'].append(dict(name=label, case=case, rates=results,
                reference_refinement_peak_v=peak(coarse-refined[:,1]), reference_bjt_behavioral_peak_v=peak(bjt-refined[:,1])))
            print(label, [round(row['behavioral_common_grid_peak_v']*1000, 5) for row in results.values()], flush=True)
    (OUT / 'spice-validation.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')


if __name__ == '__main__':
    main()
