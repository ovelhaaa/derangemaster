# M10.2 experimental implementation and qualification

Branch `codex/m102-nonlinear-junctions` uses audited M10.1 commit `58af9b616880a9b185e61f89285bd80ff1cb21fb`. At preparation, PR #6 was open with green Native and WASM Actions and no approval or inline review threads. Its description was updated to summarize M10.1B. M10.1 integration and deployment await recorded approval. [M10.1 PR](https://github.com/ovelhaaa/derangemaster/pull/6)

| Acceptance criteria | State | Evidence |
| --- | --- | --- |
| 1–4. Voltage-dependent, charge-based law, continuation and analytical derivative | Qualified on tested bounds | [Charge law](M102_JUNCTION_CHARGE_MODEL.md), [Jacobian](M102_ANALYTICAL_JACOBIAN.md) |
| 5–10. KCL, discrete conservation, commit gating, no duplicate charge, linear limit and 2×2 solve | Qualified in native fixtures | [Conservation](M102_CHARGE_CONSERVATION.md), [DK](M102_NODAL_DK_INTEGRATION.md) |
| 11. J0 regression | Qualified locally | Byte identity against M10.1 across 768 cases / 393,216 samples per nominal, warm and cold recipe, plus 96 cases / 49,152 rebiased samples. [Hashes](../artifacts/m102/reference-regression.json) |
| 12–13. Independent component and full circuit | Qualified on sampled conditions | [SPICE and raw data](M102_SPICE_VALIDATION.md) |
| 14–15. Thermal and pickup interaction | Characterized for model hypotheses | [Thermal](M102_THERMAL_INTERACTION.md), [Signal characterization](M102_MUSICAL_CHARACTERIZATION.md) |
| 16. Cost and stress | Qualified on sampled configurations | [Benchmarks](M102_PERFORMANCE_BENCHMARK.md), [Oversampling](M102_ALIASING_AND_OVERSAMPLING.md) |
| 17. Musical relevance | Partial | Matched-level rendering and quantitative comparison are available. A listening judgment requires user feedback. |
| 18–20. Native/WASM, presets and Research lab | Qualified locally | ABI v5, real WASM module equivalence and Chromium/Firefox Worklet and offline fixtures. Public Pages deployment follows the repository's existing branch policy. [WASM architecture](WASM_ARCHITECTURE.md) |
| 21–23. Audition, hypothesis provenance and reference default | Qualified for availability | Six candidates and 24 WAV files. J0 stays the default. [Listening guide](M102_LISTENING_GUIDE.md), [Catalog](M102_JUNCTION_PROFILE_CATALOG.md) |

Research is available in the existing web lab and in the production build artifact. The native command-line tools and auxiliary WASM expose SI-valued study probes and J1/J2/J3 independently. Specimen C–V calibration, hardware audio-deadline measurements and user listening approval remain open.

## Reproduce

- Build and run CTest and web CI. For the audited J0 comparison build the older library and compile the current `m91_baseline_probe.cpp` against that library, then run `m102_regression.py`.
- Use the `m101-lab junction-trace` mode with `m102_spice.py` and `m102_characterize.py`. `m102_curves.mjs` writes C–V/Q–V and nominal anchors from the served WASM. `m102_plots.py` creates the web lab's offline circuit figure.
- Run `node tools/analysis/m101_equivalence.mjs <native-m101-abi-fixture> build-wasm/rangemaster_dsp.js v5` to compare the complete thermal/depletion recipe with the lab module.
- Run the browser listening pack regeneration from the [listening guide](M102_LISTENING_GUIDE.md).

[All M10.2 evidence](../artifacts/m102/)
