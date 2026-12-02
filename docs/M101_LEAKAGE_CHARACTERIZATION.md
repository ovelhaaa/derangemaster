# Thermal transistor bench and leakage characterization

Run `m101-lab bench` to generate the [42,408-row component dataset](../artifacts/m101/transistor-curves.csv.gz). The bench calls `thermalGummelPoon` and `evaluateGummelPoon` used by DSP. It covers all eight profiles at nine temperatures. C/BE curves give forward and reverse transport, total base/junction currents and nonideal residuals. Conductance is a central difference with a 1 µV perturbation. Transfer curves use Vec = 5 V. Output curves vary Vec and hold six intrinsic Veb values from −0.10 to +0.24 V. Both forward-biased junctions identify saturation. Curves with weak excitation illustrate cutoff with residual leakage. Varying Vec at fixed Veb shows Early dependence in the active region. The curves include effective beta only when abs(Ib) exceeds 1 nA.

## PNP sign convention and open-terminal fixtures

Veb = Ve − Vb, Vcb = Vc − Vb and Vec = Ve − Vc, using intrinsic voltages here. Positive Ic and Ib flow out of the collector and base, respectively. Positive Ie flows into the emitter, so Ie = Ic + Ib. The CSV SI quantities `If`, `Ir`, `Icc`, `Ibe`, `Ibc` are signed GP branch currents. Is is the catalog transport prefactor. Ise and Isc scale the nonideal junction terms. Total Ic includes transport minus the collector/base branch. Total Ib sums the two base branches.

- ICBO drives a fixed reverse Vcb and solves Ie = 0 for Veb with a bounded scalar bisection.
- ICEO applies fixed Vec and solves Ib = 0 for Veb with Vcb = Veb − Vec.
- Both report Ic with open-terminal residual at most 1 pA. Intrinsic applied reverse voltages are 0.25, 0.5, 1, 2, 3, 5 and 6 V. Series Rb/Rc drops are excluded from imposed voltages. The sweep stays below breakdown model extrapolation by design and supplies no breakdown or safe-operating rating.

At 40 °C and 5 V intrinsic reverse bias, OC44 #2 gives ICBO 1.679 µA and ICEO 192.376 µA. AC128 #1 gives ICBO 26.480 µA and ICEO 1.437 mA. These are signed collector currents of the circuit conditions. The dataset varies the separate leakage activation assumptions between 0.66 eV and 0.33 eV while keeping the transport hypothesis. Leakage and effective beta change with voltage and open-terminal feedback, so the prefactors alone cannot reproduce these currents.

## Circuit sensitivity at 9 V

`m101-sensitivity` records 132 independent DC calculations: OC44 #1, OC44 #2 and AC128 #1, at 10 °C, 23.3 °C, 40 °C and 50 °C, with a central T3 configuration and ten one-at-a-time changes. All 132 candidate calculations were accepted. The circuit uses Legacy, 9 V, 68 kΩ R2 and the nominal GP profile; see [CSV](../artifacts/m101/sensitivity_dc.csv). Reproduce by building `m101-sensitivity` and redirecting its output to that CSV.

These are deliberately hypothetical sensitivity scenarios, not measured coefficient ranges, statistical intervals or recommended device limits. The central values are transport E=0.66 eV and X=3, independent Ise/Isc E=0.66 eV and X=3, and beta X=0. One-at-a-time variants use transport E=0.55/0.75 eV, transport X=1/5, beta X=−3/+3, and Ise or Isc E=0.33/0.85 eV. The leakage changes act on the corresponding model parameters; they are not measurements of ICBO or ICEO. The spread reflects the arbitrary breadth of these scenarios and must not be interpreted as a probability distribution.

For OC44 #2 at 40 °C, relative to the central calculation, the collector-voltage differences were: transport E −65.56/+53.16 mV; transport X −31.14/+31.01 mV; beta X −1.34/+1.16 mV; Ise E +68.84/−53.29 mV; Isc E −50.05/+41.18 mV. Under these particular choices, transport and the two leakage energy assumptions dominate beta X at this operating point. Other devices, operating conditions or ranges may change that ranking. The CSV also records Ic and the effective Ise, Isc and BF values; it does not separate physical leakage currents measured in a test circuit.
