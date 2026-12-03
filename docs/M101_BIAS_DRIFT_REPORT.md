# Preliminary uncompensated temperature sweep

Reproduce with `cmake --build build --target m101-dc-sweep` and `build/m101-dc-sweep` redirected to CSV. The recorded [CSV](../artifacts/m101/dc_t2_uncompensated.csv) covers eight nominal GP profiles, Legacy source, nominal 68 kΩ R2, 9 V supply, 4.7 nF input, no bypass resistance and T2 hypothesis from [the model note](M101_THERMAL_PARAMETER_MODEL.md), at 192 kHz internal sample rate. All 104 attempted points from 0–60 °C plus the 296.45 K reference converged. The CSV is calculated data, not hardware measurements, and is not a confidence interval or qualification of the entire range.

For OC44 #2, 10 °C gives Vc −6.737070 V and Ic 0.226293 mA; at 296.45 K, −6.610718 V and 0.238928 mA; at 40 °C, −6.350055 V and 0.264994 mA; at 50 °C, −6.072023 V and 0.292798 mA. These are conditional on the assumed thermal coefficients and existing model. No universal direction of real-device drift is implied. See the dedicated [open-terminal leakage bench](M101_LEAKAGE_CHARACTERIZATION.md) and [independent SPICE comparisons](M101_SPICE_VALIDATION.md).

The test compares 768 fixed-control Reference configurations and 393,216 samples with a separately compiled M9.1 merge baseline on Windows GCC 14.2 Release. Both output files have SHA-256 `87e1316c410e59a7f2b06526490adede9b177769ee45074a6467369422e7d4211`. This covers the fixed-control probe, not every transition or platform. Activating each T1/T2/T3 at the reference temperature also gave bit-identical outputs for 512 samples in one OC44 #2 GP-AC test.


## Dense AC128 #1 operating point sweep

At 25, 30, 35, 40 and 45 °C the modeled collector is approximately −6.192, −5.675, −4.989, −4.082 and −2.891 V. At 50 °C it is −2.519 V. From 25 to 45 °C the dynamic traces include 2.5 °C increments and three Character settings. Rbypass is in series with C2 and supplies no DC stabilization. The observed collector-voltage match and feasibility apply to the chosen R2 bounds. [Bias matching](M101_REBIAS_ALGORITHM.md) · [Dynamic metrics](M101_THERMAL_VOICING_REPORT.md)
