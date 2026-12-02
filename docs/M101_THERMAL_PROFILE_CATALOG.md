# Thermal profile catalog

All eight GP profiles use a 296.45 K reference temperature and the published 25.5 mV nominal thermal voltage. The catalog retains each profile's independent fitted GP transport, leakage, gain, emission, Early, high-injection and terminal-resistance values. Each OC44 has its cataloged Ceb and Ccb. The AC128 Ceb remains absent because the catalog source supplies no value. Engine E uses the separate Holmes calibrated set. [Full transistor catalog](TRANSISTOR_PROFILES.md)

| Profiles | Nominal model source | Thermal information |
| --- | --- | --- |
| OC44 #1, #2, #3 | Holmes (2019), table 4.8 and capacitor data from table 4.3 | Reference and swept GP curves, circuit DC and C/D bias matching |
| OC44 DAFx17 | Holmes, Holters and van Walstijn (2017), table 1 | Reference and swept GP curves, circuit DC |
| AC128 #1 | Holmes (2019), table 4.8 and available capacitor data from table 4.3 | Reference and swept GP curves, circuit DC, C/D matching and fine dynamic exploration |
| AC128 #2, #3, #4 | Holmes (2019), table 4.8 and available capacitor data from table 4.3 | Reference and swept GP curves, circuit DC |

| Classification | Values and scope |
| --- | --- |
| Published nominal data | GP fit values, reference-temperature context and catalog junction capacitors |
| Physical constants | Exact SI Boltzmann constant and elementary charge. Their ratio supplies eV/K. |
| Derived quantities | Anchored effective Vt, current and beta scale factors, operating points, signed port currents, differential conductances, and effective Ic/Ib where defined |
| Engineering hypotheses | Independent Is/Ise/Isc activation energies at 0.66 eV and their exponents at 3. Default beta exponent 0. Sensitivity cases use alternate coefficients under explicit labels. |
| Unknown | Measured specimen-specific thermal coefficients, junction self-heating, temperature-dependent capacitance and breakdown behavior |

The laboratory accepts experimental energies from 0 to 1.5 eV and exponents from −10 to 10. Temperature is stored in kelvin. The 10–45 °C control range is exploratory for listening, with an explicit 0–60 °C experimental selector. Fixed grid qualification is recorded with model, profile and network. [Thermal model](M101_THERMAL_PARAMETER_MODEL.md) · [Numerical qualification](M101_NUMERICAL_VALIDATION.md)
