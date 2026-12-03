"""Small-signal pickup response and same-DI attack measurements."""
import argparse
import gzip
import io
import json
from pathlib import Path
import subprocess
import wave

import numpy as np

from m101_spice_transient import OUT, ROOT


def db(value):
    return 20*np.log10(np.maximum(abs(value), 1e-30))


def peak(frequency, magnitude):
    candidates = np.flatnonzero((magnitude[1:-1] > magnitude[:-2]) & (magnitude[1:-1] > magnitude[2:])) + 1
    candidates = [i for i in candidates if 400 <= frequency[i] <= 12000]
    if not candidates:
        return None
    i = max(candidates, key=lambda j: magnitude[j])
    below = magnitude[i] - 3
    lower = np.flatnonzero(magnitude[:i] <= below)
    upper = np.flatnonzero(magnitude[i:] <= below)
    quality = None
    if len(lower) and len(upper):
        lo, hi = lower[-1], i+upper[0]
        l = np.interp(below, magnitude[lo:lo+2], frequency[lo:lo+2])
        h = np.interp(below, magnitude[hi-1:hi+1][::-1], frequency[hi-1:hi+1][::-1])
        quality = float(frequency[i]/(h-l))
    return {'frequency_Hz': float(frequency[i]), 'dB': float(magnitude[i]), 'Q_from_3dB': quality}


def wave_values(path):
    with wave.open(str(path), 'rb') as f:
        assert f.getsampwidth() == 2 and f.getnchannels() == 1
        return np.frombuffer(f.readframes(f.getnframes()), dtype='<i2')/32768


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--lab', type=Path, required=True)
    args = parser.parse_args()
    probe = str(args.lab.resolve())
    result = []
    with gzip.open(OUT/'pickup-impulse-response.csv.gz', 'wt') as raw:
        raw.write('temperature_K,source,volume,range_nF,character_ohm,frequency_Hz,pedal_output_dB,input_terminal_dB,input_Z_ohm,input_Z_degrees\n')
        for temp in [296.45, 313.15]:
            for cap in [10, 22]:
                for source, volume in [(0, 1), (1, .6), (1, 1), (2, .6), (2, 1)]:
                    character = 220
                    config = [temp, source, volume, cap, character]
                    data = subprocess.check_output([probe, 'impulse', *map(str, config)])
                    sampled = np.genfromtxt(io.BytesIO(data), names=True, delimiter=',')
                    assert sampled['converged'].all()
                    response = np.fft.rfft(sampled['out'])
                    port_v = np.fft.rfft(sampled['input_v'])
                    port_i = np.fft.rfft(sampled['input_a'])
                    f = np.fft.rfftfreq(len(sampled), 1/192000)
                    audible = (20 <= f) & (f <= 20000)
                    hz = f[audible]
                    z = port_v[audible]/port_i[audible]
                    y = db(response[audible])
                    v = db(port_v[audible])
                    response_columns = np.column_stack([hz, y, v, abs(z), np.angle(z, deg=True)])
                    meta = np.tile(config, (len(hz), 1))
                    np.savetxt(raw, np.column_stack([meta, response_columns]), delimiter=',', fmt='%.9g')
                    result.append(dict(temperature_K=temp, source=source, volume=volume, range_nF=cap, character_ohm=character,
                                       response_peak=peak(hz, y), terminal_peak=peak(hz, v),
                                       impulse_tail_to_peak=float(np.max(abs(sampled['out'][-960:]))/np.max(abs(sampled['out'])))))
    clips = ROOT/'build/m101-listening'
    manifest = json.loads((clips/'manifest.json').read_text())
    rate = manifest['sample_rate_hz']
    onset = next(s['start_s'] for s in manifest['segments'] if 'Hard Pluck' in s['name']) + .05
    def attack(path):
        data = wave_values(path)
        first = data[round(rate*onset):round(rate*(onset+.02))]
        body = data[round(rate*(onset+.06)):round(rate*(onset+.12))]
        return {'peak_20ms_FS': float(max(abs(first))), 'rms_20ms_FS': float(np.sqrt(np.mean(first*first))),
                'rms_body_FS': float(np.sqrt(np.mean(body*body))),
                'attack_body_dB': float(db(np.linalg.norm(first)/np.sqrt(len(first))/np.sqrt(np.mean(body*body))))}
    attacks = [{'file': item['file'], **attack(clips/item['file'])} for item in manifest['files']
               if item['file'].endswith('-direct-raw.wav') or item['file'] == 'synthetic-di.wav']
    payload = dict(method='Central 1 mV impulse difference, zero-state GP-AC, 65536 samples at 192 kHz. Peak search 400 to 12000 Hz. Q reported when both -3 dB crossings exist.',
                   fixtures=result, synthetic_hard_first_note=attacks)
    (OUT/'pickup-interaction.json').write_text(json.dumps(payload, indent=2, allow_nan=False)+'\n')


if __name__ == '__main__':
    main()
