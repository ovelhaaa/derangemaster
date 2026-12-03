"""Characterize physical output and independently decimate the aliasing reference."""
import argparse
import csv
import io
import itertools
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from scipy.signal import firwin, resample_poly

OUT = Path(__file__).resolve().parents[2] / 'artifacts/m102'
RATE = 192000


def db(ratio):
    return float(20 * np.log10(max(abs(ratio), 1e-20)))


def trace(lab, mode, freq=1000, amp=.35, temp=296.45, source=0, character=0, cap=4.7,
          wave='sine', seconds=.06, coefficients=(), profile=1, r2=0):
    args = [lab, 'junction-trace', RATE, profile, 2, temp, source, character, cap, amp,
            freq, wave, seconds, r2, .6, 0, mode, *coefficients]
    return np.genfromtxt(io.BytesIO(subprocess.check_output(list(map(str, args)))), delimiter=',', names=True)


def phasor(t, y, frequencies):
    # Fit both quadratures and DC together, retaining non-integer cycle tones.
    phase = 2*np.pi*t[:,None]*np.asarray(frequencies)[None,:]
    a = np.column_stack([np.sin(phase), np.cos(phase), np.ones(len(t))])
    fit = np.linalg.lstsq(a, y, rcond=None)[0]
    h = len(frequencies)
    return fit[:h] + 1j*fit[h:2*h]


def measure(data, freq):
    d = data[len(data)//2:]
    t = d['t']
    f = np.arange(1, 9)*freq
    f = f[f < RATE/2]
    out = phasor(t, d['out'], f)
    fundamental, remaining = out[0], out[1:]
    input_fundamental = phasor(t, d['in'], [freq])[0]
    gain = fundamental/input_fundamental if abs(input_fundamental) > 1e-15 else None
    current = phasor(t, d['input_a'], [freq])[0]
    impedance = phasor(t, d['input_v'], [freq])[0]/current
    return dict(gain_db=db(gain) if gain is not None else None,
                phase_deg=float(np.angle(gain, deg=True)) if gain is not None else None,
                thd_db=db(np.linalg.norm(remaining)/abs(fundamental)) if abs(fundamental) > 1e-15 else None,
                harmonics_dbfs=[db(x/9) for x in out],
                input_impedance_ohm=abs(impedance), input_phase_deg=float(np.angle(impedance, deg=True)),
                veb=[float(np.min(d['veb'])), float(np.max(d['veb']))],
                vcb=[float(np.min(d['vcb'])), float(np.max(d['vcb']))],
                ceb_pf=[float(np.min(d['ceb'])*1e12), float(np.max(d['ceb'])*1e12)],
                ccb_pf=[float(np.min(d['ccb'])*1e12), float(np.max(d['ccb'])*1e12)],
                failures=int(np.sum(d['converged'] == 0)))


def diff(base, other):
    a, b = base['out'], other['out']
    rms = lambda x: float(np.sqrt(np.mean(x*x)))
    residue = b-a
    gain = np.dot(a, b)/np.dot(b, b)
    return dict(raw_peak_v=float(np.max(abs(residue))), residue_dbfs=db(rms(residue)/9),
                relative_rms_db=db(rms(residue)/rms(a)), fitted_gain=float(gain),
                gain_compensated_relative_rms_db=db(rms(b*gain-a)/rms(a)))


def aliasing(bench):
    report = []
    decimator = firwin(769, 23000, fs=192000, window=('kaiser', 12))
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'audio.bin'
        for model in (0, 3):
            def render(fs, os, single=False):
                latency, failures = subprocess.check_output(
                    [str(bench), 'audio', str(model), str(fs), str(os), str(path), *(['single'] if single else [])],
                    text=True).split(',')
                assert int(failures) == 0
                return np.fromfile(path, dtype='<f8'), float(latency)
            high, latency = render(192000, 8)
            n_high = np.arange(len(high))
            fine = resample_poly(np.interp(n_high+latency, n_high, high), 1, 4, window=decimator)
            fine_single, single_delay = render(192000, 8, single=True)
            fine_single = resample_poly(np.interp(n_high+single_delay, n_high, fine_single), 1, 4, window=decimator)
            n = np.arange(4800, 8640)
            fold_bins = sorted({int(round(abs((5300*k+24000)%48000-24000)*len(n)/48000)) for k in range(5, 16)})
            def folded(x):
                # A 0.08 s coherent window contains 424 cycles. The chosen
                # bins are outside all genuine low-order harmonics.
                spec = np.fft.rfft(x*np.hanning(len(x)))
                return db(np.linalg.norm(spec[fold_bins])/abs(spec[424]))
            for os in (1, 2, 4, 8, 16):
                y, delay = render(48000, os)
                single_y, _ = render(48000, os, single=True)
                aligned = np.interp(n+delay, np.arange(len(y)), y)
                err = aligned - fine[n]
                fft_error = np.fft.rfft(err*np.hanning(len(err)))
                signal = np.fft.rfft(fine[n]*np.hanning(len(err)))
                # Reference difference includes time integration and filter response.
                report.append(dict(model=model, oversampling=os, latency_samples=delay,
                                   relative_residual_db=db(np.linalg.norm(fft_error)/np.linalg.norm(signal)),
                                   single_tone_fold_bins_dbc=folded(single_y[n]),
                                   single_tone_reference_floor_dbc=folded(fine_single[n])))
    return report


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--lab', required=True, type=Path)
    p.add_argument('--bench', required=True, type=Path)
    p.add_argument('--quick', action='store_true')
    p.add_argument('--refresh-dynamics', action='store_true')
    a = p.parse_args()
    lab = a.lab.resolve()
    OUT.mkdir(parents=True, exist_ok=True)
    previous = json.loads((OUT / 'characterization.json').read_text()) if a.refresh_dynamics else None
    small_signal = previous['small_signal'] if previous else []
    for source, freq in itertools.product((0, 1, 2), (20, 82.4, 220, 500, 1000, 2000, 3500, 8000, 12000, 20000)):
        if previous:
            break
        seconds = max(.028, 7/freq)
        pair = [trace(lab, mode, freq, .01, source=source, seconds=seconds) for mode in (0, 3)]
        small_signal.append(dict(source=source, frequency=freq, models=[measure(x, freq) for x in pair], delta=diff(*pair)))
    harmonic = previous['harmonics'] if previous else []
    freqs = (110, 1000, 3500) if a.quick else (82.4, 110, 220, 500, 1000, 2000, 3500)
    amplitudes = (.01, .35, .75) if a.quick else (.01, .05, .1, .2, .35, .5, .75)
    for freq, amp in itertools.product(freqs, amplitudes):
        if previous:
            break
        signals = [trace(lab, mode, freq, amp, seconds=.05) for mode in range(4)]
        harmonic.append(dict(frequency=freq, amp_v=amp, models=[measure(x, freq) for x in signals],
                             delta=[diff(signals[0], x) for x in signals[1:]]))
    dynamics = []
    with (OUT.parent / 'm101/rebias-sweep.csv').open() as file:
        r2_warm = next(float(row['r2']) for row in csv.DictReader(file)
            if row['profile'] == 'oc44-02' and abs(float(row['temperature_k'])-313.15) < 1e-6
            and row['source'] == '0' and row['character_ohm'] == '0' and row['condition'] == 'C' and row['status'] == '0')
    for temp, source, ch, cap, wave, r2 in [(283.15,0,0,4.7,'multi',0),
            (296.45,1,220,22,'multi',0), (313.15,2,470,22,'burst',0),
            (313.15,0,0,4.7,'short-burst',0), (313.15,0,0,4.7,'short-burst',r2_warm)]:
        signals = [trace(lab, m, amp=.5, temp=temp, source=source, character=ch, cap=cap, wave=wave, r2=r2) for m in (0, 3)]
        im = []
        if wave == 'multi':
            for signal in signals:
                d = signal[len(signal)//2:]
                products = phasor(d['t'], d['out'], [1000, 1200, 200, 800, 1400, 2200])
                im.append([db(x/abs(products[0])) for x in products[2:]])
        stop = .004 if wave == 'short-burst' else .025
        tail = [float(np.max(abs(x['out'][(x['t'] >= stop) & (x['t'] < stop+.006)]))) for x in signals] if wave != 'multi' else None
        dynamics.append(dict(temp_k=temp, source=source, character=ch, range_nf=cap, stimulus=wave, r2=r2,
            models=[measure(x, 1000) for x in signals], delta=diff(*signals),
            im_products_dbc=im or None, recovery_peak_6ms_v=tail))
    sensitivity = previous['sensitivity'] if previous else []
    base = None if previous else trace(lab, 3)
    for m, vj, fc in [(m,.25,.5) for m in (.25,.5)] + [(1/3,vj,.5) for vj in (.15,.35,.5)] + [(1/3,.25,fc) for fc in (.25,.75)]:
        if previous:
            break
        changed = trace(lab, 3, coefficients=(m,vj,fc))
        sensitivity.append(dict(grading=m, potential_v=vj, fc=fc, delta=diff(base, changed), response=measure(changed, 1000)))
    result = dict(small_signal=small_signal, harmonics=harmonic, dynamics=dynamics, sensitivity=sensitivity)
    (OUT / 'characterization.json').write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    (OUT / 'oversampling.json').write_text(json.dumps(aliasing(a.bench.resolve()), indent=2)+'\n')


if __name__ == '__main__':
    main()
