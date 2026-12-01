# Independent SPICE qualification

`tools/analysis/m91_validate.py` derives new netlists in `tests/spice/m91/` without modifying M9 files. Reference behavioral GP terminal equations, OC44 #2 coefficients, Rb/Re/Rc and Ceb/Ccb are preserved from the M9 independently integrated netlist. ngspice solves full MNA, not native DK matrices/Jacobians. No arbitrary simulator BJT model is substituted.

Reproduce after building m9-probe:

```
python tools/analysis/m91_validate.py --ngspice /path/to/ngspice --probe /path/to/m9-probe --quick
```

Quick qualification selects Legacy and coupled Single Coil at .1 V, 500 Hz, 47->470 ohm, each with instant and the matched 30-ohm-per-1-ms staircase. For each trajectory compare trap dt/8 (reltol 1e-8), trap dt/32 (1e-9), and Gear dt/32 (1e-9); abstol 1e-14 and vntol 1e-10. Full mode additionally selects .01/.35 V. Method, step and tolerance change together in the tighter run, so it is combined refinement rather than an isolated tolerance-order estimate. Gear/trap agreement is a cross-method check, not a proof of exactness.

`validation.json` retains convergence maxima and all windowed errors. Compressed aligned reference/native traces and full logs accompany the executable netlists. A startup singular-matrix warning at tiny Rc is followed by successful ngspice dynamic-gmin stepping; it is retained in logs. The behavioral exp safety limiter is not exercised by the .1 V selected fixture; higher-amplitude equivalence requires further investigation.

The initial Legacy abrupt comparison yielded output-event maxima 0.323884 V original, 0.0925084 V BE, and 0.254507 V theta .55. Later summary/JSON is authoritative for the complete selected matrix. It is not a claim about all transistors, pickup profiles, ideal endpoint transitions, Character values, signal phases or output after the production decimator.

Additional independent linear RC/RL/RLC/multiple-time-constant fixtures use exact matrix exponentials with continuous sinusoidal forcing, four phases and two frequencies. They establish integrator properties independently of GP and exercise physical storage energy. The nonlinear ablation audit and Native/WASM tests add breadth but do not replace missing SPICE catalog coverage. AC128/other-OC44 and full source/Range/Character nonlinear SPICE grid remain explicitly partial.


Additional independent DC qualification (`m91_bias.py`) covers 54 operating points: OC44 #1/#2 and AC128 #1, Legacy/passive, Character 0/47/220/470, Range 4.7/22 nF, and selected Bias .8/1.2. The maximum node/junction voltage difference is 2.13316885e-07 V. Reference coefficients are exported from the preserved catalog; GP equations and MNA integration remain independent. Zero resistances use ideal zero-volt constraints. DC capacitances are open, so this does not qualify the missing AC128 Ceb or nonlinear switching/audio transients. A Vaf/Var swap in the initial generic DC generator was rejected by the error gate and corrected before these accepted records; the original M9 transient references used the correct orientation throughout.
