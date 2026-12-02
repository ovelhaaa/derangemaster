"""Reproducible thermal circuit measurements at 192 kHz without oversampling filters."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import json
from pathlib import Path

import numpy as np

from m101_spice_transient import OUT, trace

FS = 192000
REFERENCE = 296.45


def sinusoid(t, values, frequencies):
    local_time = t - t[0]
    measures = np.asarray(frequencies)[:, None] * local_time[None, :] * 2j*np.pi
    window = np.hanning(len(t))
    signal = window * (values - np.average(values, weights=window))
    return 2*np.abs(np.exp(-measures) @ signal) / window.sum()


def case(name, temp, amplitude=.35, frequency=1000, idx=1,
         source=0, character=0, cap=4.7, stimulus='sine', model=2, r2=0, volume=.6, beta=0):
    return dict(group=name, idx=idx, temperature_K=temp, amplitude_V=amplitude, frequency_Hz=frequency,
                stimulus=stimulus, source=source, character_ohm=character, range_nF=cap, model=model,
                R2_ohm=r2 or 68000, volume=volume, beta_exponent=beta)


def qualify(probe, cfg):
    f, stimulus = cfg['frequency_Hz'], cfg['stimulus']
    burst = stimulus == 'burst'
    duration = .14 if burst else max(.055, 13/f+.025)
    rows = trace(probe, FS, (cfg['idx'], cfg['temperature_K'], cfg['source'], cfg['character_ohm'],
                            cfg['range_nF'], cfg['amplitude_V'], stimulus),
                 cfg['model'], cfg['R2_ohm'], cfg['volume'], f, duration, cfg['beta_exponent'], cfg.get('thermal_mechanism'))
    select = ((rows['t'] > .012) & (rows['t'] < .025) if burst
              else rows['t'] > duration-max(9/f, .033))
    q = rows[select]
    harmonics = sinusoid(q['t'], q['out'], np.arange(1, 11)*f)
    waveform = q['out'] - q['out'].mean()
    fundamental = float(harmonics[0])
    peak_pos, peak_neg = waveform.max(), -waveform.min()
    source_fundamental = cfg['amplitude_V'] / (2 if stimulus == 'multi' else 1)
    input_voltage = sinusoid(q['t'], q['input_v'], [f])[0]
    input_current = sinusoid(q['t'], q['input_a'], [f])[0]
    result = dict(cfg, fundamental_V=fundamental, gain_dB=20*np.log10(fundamental/source_fundamental),
                  harmonic_V=harmonics.tolist(), asymmetry=float((peak_pos-peak_neg)/(peak_pos+peak_neg)),
                  collector_Vpp=float(np.ptp(q['vc'])), collector_DC_V=float(q['vc_dc'][0]),
                  collector_dynamic_shift_V=float(q['vc'].mean()-q['vc_dc'][0]),
                  saturated_fraction=float(np.mean((q['veb'] > 0) & (q['vcb'] > 0))),
                  cutoff_proxy_fraction=float(np.mean(abs(q['ic']) < .01*abs(q['ic_dc'][0]))),
                  input_impedance_ohm=float(input_voltage/input_current),
                  pedal_input_transfer_dB=float(20*np.log10(input_voltage/source_fundamental)),
                  solver_failures=int(np.sum(rows['converged'] == 0)), mean_iterations=float(rows['iterations'].mean()))
    if stimulus != 'multi':
        result.update(thd_H2_to_H10=float(np.linalg.norm(harmonics[1:])/fundamental),
                      H5_to_H10_energy_relative=float(np.sum(harmonics[4:]**2)/fundamental**2))
    else:
        freqs = [200, f-200, f+400, 2*f+200]
        products = sinusoid(q['t'], q['out'], freqs)
        result.update(imd_frequency_Hz=freqs, imd_V=products.tolist(),
                      imd_relative=float(np.linalg.norm(products)/fundamental))
    if burst:
        recovery = rows[rows['t'] >= .025]
        opened = np.flatnonzero(abs(recovery['out']) > .01*np.max(abs(q['out'])))
        shifted = np.flatnonzero(abs(recovery['vc']-recovery['vc_dc']) > .001)
        for field, indices in [('recovery_output_1pct', opened), ('recovery_collector_1mV', shifted)]:
            result[field+'_last_exceedance_ms'] = float(1000*(recovery['t'][indices[-1]]-.025)) if len(indices) else 0.0
            result[field+'_right_censored'] = bool(len(indices) and indices[-1] == len(recovery)-1)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--lab', type=Path, required=True)
    parser.add_argument('--mechanisms-only', action='store_true', help='Isolate current-law terms at fixed nominal resistance')
    args = parser.parse_args()
    if args.mechanisms_only:
        rows = []
        for idx in [1, 4]:
            for temp in [283.15, 313.15]:
                for mechanism in ['voltage', 'transport', 'leakage', 'full']:
                    cfg = case('current-law-ablation', temp, idx=idx, model=1 if mechanism == 'voltage' else 2)
                    if mechanism in ['transport', 'leakage']:
                        cfg['thermal_mechanism'] = mechanism
                    result = qualify(args.lab.resolve(), cfg)
                    result['mechanism'] = mechanism
                    rows.append(result)
        (OUT / 'thermal-mechanisms.json').write_text(json.dumps(rows, indent=2, allow_nan=False)+'\n')
        return
    cases = []
    temperatures = [283.15, 293.15, REFERENCE, 303.15, 308.15, 313.15, 323.15]
    amplitudes = [.01, .05, .1, .2, .35, .5, .75]
    frequencies = [82.4, 110, 220, 500, 1000, 2000, 3500]
    cases.extend(case('amplitude', t, a) for t in temperatures for a in amplitudes)
    cases.extend(case('frequency', t, .01, f) for t in [283.15, REFERENCE, 313.15] for f in frequencies)
    for model, beta in [(0,0), (1,0), (2,0), (3,0), (3,5)]:
        for t in [REFERENCE, 283.15, 313.15]:
            cases.append(case('ablation', t, model=model, beta=beta))
    for t in [283.15, REFERENCE, 313.15]:
        for character in [0, 100, 220, 470, 1000]:
            for waveform in ['sine', 'multi']:
                for amp in [.01, .35]:
                    cases.append(case('character', t, amplitude=amp, character=character, stimulus=waveform))
        for source in [0, 1, 2]:
            for cap in [4.7, 10, 22]:
                for amplitude in [.01, .35]:
                    cases.append(case('pickup', t, amplitude, 500, source=source, character=220, cap=cap))
    for t in [REFERENCE, 313.15]:
        for source in [1, 2]:
            for f in [220, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 7000]:
                cases.append(case('pickup-response', t, .01, f, source=source, character=220, cap=22))
            for volume in [.3, .6, 1.0]:
                cases.append(case('cleanup', t, .5, 500, source=source, character=220, cap=22, volume=volume))
    for t in [283.15, REFERENCE, *[273.15+c for c in np.arange(25, 45.1, 2.5)], 323.15]:
        for character in [0, 220, 470]:
            for amp, stimulus in [(.01, 'sine'), (.35, 'sine'), (.75, 'burst')]:
                cases.append(case('ac128', t, amp, idx=4, character=character, stimulus=stimulus))
    with (OUT / 'rebias-sweep.csv').open(newline='') as f:
        data = list(csv.DictReader(f))
    for idx, profile in [(1, 'oc44-02'), (4, 'ac128-01')]:
        for t in [283.15, 303.15, 313.15]:
            for stimulus in ['sine', 'multi', 'burst']:
                cases.append(case('A', REFERENCE, stimulus=stimulus, idx=idx, model=0))
                cases.append(case('B', t, stimulus=stimulus, idx=idx))
                for condition in ['C', 'D']:
                    row = next(r for r in data if r['profile'] == profile and abs(float(r['temperature_k'])-t) < 1e-9
                               and r['source'] == '0' and r['character_ohm'] == '0' and r['condition'] == condition)
                    if row['status'] == '0':
                        cases.append(case(condition, t if condition == 'C' else REFERENCE, stimulus=stimulus,
                                          idx=idx, model=2 if condition == 'C' else 0, r2=float(row['r2'])))
    with ThreadPoolExecutor(max_workers=3) as pool:
        rows = list(pool.map(lambda c: qualify(args.lab.resolve(), c), cases))
    for row in rows:
        if row['group'] in ('amplitude', 'ac128', 'character') and row['stimulus'] == 'sine':
            small = next(x for x in rows if all(x[k] == row[k] for k in
                         ['group','idx','temperature_K','character_ohm','source','stimulus']) and x['amplitude_V'] == .01)
            row['compression_vs_10mV_dB'] = row['gain_dB']-small['gain_dB']
    headroom = []
    for t in temperatures:
        amplitude_rows = [r for r in rows if r['group'] == 'amplitude' and r['temperature_K'] == t]
        crossed = next((r['amplitude_V'] for r in amplitude_rows if r['compression_vs_10mV_dB'] <= -1), None)
        headroom.append({'temperature_K':t, 'first_sampled_amplitude_at_1dB_compression_V':crossed})
    result = dict(internal_rate_Hz=FS, method='Hann demodulation on settled data. Circuit domain volts. Input impedance is the fundamental port V/I magnitude, not a broadband impedance fit.',
                  headroom=headroom, cases=rows)
    (OUT / 'thermal-distortion.json').write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    print(len(rows), 'fixtures,', sum(r['solver_failures'] for r in rows), 'failed samples')


if __name__ == '__main__':
    main()
