"""Build the web chart data from the retained M10.1B measurements."""
from collections import defaultdict
import csv
import gzip
import json
import math
from pathlib import Path

from m101_spice_transient import OUT, ROOT

plots = []


def add(title, x_label, y_label, fixture, groups):
    plots.append(dict(title=title, xLabel=x_label, yLabel=y_label, fixture=fixture,
                      series=[dict(label=label, points=sorted(points)) for label, points in groups.items()]))


def celsius(t):
    return round(float(t) - 273.15, 8)


def read_csv(filename):
    with (OUT / filename).open(newline='') as f:
        return list(csv.DictReader(f))


def selected(profile):
    return profile in ['oc44-01', 'oc44-02', 'oc44-03', 'ac128-01']


drift = defaultdict(list)
for v in read_csv('dc_t2_uncompensated.csv'):
    if v['valid'] == '1' and selected(v['profile']):
        drift[v['profile']].append([celsius(v['temperature_k']), float(v['vc'])])
add('Bias Drift', 'Junction temperature (°C)', 'Collector voltage (V)',
    'T2 defaults, GP-AC, Legacy, 68 kΩ, 9 V, 4.7 nF, Character 0 Ω; settled DC.', drift)

leakage, beta = defaultdict(list), defaultdict(list)
with gzip.open(OUT / 'transistor-curves.csv.gz', 'rt') as f:
    for v in csv.DictReader(f):
        if v['valid'] != '1' or float(v['leakage_activation_ev']) != .66:
            continue
        profile = v['profile']
        if profile in ['oc44-02', 'ac128-01'] and v['test'] in ['ICBO','ICEO']:
            reverse = -float(v['vcb']) if v['test'] == 'ICBO' else float(v['vec'])
            if abs(reverse - 5) < 1e-8:
                leakage[f"{profile} {v['test']}"].append([celsius(v['temperature_k']), math.log10(abs(float(v['ic'])))])
        if profile in ['oc44-02', 'ac128-01'] and v['test'] == 'transfer' and v['beta'] and float(v['ib']) > 1e-9:
            t = celsius(v['temperature_k'])
            ic = float(v['ic'])
            if t in [10., 23.3, 40.] and 0 < ic <= .004:
                beta[f'{profile} {t:g} °C'].append([ic*1e3,float(v['beta'])])
add('Thermal Leakage Curves', 'Junction temperature (°C)', 'log₁₀ |Ic / A|',
    'T2 defaults at 5 V intrinsic reverse bias. ICBO emitter open, ICEO base open.', leakage)
add('Effective Beta', 'Collector current (mA)', 'Ic / Ib',
    'T2 defaults, intrinsic Vec = 5 V, forward Ib > 1 nA, Ic ≤ 4 mA.', beta)

harmonics, character = defaultdict(list), defaultdict(list)
for r in json.loads((OUT / 'thermal-distortion.json').read_text())['cases']:
    if r['group'] == 'amplitude' and r['amplitude_V'] == .35:
        for h in [2, 3, 5, 7]:
            harmonics[f'H{h}'].append([celsius(r['temperature_K']), 20*math.log10(r['harmonic_V'][h-1]/r['fundamental_V'])])
    if r['group'] == 'character' and r['amplitude_V'] == .35 and r['stimulus'] == 'sine':
        character[f"{r['character_ohm']} Ω"].append([celsius(r['temperature_K']), r['gain_dB']])
add('Harmonic Evolution', 'Junction temperature (°C)', 'Harmonic level (dBc)',
    'OC44 #2, T2 defaults, Legacy, 4.7 nF, Character 0 Ω, 350 mV peak at 1 kHz.', harmonics)
add('Temperature & Character', 'Junction temperature (°C)', 'Fundamental gain (dB)',
    'OC44 #2, T2 defaults, Legacy, 4.7 nF, 350 mV peak at 1 kHz.', character)

r2, reachable = defaultdict(list), defaultdict(list)
for r in read_csv('rebias-sweep.csv'):
    if r['source'] != '0' or r['character_ohm'] != '0' or r['condition'] != 'C':
        continue
    temperature = celsius(r['temperature_k'])
    found = r['status'] == '0'
    if found:
        r2[r['profile']].append([temperature, float(r['r2'])/1000])
    reachable[r['profile']].append([temperature, int(found)])
add('Rebias Resistance', 'Junction temperature (°C)', 'Effective R2 (kΩ)',
    'T2 defaults, Legacy GP-AC, Character 0 Ω. Roots recover each profile’s reference Vc; search domain 30–100 kΩ.', r2)
add('Reference Bias Reachability', 'Junction temperature (°C)', 'Root validated (0/1)',
    'T2 defaults, Legacy GP-AC, Character 0 Ω, 30–100 kΩ. Zero records an unresolved or rejected candidate.', reachable)

domain = defaultdict(list)
for r in read_csv('rebias-domain.csv'):
    if r['converged'] == '1':
        domain[(r['profile'], celsius(r['temperature_k']))].append(float(r['vc']))
envelopes = defaultdict(list)
for (profile, t), values in domain.items():
    envelopes[f'{profile} minimum Vc'].append([t, min(values)])
    envelopes[f'{profile} maximum Vc'].append([t, max(values)])
add('Sampled Collector Bias Range', 'Junction temperature (°C)', 'Collector voltage (V)',
    'T2 defaults, Legacy GP-AC, Character 0 Ω. Extrema over 65 R2 samples from 30 to 100 kΩ.', envelopes)

(ROOT / 'web/src/state/m101Measured.json').write_text(json.dumps(plots, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')
