"""Characterize M10.5 mechanisms, paired excitation, and the rendered listening pack."""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import wave

import numpy as np

from m102_characterize import db, diff, phasor
from m103_characterize import aliasing, audio_metrics
from m103_spice import REF_K, native

MECHANISMS = [(0, 0, 0), (2, 0, 0), (0, 1, 0), (0, 2, 0), (0, 3, 0),
              (0, 0, 1), (0, 0, 2), (0, 0, 3), (0, 3, 3), (2, 3, 3)]


def rms(signal):
    return float(np.sqrt(np.mean(np.square(signal))))


def analyze(lab):
    matrix = []
    stimuli = [('sine', freq, .01, 0, 1, 0, 4.7, .6) for freq in (82.4, 220, 1000, 3500, 8000, 12000)]
    stimuli += [('sine', 1000, amp, 0, 1, 0, 4.7, .6) for amp in (.35, .75)]
    stimuli += [('multi', 1000, .35, source, profile, 220, 22, volume)
                for source, profile, volume in ((1, 1, 1), (1, 1, .3), (2, 1, .6), (2, 4, .6))]
    stimuli += [('short-burst', 1000, .75, source, profile, 470, cap, .6)
                for source, profile, cap in ((0, 1, 4.7), (1, 0, 22), (1, 4, 22))]
    for shape, freq, amp, source, profile, character, cap, volume in stimuli:
        baseline = None
        for thermal, j, s in MECHANISMS:
            case = (profile, 313.15 if thermal else REF_K, source, character, cap, amp, shape, j, s, 30e-9, 300e-9)
            data = native(lab, case, freq=freq, duration=max(.024, 5/freq), volume=volume)
            if baseline is None:
                baseline = data
            signal = data['out']
            entry = dict(thermal=thermal, junction=j, storage=s, stimulus=shape, frequency_hz=freq, excitation_v=amp,
                         source=source, profile=profile, character_ohms=character, range_nf=cap, volume=volume,
                         dc_collector_v=float(data['vc_dc'][0]), peak_v=float(np.max(abs(signal))),
                         rms_v=rms(signal), failures=int(np.sum(data['converged'] == 0)), delta=diff(baseline, data))
            if shape == 'sine':
                entry.update(audio_metrics(data, freq))
                entry['output_peak_asymmetry'] = float(np.max(signal) / max(abs(np.min(signal)), 1e-30))
            elif shape == 'multi':
                settled = data[len(data)//2:]
                frequencies = [freq, freq + 200, 200, freq - 200, freq + 400, 2*freq + 200]
                amplitudes = phasor(settled['t'], settled['out'], frequencies)
                entry['intermodulation_dbc'] = {str(f): db(a / amplitudes[0]) for f, a in zip(frequencies[2:], amplitudes[2:])}
            else:
                attack = data['t'] <= .001
                tail = data['t'] >= .004
                entry['attack_peak_v'] = float(np.max(abs(signal[attack])))
                entry['recovery_rms_v'] = rms(signal[tail])
                entry['recovery_peak_delta_v'] = float(np.max(abs(signal[tail] - baseline['out'][tail])))
            matrix.append(entry)
    return matrix


def controlled_interactions(lab):
    selected = [('Classic', 0, 0, 0), ('Physical', 0, 2, 1), ('Extended', 2, 3, 3)]
    variations = [
        ('reference', 0, 0, 4.7, 1),
        ('bias R2 +12%', 76160, 0, 4.7, 1),
        ('character 220 ohm', 0, 220, 4.7, 1),
        ('range 22 nF', 0, 0, 22, 1),
        ('guitar volume 30%', 0, 0, 4.7, .3),
    ]
    response = []
    for source, (name, t, j, s) in itertools.product((1, 2), selected):
        config = (1, 313.15 if t else REF_K, source, 0, 22, .001, 'sine', j, s, 30e-9, 300e-9)
        points = []
        for freq in (220, 1000, 1500, 2200, 3000, 4200, 5600, 7500, 10000, 15000):
            waveform = native(lab, config, freq=freq, volume=.6)
            sample = waveform[len(waveform)//2:]
            input_v = phasor(sample['t'], sample['in'], [freq])[0]
            pickup_v = phasor(sample['t'], sample['pickup_cp'], [freq])[0]
            metrics = audio_metrics(waveform, freq)
            points.append(dict(hz=freq, pickup_hot_gain_db=db(pickup_v / input_v), **metrics))
        response.append(dict(source=source, profile=name, response=points,
                             peak_on_sampled_grid=max(points, key=lambda row: row['pickup_hot_gain_db'])['hz']))

    controls = []
    for name, t, j, s in selected:
        baseline = None
        for control, r2, character, cap, volume in variations:
            case = (1, 313.15 if t else REF_K, 1, character, cap, .35, 'sine', j, s, 30e-9, 300e-9)
            waveform = native(lab, case, freq=1000, volume=volume, r2=r2)
            if baseline is None:
                baseline = waveform
            controls.append(dict(profile=name, control=control, residual=diff(baseline, waveform),
                                 dc_collector_v=float(waveform['vc_dc'][0]), **audio_metrics(waveform, 1000)))
    return dict(passive_frequency_response=response, controls_at_1000_hz=controls)


def pack_metrics(root):
    manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
    verified = {}
    for item in manifest['files']:
        payload = (root / item['file']).read_bytes()
        assert hashlib.sha256(payload).hexdigest() == item['sha256']
        if not item['candidate'] or item['level'] != 'raw':
            continue
        with wave.open(str(root / item['file']), 'rb') as wav:
            assert wav.getsampwidth() == 3 and wav.getnchannels() == 1
            data = np.frombuffer(wav.readframes(wav.getnframes()), dtype='uint8').reshape(-1, 3).astype(np.int32)
        signed = data[:, 0] | (data[:, 1] << 8) | (data[:, 2] << 16)
        signed = (signed ^ 0x800000) - 0x800000
        verified[item['candidate'], item['monitoring']] = signed / 8388608
    measurements = []
    for monitor, (reference, candidate) in itertools.product(('direct', 'balanced'), (
        (1, 2), (1, 3), (1, 4), (5, 6), (5, 8), (7, 8),
    )):
        a, b = verified[reference, monitor], verified[candidate, monitor]
        error = b - a
        identical = not np.any(error)
        measurements.append(dict(monitor=monitor, reference=reference, candidate=candidate,
                                 raw_peak_delta_fs=float(np.max(abs(error))),
                                 signal_residue_db=None if identical else -db(rms(error)/rms(a)),
                                 pcm_identical=identical))
    return dict(candidates=[x['name'] for x in manifest['candidates']], measurements=measurements)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('lab', 'bench', 'pack'):
        parser.add_argument('--' + arg, required=True, type=Path)
    parser.add_argument('--out', type=Path, default=Path('artifacts/m105'))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    lab = args.lab.resolve()
    matrix = analyze(lab)
    compression = []
    for thermal, junction, storage in MECHANISMS:
        rows = [r for r in matrix if r['stimulus'] == 'sine' and r['frequency_hz'] == 1000 and
                (r['thermal'], r['junction'], r['storage']) == (thermal, junction, storage)]
        gain_small = rows[0]['gain_db']
        changes = {str(r['excitation_v']): r['gain_db'] - gain_small for r in rows}
        compression.append(dict(thermal=thermal, junction=junction, storage=storage, relative_gain_db=changes,
                                largest_tested_level_within_1db_v=max(float(v) for v, d in changes.items() if abs(d) <= 1)))
    report = dict(circuit=matrix, aliasing=aliasing(args.bench.resolve()), compression_at_1000_hz=compression,
                  interactions=controlled_interactions(lab), listening=pack_metrics(args.pack))
    (args.out / 'musical-characterization.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
