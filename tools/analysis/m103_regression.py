"""Check M10.2 against M10.3 and compare zero-time S3 to S0."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', type=Path, required=True)
    parser.add_argument('--current', type=Path, required=True)
    parser.add_argument('--out', type=Path, default=Path(__file__).resolve().parents[2] / 'artifacts/m103/reference-regression.json')
    args = parser.parse_args()
    cases = [('nominal', 768), ('T2-warm', 768), ('T3-cold', 768), ('T2-rebias', 96)]
    results = []
    with tempfile.TemporaryDirectory(prefix='m103-regression-') as scratch:
        target = Path(scratch) / 'audio.bin'
        for model in range(4):
            for mode, count in cases:
                if model and mode not in ('nominal', 'T2-warm'):
                    continue
                hashes = []
                for executable, storage in ((args.baseline, []), (args.current, []), (args.current, ['3'])):
                    subprocess.run([str(executable.resolve()), str(target), mode, str(model), *storage], check=True)
                    audio = target.read_bytes()
                    assert len(audio) == count * 512 * 8
                    hashes.append(hashlib.sha256(audio).hexdigest())
                assert hashes[0] == hashes[1] == hashes[2], (model, mode, hashes)
                results.append(dict(junction=model, mode=mode, configurations=count, samples=count*512,
                                    sha256=hashes[0], bit_identical=True, explicit_zero_times=True))
    out = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(dict(baseline='c9f2a50b33f2b7fd4aa88e56dfa46016bac0087f', rows=results), indent=2)+'\n')


if __name__ == '__main__':
    main()
