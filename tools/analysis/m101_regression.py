"""Compare Reference and the active models at nominal temperature against M9.1."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

OUT = Path(__file__).resolve().parents[2] / "artifacts/m101"

parser = argparse.ArgumentParser()
parser.add_argument('--baseline', type=Path, required=True)
parser.add_argument('--current', type=Path, required=True)
args = parser.parse_args()

count = 768*512
hashes = {}
with tempfile.TemporaryDirectory(prefix='m101-regression-') as work:
    output = str(Path(work) / 'output.bin')
    for label, exe, extra in [('M9.1', args.baseline, []), ('T0', args.current, []),
                              *((m, args.current, [m]) for m in ['T1','T2','T3'])]:
        subprocess.run([str(exe.resolve()), output, *extra], check=True)
        data = Path(output).read_bytes()
        assert len(data) == 8*count
        hashes[label] = hashlib.sha256(data).hexdigest()
result = dict(baseline_commit='eae5a3b', cases=768, samples_per_model=count, sha256=hashes,
              bit_identical=len(set(hashes.values())) == 1)
(OUT / 'reference-regression.json').write_text(json.dumps(result, indent=2)+'\n')
print(result)
assert result['bit_identical']
