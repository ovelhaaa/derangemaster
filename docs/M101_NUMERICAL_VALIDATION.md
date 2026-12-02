# Preliminary thermal transition checks

The native circuit test uses OC44 #2 and AC128 #1, Legacy and passive source, 220 Ω bypass resistance, an impulse plus a two-tone signal, repeated changes between 10 and 50 °C, and alternating bias trim 0.9/1.1. It additionally changes temperature while the explicitly selected experimental eight-sample integration event is active. In this limited fixture all updates succeeded, samples were finite, and diagnostic counters reported zero convergence and nonfinite failures. Original trapezoidal integration remains the default; the experimental event policy was enabled only for this fixture.

Thermal edits preserve the stored capacitor voltages and inductor current while re-solving algebraic state. Solver thermal limiting and the DC homotopy anchor are recalculated; the update is rejected without committing if a candidate solve fails. These tests do not prove click-free transitions, broad worst-case stability, zero realtime overruns, or native/WASM equivalence. The full requested stress matrix remains outstanding.

The analytical 2×2 GP Jacobian is also checked against central finite differences at three selected junction-voltage pairs, at 0 °C, 23.3 °C and 60 °C, for all eight profiles under the T2 hypothesis. This does not cover every guarded or strongly saturated region.
