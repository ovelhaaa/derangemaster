# M8 — Antialiasing investigation

M7.1 production interpolation/decimation remains untouched. `tools/analysis/m8_aliasing.py` compares 4×, 8× and 16× at 48 kHz, identical 0.35 V sine input, and 500 / 3500 / 5000 Hz. It also renders an effective 32× internal-rate reference: 96 kHz base × 16 = 1.536 MHz, then separate offline 2:1 Kaiser resampling. This stays within the existing 2 MHz internal-rate guard; a 3.072 MHz reference is intentionally not enabled by widening validation limits.

Known delays are corrected in the complex frequency domain before comparing settled 0.25 s excerpts. The result includes aliasing, integration-rate effects and filter magnitude/phase differences; it is not a pure alias energy measurement.

| Input | 4× difference to reference | 8× | 16× |
|---|---:|---:|---:|
|500 Hz|−76.37 dB|−76.54 dB|−76.55 dB|
|3.5 kHz|−52.80 dB|−60.87 dB|−61.34 dB|
|5 kHz|−45.16 dB|−58.79 dB|−61.88 dB|

Differences improve with 8×, with more modest additional changes at 16× on these stimuli. This does not prove that aliasing causes the user's harshness or that 16× sounds preferable.

Offline final-halfband candidates were evaluated at 96 kHz using 63, 95, 127 and 191 taps (Kaiser beta 8.6). Passband is measured through 20 kHz, stopband from 28 kHz. Worst stopband gains were approximately −67.3, −89.0, −94.0 and −98.4 dB. Group delays at 48 kHz are 15.5, 23.5, 31.5 and 47.5 samples for these individual stages. Their NumPy convolution timings are exploratory offline measurements, not native SIMD/polyphase benchmarks or entire oversampler costs.

Longer filters have not been installed into the realtime graph or selected as defaults. No automatic “longest is best” decision and no ADAA model was introduced. The existing Oversampling listening session allows the nominal circuit at 4× / 8× / 16× with the laboratory's 73-sample alignment. No separate new F preset is claimed to be a qualified improved production filter.

Raw measurements: `artifacts/m8/aliasing-exploration.json`. Native whole-core timing, solver budgets and scheduler misses across engines/oversampling/block sizes are in `native-benchmark.json`. A musical blind evaluation and end-to-end comparison of actual longer native decimators remain necessary before recommending a filter change.
