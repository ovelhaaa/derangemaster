# M10.1B implementation and qualification report

The Germanium Thermal Lab runs in the existing Research view and uses the production WASM audio path. The original GP-AC/OC44 Reference remains the default. The six audition configurations are experimental, with no automatic winner. The audit baseline for rebias is commit 1b4eef1. M9.1 commit eae5a3b is the independent nominal regression reference.

| Acceptance criterion | Status | Evidence and scope |
| --- | --- | --- |
| 1. Audited rebias limitations | Met | Shared DC MNA and GP solve, sampled root enumeration, grid hits counted once, bounded refinement, explicit ambiguous/invalid/unresolved outcomes. Tangencies outside the grid can remain unresolved. [Algorithm](M101_REBIAS_ALGORITHM.md) |
| 2. Final states after rebias | Met on tested fixtures | Preserved C voltages and L current, new DC anchor, final conjugates and histories, rollback. Capacitor constraint residual below 1 fV in the switching fixture. [Transition evidence](M101_PERFORMANCE_BENCHMARK.md) |
| 3. Transistor curves | Met | 42,408 calculated rows across all eight profiles, including junctions, derivative, transfer and output sweeps. [Curves](../artifacts/m101/transistor-curves.csv.gz) |
| 4. ICBO/ICEO | Met on modeled fixtures | Independent floating-terminal constraints, voltage and temperature sweeps, separate coefficient hypotheses, PNP signs. [Leakage report](M101_LEAKAGE_CHARACTERIZATION.md) |
| 5. Nonlinear SPICE | Met on sampled fixtures | Seven independent nonlinear transients, 192/384 kHz, SPICE step and tolerance refinement, internal voltages, currents and storage. Large-burst residuals are retained. [SPICE validation](M101_SPICE_VALIDATION.md) |
| 6. Temperature and bias interaction | Met | A/B/C/D at selected conditions, isolated transport/leakage hypotheses, 432 rebias experiments. AC128 #1 outside the search range is recorded as unresolved. [Voicing](M101_THERMAL_VOICING_REPORT.md) |
| 7. Temperature and Character interaction | Met | 0/100/220/470/1000 Ω, amplitude and IM, compression, input impedance, no DC claim. [Voicing](M101_THERMAL_VOICING_REPORT.md) |
| 8. Passive pickup interaction | Met for modeled networks | Legacy/SC/HB, complex input impedance, coupled response peak/Q, Range 4.7/10/22 nF, cleanup and common synthetic pick attacks. [Voicing](M101_THERMAL_VOICING_REPORT.md) |
| 9. Actual WASM availability | Met | Full v4 configuration on the shared Worklet/offline routes. Root search is isolated from the audio callback. [WASM architecture](WASM_ARCHITECTURE.md) |
| 10. Native/WASM and browser qualification | Met for functional behavior | Effective GP, DC, audio, state, rollback and presets on actual WASM, Chromium and Firefox. Hardware dropout remains unmeasured. [Numerical report](M101_NUMERICAL_VALIDATION.md) |
| 11. Reproducible thermal presets | Met | The full recipe persists coefficients, model and algorithm versions, requested target and the solved R2. Matching WAV bytes verified after serializing and reloading. [WASM architecture](WASM_ARCHITECTURE.md) |
| 12. Germanium Thermal Lab | Met | Research controls, simulated curves, advanced editor, requested/applied junction temperature, PNP DC telemetry, bias target and residual. [Architecture](WASM_ARCHITECTURE.md) |
| 13. Listening session | Met | Seven experiment groups, configurable A/B, blind trial, raw/RMS comparisons, ties and notes with JSON export. [Listening guide](M101_LISTENING_GUIDE.md) |
| 14. In-browser audition | Met | Six predefined candidates share live A/B and offline rendering. The retained package contains 24 listening files and the synthetic DI. [Pack and manifest](M101_LISTENING_GUIDE.md) |
| 15. Cost and robustness | Met on sampled configurations | Separate DC, search, transfer, candidate, steady processing, iteration count, stack frames and memory. 576 stress cases. Hardware dropout tests remain open. [Benchmark](M101_PERFORMANCE_BENCHMARK.md) |
| 16. Regression | Met locally | T0 and T1–T3 at nominal temperature are bit-identical to M9.1 for 768 cases and 393,216 samples per model. Baseline CTest and web tests included. [Regression](../artifacts/m101/reference-regression.json) |
| 17. Coefficient provenance | Met | Catalog parameters, constants, derived quantities, hypotheses and missing data are explicitly documented. [Catalog](M101_THERMAL_PROFILE_CATALOG.md) |
| 18. Preserve default voicing | Met | The default configuration continues to be GP-AC at the nominal Reference. Engine E remains a separate published engine. [Model](M101_THERMAL_PARAMETER_MODEL.md) |
| Musical approval | Open | User audition and preference are pending. Listening files use synthetic DI. [Listening guide](M101_LISTENING_GUIDE.md) |

## Regenerating evidence

Build native Release and the lab WASM. Run `m101-lab bench` to generate the component CSV and gzip it, and `m101-lab rebias` for the search sweep. Run `m101_spice_transient.py` with ngspice, the nominal `m9-probe`, and `m101-lab`. Run `m101_voicing.py --lab <m101-lab>` and repeat with `--mechanisms-only` for the current ablation. `m101-lab bias-domain` generates the 65-point resistor maps. `m101_pickup.py` regenerates the pickup response and measures attacks after rendering the listening pack. `m101_charts.py` generates the data displayed in Research from those results. The scientific scripts use Python 3 and NumPy.

`m101-thermal-bench stress` covers the native stress grid. Run `stationary` for the rate/oversampling matrix and `transition` for bounded search and switching measurements. For comparison binaries, compile `m101_bench.cpp` with `M101_M91` against M9.1 or with `M101_AUDITED` against the audited M10.1A, using the corresponding source include directory and native core library.

Use `m101_regression.py` with independently linked baseline and current `m91-baseline-probe` programs. Run `m101_equivalence.mjs` with the native `m101-abi-fixture` path after syncing the WASM built by `scripts/build-wasm`. The script checks that the module bytes equal the laboratory copy. The two `m101-*.spec.ts` browser fixtures cover actual browser/native Web Audio paths and reproduction of the listening pack.

The [known limitations](KNOWN_LIMITATIONS.md) apply to interpretation and use. [Evidence directory](../artifacts/m101/)
