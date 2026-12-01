# M8 — Monitoring chain audit

Baseline: `d5c5a77` (M7.1), incorporated by merge `29898b6`, not a revision after it. Audit date: 2026-11-27. No user recordings were available for the originally reported harshness.

The initial Cabinet path contained a unit impulse, not a speaker simulation. The Aux Amp accepted the normalized circuit output directly. Its browser WaveShaper has a nominal input interval of ±1; signals outside this interval clamp to the curve endpoints. Circuit headroom and digital headroom therefore must be assessed separately. These findings identify plausible external contributions, not the cause of the user's particular observation.

Signal path:

`source → input meter → mono circuit input × Input Calibration (V/FS) → physical DSP → volts / Output Reference × Output Trim → pre-match Circuit Output meter → laboratory latency alignment → Level Match / A-B / bypass → Amp Drive → optional empirical Aux Amp → Amp Output → optional cabinet convolution → Cabinet Level / optional static compensation → Monitor Volume → final meter → browser destination`.

The physical core preserves finite inputs above digital full scale. It contains no digital peak limiter. Source-file clipping or clipping in an audio interface cannot be reversed or certified from normalized peaks alone. Input Calibration scales physical excitation, while Output Trim and Level Match are post-circuit scalars. The final browser/hardware sink may clip although floating-point intermediate nodes preserve values above one.

`MonitoringGraph.ts` builds the graph used by actual playback and offline export. Aux Amp is explicitly empirical asymmetric tanh with browser 2× oversampling, not a validated amplifier model. Its gain stages are independent. Cabinet bypass is independent of amp activation. No extra EQ was added to the physical circuit.

Cabinet choices:

- Neutral unit impulse: clearly labelled “no cabinet”; retained as startup diagnostic.
- Synthetic guitar speaker FIR v1: original deterministic 1025-tap Hann-windowed difference of low-pass filters (110 Hz / 4.2 kHz), generated at context sample rate. Not a commercial cabinet capture. Linear-phase group delay is 512 samples (10.67 ms at 48 kHz); duration is 21.35 ms.
- User file: decoded/resampled by `decodeAudioData`; mono or stereo accepted. Previous IR remains on failure; failure appears in the audit panel. Full filename and SHA-256 identify uploaded audio. Displayed sample rate is the decoded rate, not a claim about the encoded file's original rate.

Normalization is disabled. Optional static compensation uses `1/sqrt(mean-channel IR energy)`, capped at 16×. It is a white-noise energy convention, not a musical loudness match or automatic gain control. Cabinet Level is separate. IR replacement is immediate; a click-free dual-convolver crossfade is not implemented.

Objective qualification in Chromium and Firefox:

- Unit/gain impulses, three-tap low-pass and known reflections; mono and stereo; expected linear convolution checked sample by sample.
- Playback `AudioContext` graph captured with an AudioWorklet before the hardware sink; stereo FIR, replacement during an active context and dedicated bypass checked.
- Encoded 24 kHz WAV decoded to 48 kHz / 800 samples; invalid decode rejected.
- Shared export graph checked against mean-channel playback response. Current WAV export intentionally folds stereo monitoring to mono; it does not preserve a stereo cabinet image.
- Maximum convolution error below 5e-8 FS in these fixtures. Live additional latency: zero samples for these short FIRs in the tested browsers, not a universal guarantee for longer IRs or the hardware sink.
- Direct floating-point output of 2 FS remained 2 FS. Aux inputs of 1 and 2 produced the same steady endpoint response, confirming endpoint clipping. Firefox's browser oversampling differs slightly in DC gain; endpoint comparison is browser-local.

Raw results: `artifacts/m8/convolution-{chromium,firefox}.json`, `headroom-*.json`. Reproduce: `npm --prefix web run test:browser -- m8-monitoring m8-ui`. The UI self-test injects a known FIR impulse into a separate instance of the same graph in the running AudioContext and records it silently. It does not measure speakers, an interface, or the physical circuit.

Meters show maximum channel peak/RMS over recent windows, with >FS flags. The pre-match circuit meter accumulates all processed samples over each worklet reporting interval, after Output Trim. Other analyser meters are sampled windows and can miss short overloads. No absence-of-clipping certificate or true-peak measurement is claimed.
