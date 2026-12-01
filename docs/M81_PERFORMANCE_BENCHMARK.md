# M8.1 performance measurements

Recorded on Windows, local Chromium/Firefox, 48 kHz and 8× reference quality. Browser versions are in each raw JSON. `web/browser/m81-performance.spec.ts` measures stable processing, Character, Drive, Bias, Range, A/B, transistor, IR and oversampling separately. Twelve parametric requests per phase are 100 ms apart; structural phases have two requests 2 s apart. IR selection has no DSP acknowledgement, so control latency is unavailable for that phase. This small run does not establish tail guarantees.

| Browser | Phase | Applied | Control P50 ms | Control P95 ms | Callback P99 µs | Over budget |
|---|---|---:|---:|---:|---:|---:|
| chromium | stable | 0 | None | None | 3000 | 35 |
| chromium | character | 12 | 6.600000023841858 | 9.5 | 3000 | 41 |
| chromium | drive | 12 | 8.299999952316284 | 11.100000023841858 | 3000 | 21 |
| chromium | bias | 12 | 3.399999976158142 | 10.799999952316284 | 3000 | 16 |
| chromium | range | 2 | 1966.7000000476837 | 1966.7000000476837 | 6000 | 1003 |
| chromium | ab | 2 | 5.800000071525574 | 5.800000071525574 | 3000 | 27 |
| chromium | transistor | 2 | 1817.5 | 1817.5 | 5000 | 1012 |
| chromium | ir | 0 | None | None | 3000 | 36 |
| chromium | oversampling | 2 | 1378.7000000476837 | 1378.7000000476837 | 4000 | 522 |
| firefox | stable | 0 | None | None | 3000 | 45 |
| firefox | character | 12 | 7 | 11 | 3000 | 26 |
| firefox | drive | 12 | 7 | 12 | 3000 | 27 |
| firefox | bias | 12 | 8 | 12 | 3000 | 27 |
| firefox | range | 2 | 1830 | 1830 | 6000 | 921 |
| firefox | ab | 2 | 10 | 10 | 3000 | 229 |
| firefox | transistor | 2 | 1917 | 1917 | 6000 | 948 |
| firefox | ir | 0 | None | None | 3000 | 107 |
| firefox | oversampling | 2 | 1375 | 1375 | 4000 | 477 |

Callback histogram resets before each phase in the final harness; 100 µs bins are upper-bound estimates. Check the raw file note to distinguish earlier cumulative runs. Clock quantization is measured and reported. No callback above budget is automatically classified as a physical dropout. Matrix/structural/coalesced counters are cumulative per instance; do not sum their snapshots. Rejections and non-finite/convergence diagnostics are available in raw telemetry. P99.9 from tiny request samples often equals maximum.

`m81-policy-comparison.spec.ts` compares the exact recorded M8 worklet source at `48cb4d4` with M8.1 scheduling on the **same M8.1 WASM core**. This isolates replay policy, not historical binary equivalence. The M8 request is structural (`transition-complete`); M8.1 applies positive resistance directly. See `benchmark-summary.json` for counts/latency. Catch-up depends on available input history: a young Chromium graph can coalesce much of a short burst before replay, unlike a full steady-history M8 soak. No favorable short-run result replaces the M8 60-second stress result or strict realtime qualification.

Reproduce: build/stamp WASM; `cd web && npm run build && npx playwright test m81-performance.spec.ts m81-policy-comparison.spec.ts`. Do not run competing browser suites during measurement. CI machines have different timing; experimental 50/100 ms targets are not product guarantees.
