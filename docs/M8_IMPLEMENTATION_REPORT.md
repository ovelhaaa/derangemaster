# M8 — Implementation report

Baseline: `d5c5a77` (M7.1), incorporated by the requested merge commit `29898b6`; it is not a later revision. Local work dated 2026-11-27. Existing untracked research PDFs/download scripts were not modified. This is an experimental M8 implementation and measured candidate delivery, not musical approval or a hardware-equivalence claim.

Implemented:

- Shared playback/export monitoring graph, explicitly neutral and synthetic cabinet choices, independent amp drive/output and cabinet gain, dedicated cabinet bypass, optional static energy compensation, full IR metadata/response/error state and a silent live convolution self-test.
- Independent stage meters including pre-match circuit output and post-volume final output, with visible over-FS indication. No hidden limiter.
- Objective browser convolution/headroom tests, actual AudioContext capture, stereo routing/IR replacement, decoded-rate test and export fold-down comparison.
- Physical series RC emitter branch and true removal topology in Nodal DK. Existing GP-AC and every older engine are retained. Engine E remains its independent calibrated network.
- Atomic C ABI physical extension v2 (128 bytes), retaining the original 104-byte v1 base ABI. Offsets 104/112/120/124 hold C2 in uF, resistance, connected flag and extensionVersion=2. Invalid extension values reject the whole update. The v1 getter does not serialize extension fields; use the physical getter to round-trip them. Applying a v1 full config restores the nominal emitter branch.
- M8 JSON schema marker and legacy M7/M7.1 imports, physical configuration propagation through native/WASM/worker/export, structural worklet preparation and rollback, unchanged core latency. Build manifests identify M8 and now include new untracked web source files in source hashes during development.
- Actual DSP dynamic probes and cap states, physical bias search, requested amplitude/frequency/profile sweep, C2/R sweeps, two-tone/burst diagnostics, nominal regression, small-signal candidate responses and geometric headroom proxies.
- Five listening hypotheses, original synthetic comparative renders, Distortion Character session with character/tie/undecided ratings, existing blind mode, JSON export including physical/monitor identities.

Reproduce after installing the repository's existing compiler/Emscripten/Node/Python dependencies (NumPy, SciPy, soundfile, matplotlib):

```powershell
cmake -B build/m8 -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build/m8 -j 8
ctest --test-dir build/m8 --output-on-failure
./scripts/build-wasm.ps1
npm --prefix web test
npm --prefix web run build
npm --prefix web run test:browser
node tools/analysis/m8_wasm_equivalence.mjs
python tools/analysis/m8_distortion.py
python tools/analysis/m8_physical.py
python tools/analysis/m8_response.py
python tools/analysis/m8_dynamic.py
python tools/analysis/m8_aliasing.py
python tools/analysis/m8_holmes.py
./build/m8/rangemaster-bench.exe --json artifacts/m8/native-benchmark.json
```

`m8_distortion.py` uses the standard `build/rangemaster-render.exe`; build that target via the normal native script when reproducing from a clean checkout. Other new scripts explicitly use `build/m8`. Derived binary artifacts are regenerated, not committed. Dense nominal CSV/NumPy arrays and audio are excluded; JSON measurements and compact plots are included.

Validation performed:

- Native CTest: 10/10, including all prior solver/regression/ABI tests and the new C2/R/DC/topology/rollback test. Series/open variants also prepare/transition across all engines/profiles.
- WASM/Vitest: 19/19, including physical transitions, rejection/restoration and finite dynamic probes.
- Native/WASM: four legacy engines at 8×, maximum difference about 2.98e-8 FS against float32 native WAV. Four physical topology cases, maximum about 1.49e-8 FS; active capacitor counts/probe finiteness/invalid extension rejection checked.
- Baseline audible render: bitwise-identical float32 nominal output before/after physical topology addition.
- Chromium and Firefox: full ordinary suite 14/14 passed (the pre-existing 10-minute soak disabled); dedicated M8 tests exercise live convolution, UI and full-scale headroom. New 60-second physical/monitoring stress passed in both browsers, and the browser pack render passed in Chromium. The stress results are stored under `artifacts/m8/stress-*.json`.
- Existing hosted GitHub Pages smoke test passed in both browsers. This establishes the already deployed lab's smoke behavior only. This workspace's M8 changes are not deployed.
- The 60-second stress committed 45 configurations from 300/299 requests. It recorded 551/22499 Chromium callbacks and 1617/22469 Firefox callbacks over budget (approximately 2.45% / 7.20%), with a coarse 1 ms Date.now clock. There were zero numerical failures/rejections. These are transition-load timing warnings, not a zero-dropout real-time pass. See `browser-stress-summary.json` and lossless `stress-*.json.gz`; regenerate with `m8_stress_summary.py`.
- Native benchmark covers engines, quality factors and block sizes; timings include operating-system scheduling effects. Candidate catalogue also records individual render times. No universal real-time guarantee is made.

Known limits / acceptance still requiring follow-up:

- The user's musical evaluation is pending. The original session's input, exact monitoring gains and loaded IR were unavailable; no predominant root cause or candidate winner is established.
- Browser probes are sparse block snapshots, region labels use junction polarity and meters other than the worklet circuit tap sample windows. Full-rate realtime trajectory recording, true-peak/latched overload counters and acquisition hardware qualification are not implemented.
- Stereo monitoring is folded to mono on export; decoded metadata does not retain the file's original encoded sample rate. IR replacement may click; there is no dual-convolver morph.
- Physical sweeps are representative, not a full multidimensional sensitivity optimization. Musical stimuli in the distributable pack are synthetic. Holmes recordings have unmatched acquisition/device calibration and are not redistributed.
- Longer 95/127/191-tap filters were measured offline, not installed/native-benchmarked/audition-approved; production filters remain M7.1. Reference differences are not isolated alias-only estimates. A separate improved-filter F preset is therefore not offered.
- Rapid 4x/8x/16x changes did not meet a zero-overrun timing criterion in this environment. Worklet replay/crossfade cost and coarse timing need further performance qualification; the nominal M7.1 replay policy was preserved.
- The old 10-minute browser soak is not rerun as part of ordinary tests. New physical stress is shorter and reports its actual duration; it is not a long-term stability certification.
- Publication of M8 to GitHub Pages and post-deployment M8-specific verification remain outstanding.

No thermal/junction-charge extensions, new transistor family, hidden voicing EQ, ADAA or VST3 was introduced.

## CI follow-up — 2026-11-30

The PR's initial Linux Chromium qualification failed in the live convolution fixture (0.5 FS error), while native/sanitizer builds, WASM equivalence and the other browser cases passed. Live capture previously used fixed 250/400 ms wall-clock waits; a delayed virtual audio device could leave the requested audio window incomplete when it was measured.

`LiveAudioCapture.ts` now waits for the first AudioWorklet quantum, schedules the impulse against the audio clock, and completes only after every frame of the measurement window arrives. Missing frames and stalled capture are explicit failures with a bounded timeout. The UI self-test uses the same helper. Numerical convolution tolerances remain unchanged. A regression test suspends the audio clock for 350 ms and verifies that wall time alone cannot complete capture. CI now uploads browser test diagnostics and convolution measurements on success or failure.

The frame-completeness check then reproduced a second issue: the 128-sample impulse source ended inside the 512-sample capture window, and Chromium could skip a render quantum around that graph transition. The capture source now includes a silent tail beyond the entire window. A zero-valued source keeps the monitored path active, and capture requires a contiguous audio-clock warmup before scheduling the impulse. This preserves full-frame measurement rather than treating missing packets as measured silence.

## Review follow-up

Verified the review findings against the current implementation. Duplicate IR-cache and monitoring-panel reports were consolidated. The older `pulse()` / self-test processor locations now live in `LiveAudioCapture.ts`; their still-valid coverage and lifecycle issues were corrected there rather than restoring obsolete code.

The C ABI now caches capacitor histories/count with the completed-block probe. IR metadata/response and static compensation are computed on installation. Monitoring controls initialize/synchronize from engine state, and WAV rendering and manifests share one snapshot captured before asynchronous work. Empty IR routing preserves audio and optional Aux Amp. Calibrated-engine emitter controls are disabled, character ratings are scoped to the comparison, and measurement scripts reject non-finite audio and avoid fixed transition counts. Build metadata uses NUL-delimited paths and marks relevant untracked sources dirty. Capture checks every channel and sends a stop message during cleanup; stress tests require telemetry to exist before accepting its numerical checks.

Regression coverage includes snapshot consistency across reset/topology changes; repeated cached status reads with sample access disabled; panel remount/edit preservation; changes during export; no-IR routing; calibrated controls and ratings; missing right-channel frames/recorder cleanup; and a clean temporary Git fixture with quoted Unicode/untracked filenames. Native CTest and WASM numerical equivalence passed, including deliberate NaN rejection in both native and WASM comparison inputs.
