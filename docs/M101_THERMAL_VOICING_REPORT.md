# Thermal voicing and distortion characterization

The 426 runs use the GP-AC circuit at 192 kHz before the oversampling filters. The data report the Hann-demodulated fundamental and harmonics 2–10, THD, H5–H10 energy, two-tone products in volts and relative to the fundamental, port voltage/current magnitude, collector excursion and mean drift, asymmetry, compression, estimated 1 dB headroom, wave-region proxies, and burst recovery. The results are electrical measures. The candidate names identify conditions for a listening comparison. [Full measurements](../artifacts/m101/thermal-distortion.json) · [Reproduction tool](../tools/analysis/m101_voicing.py)

## Model ablation and amplitude

At 40 °C, for OC44 #2 with Legacy, 4.7 nF and 350 mV at 1 kHz, T0 gives 21.541 dB gain and 46.426% THD. T1 gives 21.506 dB and 46.130%. T2 gives 21.742 dB and 42.389%. T3 with beta exponent zero reproduces T2. With beta exponent +5, T3 gives 21.797 dB and 42.762%. That exponent is an explicit sensitivity hypothesis. The separate current-law ablation retains one nominal prefactor group while scaling the other, with thermal voltage active in both. At 40 °C, scaling transport alone moves OC44 #2 Vc to −6.318 V, scaling leakage alone gives −6.852 V, and their combined T2 gives −6.350 V. For AC128 #1, the corresponding results are −5.275, −5.782 and −4.082 V. These effects combine through the nonlinear circuit equations. [Transport and leakage ablation](../artifacts/m101/thermal-mechanisms.json)

Fundamental gain, compression and the H2–H10 distribution vary across the 10–750 mV sweep. For OC44 #2 at 1 kHz, 200 mV is the first sampled point reaching at least 1 dB compression versus the 10 mV case at every tested temperature. The 7-point frequency sweep uses 82.4 Hz to 3.5 kHz with a 10 mV drive. The headroom result describes the sampled amplitude grid.

## Four bias conditions

At 350 mV and 1 kHz on OC44 #2 with Legacy and 4.7 nF, the 40 °C comparison gives:

| Condition | R2 | Vc DC | Gain | THD | Driven mean Vc shift |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · Reference and original bias | 68.000 kΩ | −6.6107 V | 21.541 dB | 46.426% | +0.326 V |
| B · Warm uncompensated | 68.000 kΩ | −6.3501 V | 21.742 dB | 42.389% | +0.210 V |
| C · Warm with A collector bias | 59.903 kΩ | −6.6107 V | 21.550 dB | 45.479% | +0.351 V |
| D · Reference with B collector bias | 77.110 kΩ | −6.3501 V | 21.726 dB | 43.354% | +0.180 V |

In this fixture most of the gain change from A to B is also present from A to D. The harmonic and driven-bias residuals show remaining differences after matching the collector voltage. Each R2 change also changes the input network, so the experiment conditions do not uniquely decompose the mechanisms. Unresolved AC128 #1 C/D points are recorded in the rebias sweep and excluded from matching comparisons.

## Character and pickup

For OC44 #2 at 350 mV two-tone drive, the relative four-product IM measure at reference and 40 °C is 60.224% / 55.879% at 0 Ω, 37.733% / 33.428% at 220 Ω, and 21.642% / 17.932% at 470 Ω. Gain changed by +0.190, +0.304 and +0.295 dB respectively across the same temperature change. Degeneration reduced absolute IM and gain in these cases. Its effect on the temperature difference depends on the metric. 1 kΩ and 100 Ω are also in the matrix. The bypass resistor is in series with the capacitor and has no DC stabilizing effect.

The small-signal 22 nF, 220 Ω, 60%-volume passive tests show moderate thermal changes in the coupled input response. For example the 1 kHz port impedance magnitude is 26.97 kΩ at reference and 27.20 kΩ at 40 °C in the SC and HB runs. At 500 Hz and 500 mV peak, HB volume 60% gives 1.07 dB output gain at reference and 1.21 dB at 40 °C. At full volume the same setting gives 18.91 and 19.01 dB. At 30% volume gain is −6.29 and −6.18 dB. This is a strong physical volume cleanup with a smaller temperature shift. A 65,536-sample central impulse difference adds a 2.93 Hz bin-spacing response measurement, port impedance magnitude and phase, and measured output peaks for 10/22 nF. At 22 nF, 220 Ω and full guitar volume, the combined output peaks near 727 Hz for SC and 513 Hz for HB, with broad filter Q of about 0.34 and 0.44 at reference. The strongest sampled peaks remain in the same bins at 40 °C with Q of 0.34 and 0.43. The pedal-input terminal response has no local peak in the 400 Hz to 12 kHz window at full volume in these two cases. The output peaks describe the coupled network and include the pedal filters.

The same synthetic hard pluck provides a 20 ms attack and a 60–120 ms body window. The attack/body RMS ratio is +0.27 dB at Reference, +0.19 dB Warm Uncompensated, +0.30 dB Warm Rebiased and +0.56 dB for the 35 °C AC128 candidate, using the Direct raw monitored files. These four observations depend on the selected string model, source and circuit. [Coupled response summary and attack metrics](../artifacts/m101/pickup-interaction.json) · [Complex port data](../artifacts/m101/pickup-impulse-response.csv.gz).

## AC128 #1 near the hot endpoint

At 350 mV, 1 kHz and 220 Ω, gain rises from 17.59 dB at reference to 18.57 dB at 35 °C and drops to 13.96 dB at 45 °C. At 50 °C it reaches −17.37 dB in this fixture while collector DC is −2.519 V. At 45 °C, gain compression versus 10 mV is about −5.03 dB. The nominal DC collector voltage remains recoverable within the chosen R2 range up to the sampled 35 °C point, depending on the cold/warm branch. A low gain or DC shift alone does not establish gating or forward saturation. The percentage with both Veb and Vcb positive and the percentage below 1% of DC Ic are reported separately.

At 750 mV burst drive with 220 Ω the last sample exceeding 1% of driven output reaches 23.52 ms after release at reference, 27.66 ms at 40 °C, and 32.01 ms at 50 °C. Collector recovery within ±1 mV is still beyond the 115 ms observation interval in those three bursts. The 35 °C controlled candidate captures changed bias and gain before the steep hot-end loss. The 40–50 °C comparisons explore increasingly reduced headroom without a musical quality label.
