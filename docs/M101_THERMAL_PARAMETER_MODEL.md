# M10.1 preliminary thermal parameter experiment

Baseline: merge `eae5a3b7a75c1b0fa41a6490ebcd4d3efb91408f`, whose second parent is M9.1 `373286aaad436da677d3e2e1bf60d1cfaec27623`. The existing circuit, integration policies, ABI, presets and default sound do not call this experimental function.

`thermalGummelPoon` takes a nominal catalog profile and returns a separate GP parameter value. T0 copies it; T1 changes only Vt; T2 additionally changes Is, Ise and Isc; T3 additionally changes beta. The experimental C++ circuit and engine controls can apply it to GP engines; it is not exposed in the product ABI or UI. Engine E is not transformed. Reference temperature and the Reference model return the original parameter values exactly. Invalid inputs and unrepresentable scaled currents fail without writing the output. Thermal calculations are outside the sample loop.

Vt is anchored as `Vt_ref * T/Tref`, preserving the published 25.5 mV rather than replacing it with kT/q. At 296.45 K, kT/q is approximately 25.546 mV, a difference of about 0.046 mV. T and Tref are kelvin. The catalog source values, individual model fits and the missing AC128 Ceb are recorded in [the existing profile catalog](TRANSISTOR_PROFILES.md); these are single-temperature fits, not thermal characterizations.

For a positive current, this experimental sensitivity model calculates `log(I/Iref) = X * log(T/Tref) + E/kB * (1/Tref - 1/T)` using E in eV and kB in eV/K. Ise and Isc use their own E and X and their resulting log ratios are divided by Ne and Nc respectively. Zero remains zero. This particular leakage law is a hypothesis, not a claim of equivalence to ngspice or a measurement of ICBO or ICEO. The default equal activation energies are merely an explicit starting scenario; they do not mean the physical mechanisms are identical. Beta uses `(T/Tref)^XTB` only in T3; the initial XTB is zero.

| Quantity | Initial value | Provenance |
|---|---:|---|
| Reference temperature, nominal GP and EM parameters | per catalog | Published fitted values, based on measurements at one temperature |
| k and q | exact SI definitions | Published physical constants |
| Transport activation energy | 0.66 eV | Hypothetical effective value motivated by the approximate room-temperature Ge bandgap, not a fitted transistor activation energy |
| Ise, Isc activation energies | 0.66 eV each | Hypothetical, independently adjustable |
| Transport and leakage exponents | 3 | Hypothetical sensitivity starting values, not measured device coefficients |
| Beta exponent | 0 | Assumed baseline, not measured |
| Rb, Re, Rc, Early and knee parameters, emission coefficients and capacitances | unchanged | Assumed temperature-independent for this preliminary experiment |

The ngspice [temperature analysis documentation](https://nmg.gitlab.io/ngspice-manual/introduction/analysisatdifferenttemperatures.html) and [BJT parameters](https://nmg.gitlab.io/ngspice-manual/bjts/bjtmodels_npn_pnp/gummel-poonbjtparameters_incl_modelextensions.html) describe its conventions. The Ge [band structure reference](https://www.ioffe.ru/SVA/NSM/Semicond/Ge/bandstr.html) lists approximately 0.66 eV near room temperature. The [DAFx paper](https://www.dafx.de/paper-archive/details/WArE-_jX9kqCS3vD56Vyxg) and [companion material](https://bholmesqub.github.io/DAFx17/) are the source of the nominal characterization. No assertion is made that the above hypothesis matches either SPICE's temperature scaling or an individual transistor across temperatures.

The test suite checks all eight catalog profiles for exact reference recovery, the specified transport ratio, cold/hot monotonicity for this particular hypothesis, reproducibility from the nominal profile, rejection rollback, and one finite-difference Jacobian point at 50 °C. Circuit tests additionally exercise state transfer and bounded rebias in a limited set of cases. This does not qualify a complete operating range or establish agreement with SPICE or hardware. UI, listening, benchmarks, browser/WASM equivalence and independent validation remain future work. See [bias drift](M101_BIAS_DRIFT_REPORT.md) and [rebias](M101_REBIAS_ALGORITHM.md).
