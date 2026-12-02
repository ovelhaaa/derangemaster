# Thermal performance benchmark

Release GCC 14.2 on a Windows workspace provisioned with one logical CPU. Timings are medians of 31 control transactions and five repeated steady blocks per case. M10.1A is pinned to audited commit 1b4eef1. M9.1 is pinned to eae5a3b. The stationary run uses the Reference solver, OC44 #2, 220 Ω Character, Legacy/passive and 48/96 kHz at 4×/8×/16×. For T1–T3 the imposed temperature is 40 °C.

| Clocked operation | Legacy | Passive SC |
| --- | ---: | ---: |
| M10.1A joint rebias | 3,273 µs | 5,790 µs |
| M10.1B thermal transform | 0.4 µs | 0.5 µs |
| M10.1B isolated linear DC factor/projection | 8.4 µs | 14.9 µs |
| M10.1B nonlinear DC solve after factorization | 1.3 µs | 1.8 µs |
| M10.1B R2 search, nonlinear DC included | 861 µs | 1,173 µs |
| M10.1B isolated storage transfer on final matrix | 1.1 µs | 2.2 µs |
| M10.1B final apply of prepared R2, incl. rebuild, DC validation and transfer | 46 µs | 83 µs |
| M10.1B temperature-only commit, incl. DC and transfer | 3.0 µs | 5.2 µs |
| M10.1B whole rebias | 834 µs | 1,283 µs |

The full request improved about 3.9× in Legacy and 4.5× with passive SC. Linear and nonlinear DC phases were measured separately. The isolated transfer executes the production kernel with the final matrices and the state captured before the edit. The complete joint apply also includes the final DC check and candidate matrices.

The median per-base-sample cost over the 12 fixture combinations was 6.82 µs on M9.1, versus 6.94, 6.71, 6.49 and 6.96 µs on T0 to T3. These single-host timings include system variance and the different operating points. The median prepare cost ranged from 84 to 95 µs. Median Newton iterations per internal call were 2.13 for M9.1/T0, 2.12 for T1 and 2.12 for T2/T3. Steady audio uses stored GP parameters. The native engine and circuit footprints increased 72 bytes to 16,016 and 9,480 bytes. Emscripten keeps the 16 MiB module memory and 256 KiB stack. Native GCC static frame reports for the tested build gave 17,728 bytes for the DC builder versus 39,536 for the dynamic builder, 864 for the search wrapper, 1,696 for the scan and 176 for the full ABI call wrapper. Frame sizes are per function and exclude other active frames and runtime overhead. [Stationary data](../artifacts/m101/stationary.csv) · [Transition data](../artifacts/m101/transition.csv)

## Reproduced state inconsistency

With localized integration disabled, start at 192 kHz, drive OC44 #2 for 100 samples and apply 40 °C with R2 compensation. The audited build preserved the storage values but its stored algebraic variables failed the final storage equations by up to **2.566 mV Legacy** and **5.667 mV passive**, with about 0.54 nA of inductor constraint residual in the passive case. In the final circuit the same calculation gives less than 1 fV at the capacitor constraints and zero at the measured inductor constraint. Storage values were unchanged in both versions. The following internal sample changed by +1.058 mV Legacy and −11.072 mV passive between versions. These are specific transition differences in unnormalized circuit output. Audibility and hardware dropout are separate questions.
