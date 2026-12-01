# Processing cost and realtime limits

Raw performance.csv covers 48/96 kHz, 1/2/4/8/16x, legacy and passive, inside existing 2 MHz internal limit. It records ns/base sample, preparation us (matrix+DC, not an isolated LU measurement), iterations, nonlinear evaluations, regularization/backtracking/recovery/failure counts, and object sizes. Multiply ns/sample by 128 for an estimated 128-sample DSP-only block; this excludes JS, scheduling, telemetry and browser graph.

Representative final single-pass 48 kHz/8x: current legacy 2.256 us/sample, passive 2.511 us/sample (11.3% higher in this run). At 96 kHz/16x: 4.969 versus 4.970 us/sample. These are observed host timings, not portable budgets. Concurrent host activity and no CPU affinity limit conclusions. Regenerate before making a strict realtime claim.

baseline-performance.csv and current-legacy-performance.csv use the same separate legacy harness with five repeats each, compiled against archived a39f2f1 and current core respectively. They separate historical core comparisons from source-topology comparisons. Native compilation is GNU 14.2 Release on Windows. Object sizes and timing are architecture-specific. Stack capacity is explicitly bounded by fixed arrays, but compiler maximum stack-use measurement is still outstanding; no claim of certified stack headroom is made.

Browser artifacts distinguish stable playback, volume, tone, Character, profile, A/B and 4x phases in Chromium/Firefox. 8x remains a listening reference and 4x the performance alternative. Callback observations/overrun counts do not prove absence of physical dropout. No audio device loopback, long physical soak or comprehensive high-Q replay convergence is certified.
