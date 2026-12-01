"""Exercise actual WAV read/conversion/reconstruction/write through the CLI."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/analysis"))
from m9_di_reconstruct import DEFAULT_CAPTURE


class PcmCliTests(unittest.TestCase):
    def render(self, directory, name, samples):
        source = directory / (name + ".wav")
        output = directory / (name + "-reconstructed.wav")
        wavfile.write(source, 48000, samples)
        subprocess.run([sys.executable, str(ROOT / "tools/analysis/m9_di_reconstruct.py"),
                        str(source), str(directory / "capture.json"), str(output)],
                       check=True, capture_output=True, text=True)
        fs, result = wavfile.read(output)
        self.assertEqual(fs, 48000)
        return result

    def test_unsigned_silence_and_equivalent_pcm_levels(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "capture.json").write_text(json.dumps(DEFAULT_CAPTURE))
            silent = self.render(directory, "silent-u8", np.full(256, 128, dtype=np.uint8))
            np.testing.assert_array_equal(silent, np.zeros(256, dtype=np.float32))
            unsigned = np.tile(np.array([96, 112, 128, 144, 160, 144, 128, 112], dtype=np.uint8), 32)
            centered = unsigned.astype(np.int16) - 128
            reference = self.render(directory, "float", (centered / 128).astype(np.float32))
            actual = self.render(directory, "u8", unsigned)
            signed = self.render(directory, "s16", (centered * 256).astype(np.int16))
            np.testing.assert_array_equal(actual, reference)
            np.testing.assert_array_equal(signed, reference)
            self.assertGreater(float(np.max(np.abs(actual))), 0)


if __name__ == "__main__":
    unittest.main()
