# M8 — Physical bias exploration

`tools/analysis/m8_physical.py` solves an R2 multiplier by bracketed bisection over the qualified 0.25–4 range. It recomputes the actual GP-AC operating point at each trial, rather than offsetting a waveshaper. Example:

```powershell
python tools/analysis/m8_physical.py --target-vc -6
```

R2 = 68 kOhm × biasTrim; other nominal components remain fixed. The OC44 #2 endpoints were approximately −8.377 and −3.294 V. The requested −3 V target is outside this bracket and is explicitly reported unreachable, not silently clamped. Targets −4, −4.5, −5, −5.5, −6, −6.5, −7 and −8 V were solved. Bisection assumes monotonicity over this resistor bracket; this is not a universal solver for arbitrary circuit networks.

Data: `artifacts/m8/bias-sweep.json`, including effective R2, DC voltages/current, harmonics, gain, solver diagnostics and render elapsed time. No target is a pre-approved preset.

Candidate B uses biasTrim=1.32766240835 (R2≈90.281 kOhm) and Vc≈−6.000001 V. Its 500 Hz / 0.35 V THD is 21.92%, versus nominal 29.56%. The selection rule was proximity to 75% of nominal THD on this one stimulus, not a subjective optimum. Changing bias also changes gain, clipping asymmetry and dynamic response; this needs Raw and RMS-matched listening with identical physical excitation.

`candidate-response.json` supplies physical small-signal fundamental gain at the nine test frequencies using 0.1 mV peak. It also lists DC collector-to-rail and emitter-to-collector distances as geometric headroom proxies. Those distances are not dynamic clipping thresholds: emitter motion, junction conduction and capacitor recovery matter.

`dynamic-character.json` provides two-tone/burst diagnostics. The native listening pack covers 0.1, 0.35 and 0.75 V peak from the same synthetic DI, with raw and static RMS comparisons. These amplitudes describe stimuli, not particular pickups.

![Physical sweeps](../artifacts/m8/physical-exploration.png)

The initial complete amplitude/frequency sweep includes OC44 #1 and AC128 #2 as controls. Detailed bias-target searches and candidate selection currently use OC44 #2; the selected resistor values must not be assumed to target the same Vc on a different individual transistor profile.
