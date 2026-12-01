# Warmup qualification

Reproduce with `build/m91-bench warmup > artifacts/m91/warmup.csv` (platform executable suffix as needed). Network IDs are:

| ID | Fixture |
|---|---|
| 0 | Legacy |
| 1 | 5.8 kohm / 2.2 H passive SC hypothesis |
| 2 | 8.5 kohm / 4.5 H passive hypothesis |
| 3 | 8 kohm / 4 H passive hypothesis |
| 4 | High-Q stress: 1 kohm / 8 H |
| 5 | 1000 pF cable |
| 6 | Volume .1, tone exact zero |

All use 48 kHz/4x, GP-AC and the same absolute-time input trajectory. Each candidate starts from its own correct DC state and replays the final N base samples; compare the final 128 outputs and final physical storage endpoint to a 96,000-sample reference. This evaluates initialization history, not real-time catch-up cost. Source coefficient details are executable in `m91_bench.cpp`.

The experiment does not establish a universal minimum replay length. It does not sweep every oversampling factor, full catalog, all nonlinear excitations, spectral error or time-varying topology. Pole-only estimates are not promoted to an adaptive rule. The 16,384-sample default and replay fallback remain intact; structural latency is still a documented limitation.
