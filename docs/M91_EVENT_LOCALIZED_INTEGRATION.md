# Event-localized integration

`RangemasterCircuit::setEventIntegration(samples, theta)` is a research-only choice. Zero samples disables it; 1..4096 and theta .5..1 are accepted. `RangemasterEngine::setResearchIntegration(version, microseconds, theta)` uses separate research version 1, validates 0..1000 us and converts duration with ceil(us*internalFs/1e6). The existing config ABI v1/v2/v3 and preset schemas are unchanged.

Configuration prepares the normal and selected event matrix sets. MNA stamping uses companion coefficients C/(theta*h) and L/(theta*h), then reduces to the same two nonlinear ports. No factorization occurs while processing an individual sample. A successful fixed-storage parameter update arms a bounded event; structural changes retain DC initialization/replay at the worklet layer. Calibrated engine and changes to C1/C2/C3 are excluded from localized events. Research treatment of Bias/Boost is available but less qualified than Character.

On the next finite input sample, history is reconstructed from the stored physical endpoint. The nonlinear solver, limiting, safe hold and finite checks remain active. The duration decrements only after a successful sample commit. A failed solve does not consume integration time. On the following sample after the final event step, history returns to trapezoidal at the same physical endpoint. Neither conversion advances time. A new valid update supersedes remaining duration; invalid configuration/policy requests leave state and duration untouched.

`matrices()` continues to expose the nominal matrix set; physical `state()` is always the last successful endpoint. Research counters distinguish successful damping samples, events actually entered and alternate matrix preparations. Nominal rebuild count retains its established meaning. Telemetry occurs at the existing interval after processed blocks, not by polling inside the sample loop.

Alternative matrices increase transient stack pressure. WASM now reserves 256 KiB stack and enables `STACK_OVERFLOW_CHECK=2`, within the unchanged fixed 16 MiB module memory. An endpoint regression observed with the former 64 KiB stack disappeared with this setting; real WASM endpoint and Native/WASM policy tests gate the change. This is a configured bound, not a measured maximum stack-usage claim.

Original-policy baseline CSV captures are byte-identical to M9. No transistor coefficients, oversampling filters, gain scaling or latency are changed. See `artifacts/m91/baseline-regression.json`, numerical unit tests and `native-wasm.json`.
