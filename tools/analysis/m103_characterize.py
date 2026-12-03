"""Measure matched controls, transit-time sensitivity and the alias split."""
import argparse
from itertools import product
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from scipy.signal import firwin, resample_poly

from m102_characterize import db, diff, measure, phasor
from m103_spice import OUT, REF_K, native


def audio_metrics(data, freq):
    result = measure(data, freq)
    waveform = data['out'][len(data)//2:]
    result['positive_negative_peak_ratio'] = float(max(waveform)/max(abs(min(waveform)), 1e-30))
    result['saturation_samples'] = int(np.count_nonzero((data['veb'] > 0) & (data['vcb'] > 0)))
    return result


def characterize(lab):
    result = {}
    base = (1, REF_K, 0, 0, 4.7, .01, 'sine', 0, 0, 10e-9, 300e-9)
    result['small_signal'] = []
    for source, frequency in product(range(3), (82.4, 220, 1000, 3500, 8000, 12000, 20000)):
        case = (1, REF_K, source, 0, 4.7, .001, 'sine', 0, 0, 10e-9, 300e-9)
        reference = native(lab, case, freq=frequency, duration=max(.024, 5/frequency))
        stored = native(lab, (*case[:8], 3, *case[9:]), freq=frequency, duration=max(.024, 5/frequency))
        result['small_signal'].append(dict(source=source, frequency=frequency,
            reference=audio_metrics(reference, frequency), storage=audio_metrics(stored, frequency),
            delta=diff(reference, stored)))
    result['matched'] = []
    mechanisms = [('Reference', REF_K, 0, 0), ('Thermal', 313.15, 0, 0), ('Depletion', REF_K, 3, 0),
                  ('Diffusion', REF_K, 0, 3), ('Full Junction', REF_K, 3, 3), ('Full Experimental', 313.15, 3, 3)]
    for amp, frequency in product((.01, .35, .75), (220, 1000, 3500)):
        baseline = None
        for name, temperature, j, s in mechanisms:
            case = (1, temperature, 0, 0, 4.7, amp, 'sine', j, s, *base[9:])
            data = native(lab, case, freq=frequency, duration=.035)
            if baseline is None:
                baseline = data
            result['matched'].append(dict(name=name, amp_v=amp, frequency_hz=frequency, metrics=audio_metrics(data, frequency),
                                          delta=diff(baseline, data)))
    result['transit_time_sensitivity'] = []
    for name, times in [('TF', [0, 10, 30, 100, 300, 1000, 3000, 10000]),
                        ('TR', [0, 100, 300, 1000, 3000, 10000, 30000, 100000])]:
        for ns in times:
            case = (1, 313.15, 0, 470, 4.7, .75, 'short-burst', 3, 0, 0, 0)
            reference = native(lab, case, duration=.024)
            changed = native(lab, (*case[:8], 1, ns*1e-9, 0) if name == 'TF'
                             else (*case[:8], 2, 0, ns/1e9), duration=.024)
            early = changed['t'] >= .004
            result['transit_time_sensitivity'].append(dict(parameter=name, time_ns=ns,
                delta=diff(reference, changed), tail_delta_v=float(max(abs(changed['out'][early]-reference['out'][early]))),
                peak_stored_charge_pc=float(max(abs(changed['qf' if name == 'TF' else 'qr']))*1e12),
                failures=int(np.sum(changed['converged'] == 0))))
    result['recovery_and_cleanup'] = []
    for source, character, temperature, volume in [(0, 470, 313.15, .6),
        (1, 220, REF_K, 1), (1, 220, REF_K, .3), (2, 220, 313.15, 1), (2, 220, 313.15, .3)]:
        case = (1, temperature, source, character, 22 if source else 4.7, .75, 'short-burst', 3, 0, *base[9:])
        reference = native(lab, case, duration=.04, volume=volume)
        s3 = (*case[:8], 3, *case[9:])
        stored = native(lab, s3, duration=.04, volume=volume)
        tail = reference['t'] >= .004
        multi = [native(lab, (*c[:6], 'multi', *c[7:]), duration=.032, volume=volume) for c in (case, s3)]
        im = [phasor(d['t'][len(d)//2:], d['out'][len(d)//2:], [1000,1200,200,800,1400,2200]) for d in multi]
        result['recovery_and_cleanup'].append(dict(source=source, character_ohm=character, temperature_k=temperature,
            volume=volume, delta=diff(reference, stored), tail_rms_without_diffusion_v=float(np.sqrt(np.mean(reference['out'][tail]**2))),
            peak_tail_difference_v=float(max(abs(reference['out'][tail]-stored['out'][tail]))),
            peak_external_cap_voltage_deltas_v=[float(max(abs(reference[k][tail]-stored[k][tail]))) for k in ('c1','c2','c3')],
            im_products_dbc=[[db(k/abs(s[0])) for k in s[2:]] for s in im]))
    # Compare both J3 hypotheses at exactly the same source, bias, amplitude and integrator.
    anchor_rows = json.loads((OUT.parent / 'm102/anchors.json').read_text())
    caps = [r['operatingPointHypothesisF'] for r in anchor_rows if r['profile'] == 1]
    nominal = (*base[:5], .35, 'sine', 3, 0, *base[9:])
    zero = native(lab, nominal)
    anchored = native(lab, nominal, capacitances=caps)
    s3 = (*nominal[:8], 3, *nominal[9:])
    additive = native(lab, s3, capacitances=caps)
    compensated = native(lab, s3, capacitances=caps, anchor=1)
    result['anchor_comparison'] = dict(zero_bias_vs_operating_point=diff(zero, anchored),
        additive_vs_anchored_storage=diff(additive, compensated))
    return result


def align(samples, latency):
    # Pad the record so periodic FFT evaluation does not wrap its endpoints into
    # the central comparison interval. No fitted phase or amplitude.
    fft_size = 1 << (2 * len(samples) - 1).bit_length()
    spectrum = np.fft.rfft(samples, n=fft_size)
    phase = np.exp(2j * np.pi * np.fft.rfftfreq(fft_size) * latency)
    return np.fft.irfft(spectrum * phase, n=fft_size)[:len(samples)]


def aliasing(bench):
    report = []
    decimator = firwin(769, 23000, fs=192000, window=('kaiser', 12))
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'audio.bin'
        for j in (0, 3):
            def render(fs, os, tone=False):
                delay, failures = subprocess.check_output([str(bench), 'audio', str(j), str(fs), str(os),
                    str(path), *(['single'] if tone else [])], text=True).split(',')
                assert int(failures) == 0
                return align(np.fromfile(path, dtype='<f8'), float(delay))
            fine = resample_poly(render(192000, 8), 1, 4, window=decimator)
            reference_tone = resample_poly(render(192000, 8, True), 1, 4, window=decimator)
            n = np.arange(4800, 8640)
            folds_hz = sorted({abs((5300*k+24000)%48000-24000) for k in range(5, 16)})
            band = np.fft.rfftfreq(len(n), 1/48000) <= 20000
            def split_fold(x):
                fft = np.fft.rfft(x[n]*np.hanning(len(n)))
                bins = [round(f*len(n)/48000) for f in folds_hz]
                products = [(f, db(fft[k]/abs(fft[424]))) for f, k in zip(folds_hz, bins)]
                return dict(audible_dbc=db(np.linalg.norm([fft[k] for k in bins if band[k]])/abs(fft[424])),
                            transition_dbc=db(np.linalg.norm([fft[k] for k in bins if not band[k]])/abs(fft[424])),
                            bins_hz_dbc=products)
            for os in (1, 2, 4, 8, 16):
                y = render(48000, os)[n]
                error = np.fft.rfft((y-fine[n])*np.hanning(len(n)))
                target = np.fft.rfft(fine[n]*np.hanning(len(n)))
                report.append(dict(junction=j, oversampling=os, folds=split_fold(render(48000, os, True)),
                    reference_folds=split_fold(reference_tone),
                    audible_relative_residual_db=db(np.linalg.norm(error[band])/np.linalg.norm(target[band])),
                    transition_relative_residual_db=db(np.linalg.norm(error[~band])/np.linalg.norm(target[~band]))))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--lab', type=Path, required=True)
    parser.add_argument('--bench', type=Path, required=True)
    a = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    for name, metrics in [('oversampling', aliasing(a.bench.resolve())),
                          ('characterization', characterize(a.lab.resolve()))]:
        (OUT / f'{name}.json').write_text(json.dumps(metrics, indent=2, allow_nan=False)+'\n')


if __name__ == '__main__':
    main()
