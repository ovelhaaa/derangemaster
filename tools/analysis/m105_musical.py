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
    report = dict(circuit=analyze(args.lab.resolve()), aliasing=aliasing(args.bench.resolve()), listening=pack_metrics(args.pack))
    (args.out / 'musical-characterization.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
