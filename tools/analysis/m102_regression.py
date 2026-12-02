"""Compare separately built M10.1 and M10.2 executables using the same probe source."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

parser = argparse.ArgumentParser()
parser.add_argument('--baseline', type=Path, required=True)
parser.add_argument('--current', type=Path, required=True)
args = parser.parse_args()
rows = []
with tempfile.TemporaryDirectory(prefix='m102-regression-') as tmp:
    path = Path(tmp) / 'audio.bin'
    for label, mode, cases in [('nominal', [], 768), ('warm', ['T2-warm'], 768),
                               ('cold', ['T3-cold'], 768), ('rebiased', ['T2-rebias'], 96)]:
        hashes = []
        for executable in (args.baseline, args.current):
            subprocess.run([str(executable.resolve()), str(path), *mode], check=True)
            data = path.read_bytes()
            assert len(data) == 8 * cases * 512
            hashes.append(hashlib.sha256(data).hexdigest())
        assert hashes[0] == hashes[1], (label, hashes)
        rows.append(dict(case=label, configurations=cases, samples=512*cases, sha256=hashes[0], bit_identical=True))
out = Path(__file__).resolve().parents[2] / 'artifacts/m102'
out.mkdir(parents=True, exist_ok=True)
(out / 'reference-regression.json').write_text(json.dumps(dict(
    baseline='58af9b616880a9b185e61f89285bd80ff1cb21fb', rows=rows), indent=2)+'\n')
