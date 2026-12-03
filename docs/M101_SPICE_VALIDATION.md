# Independent thermal SPICE validation

## DC

The reproducible `tools/analysis/m101_spice_dc.py` builds separate ngspice behavioral-GP netlists using nominal catalog parameters from `m9-probe`, but computes T2's temperature transformation independently inside SPICE from the nominal values. The SPICE solver uses neither the native Jacobian nor the DK matrices. It compares base, emitter, collector, internal Veb and internal Vcb with the native sweep. The electrical network is Legacy, 9 V, nominal 68 kΩ R2, GP-AC, no signal. Capacitors are open at DC. The 12 cases are OC44 #1, OC44 #2 and AC128 #1 at 10 °C, 23.3 °C (reference), 40 °C and 50 °C.

On Windows with ngspice 47, the maximum absolute difference across the five voltages and 12 cases was **0.1891 µV** (AC128 #1, 10 °C). The acceptance threshold in the script is 100 µV. Some behavioral runs used ngspice's dynamic gmin stepping; see the retained logs. The JSON, generated netlists and logs are in `artifacts/m101` and `tests/spice/m101`. Native CI repeats this comparison using its installed ngspice.

As a distinct comparison, each case also uses a standard ngspice PNP with nominal catalog parameters, TNOM=23.3 °C, TEMP set once, EG=0.66 eV, XTI=3 and XTB=0. No pre-transformed parameters are supplied to that model. Its external collector voltage differs from the native behavioral result by approximately 0.101–0.602 mV across these cases. Differences are expected because of model equations and temperature conventions, including anchored nominal Vt; this comparison does not isolate which convention caused each difference. Standard-model output is reported without an identity assertion.

Reproduce from a Release build: `build/m101-dc-sweep > artifacts/m101/dc_t2_uncompensated.csv`, then `python tools/analysis/m101_spice_dc.py --ngspice <path> --probe <path-to-m9-probe>`. The DC comparisons qualify the sampled mathematical models. Specimen thermal behavior requires independent measurements.

## Nonlinear transient fixtures

Seven independent ngspice 47 transient fixtures exercise OC44 #1/#2 and AC128 #1, 10/23.3/30/40/50 °C, Legacy and both passive pickups, 0/100/220/470 Ω, 4.7/22 nF, small sine, larger sine, multitone and bursts. The netlists use nominal catalog data and recompute T2 in the behavioral expressions. They solve the full circuit including terminal resistances, junction caps and passive pickup branches. ngspice samples the 12 ms waveforms with trapezoidal integration, maximum steps of 1/3 and 1/12 of the 192 kHz core step, and reltol 1e−7 and 1e−9. The native circuit is compared at 192 and 384 kHz before oversampling filters. Bursts switch off at 4 ms.

| Case | Max output error 192 kHz | Max output error 384 kHz | SPICE reference refinement max |
| --- | ---: | ---: | ---: |
| OC44 #1 10 °C Legacy / 10 mV sine | 1.726 mV | 0.0361 mV | 0.00657 mV |
| OC44 #1 reference passive SC multitone | 0.1853 mV | 0.0462 mV | 0.00888 mV |
| OC44 #2 30 °C passive HB sine | 0.1619 mV | 0.0402 mV | 0.00901 mV |
| OC44 #2 40 °C Legacy / 750 mV burst | 23.203 mV | 9.237 mV | 0.305 mV |
| AC128 #1 30 °C passive SC burst | 0.1549 mV | 0.0384 mV | 0.01345 mV |
| AC128 #1 40 °C passive HB multitone | 0.1657 mV | 0.0410 mV | 0.01145 mV |
| AC128 #1 50 °C Legacy burst | 10.602 mV | 1.008 mV | 0.05694 mV |

The output residual decreases with core step refinement in every fixture. This shows a substantial discretization contribution, particularly in the larger bursts. The 192 kHz AC128 #1 50 °C fixture has about 2.18% relative windowed spectral error in a low-output regime. The 40 °C OC44 #2 peak residual remains 9.24 mV at the doubled rate and merits attention when interpreting short transients. The maximum, RMS, windowed spectral residual, DC error and burst recovery errors accompany signed junction voltages and currents, absolute voltages at the intrinsic terminals, C1/C2/C3 and pickup capacitor voltages, and pickup inductor current. The equivalent physical waveforms are compared before oversampling filters. End-to-end audio filter behavior is exercised separately by Native/WASM parity. [Transient metrics](../artifacts/m101/spice_transient.json) · [Netlists](../tests/spice/m101/transient/) · [Reproduction tool](../tools/analysis/m101_spice_transient.py)
