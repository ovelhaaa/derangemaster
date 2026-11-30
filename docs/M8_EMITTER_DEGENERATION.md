# M8 — Emitter degeneration and bypass voicing

Topology implemented in the actual Nodal DK resistor/capacitor incidence matrices:

```text
Emitter ---- R3 (3.9 kOhm) ---- Ground
    |
    +---- Rbypass ---- C2 ---- Ground
```

For Rbypass=0 the original capacitor incidence is retained exactly. A positive resistance creates a distinct bypass node and stamps a physical resistor between it and the external emitter. C2 connects that node to ground. Open bypass removes the branch and its capacitor state; it is not an invalid or tiny capacitance. The implementation preserves up to five capacitor states, remapping/resetting them on structural changes. Junction capacitance models remain unchanged.

The branch admittance is:

`Yb(s) = s C2 / (1 + s Rbypass C2)`.

Thus `Yb(0)=0`: the series RC branch has no steady DC current and leaves the nominal DC network unchanged in this ideal capacitor model. At high frequency, its impedance tends to Rbypass; together with R3 this leaves finite local emitter degeneration. With no branch, emitter impedance is R3. This is physical feedback, not a post-output gain scalar. The added node remains attached through the resistor when the DC capacitor is opened, avoiding a floating DC unknown.

Experiments: C2=100 nF, 470 nF, 1, 2.2, 4.7, 10, 22, 47, 100 uF and true open; series R=0, 47, 100, 220, 470, 1000, 2200 Ohm and open branch. R3 remains nominal. `emitter-sweep.json` contains their 500 Hz / 350 mV measurements. Native tests check DC invariance within 1 uV across the connected C/R grid, finite stressed output, zero failures in that grid, open-state count and rollback. All engines/profiles also prepare and transition with the extension; Engine E deliberately retains its independent published calibrated topology and ignores this nominal-network extension.

Candidate C uses 47 uF + 220 Ohm: Vc remains −6.610718 V and THD falls from 29.56% to 15.63% at the selection stimulus. The choice minimizes distance to half nominal THD among the tested series resistors. D combines this resistor with B's bias and measures 10.51% there. E changes C1 to 22 nF, retaining C's partial bypass, and reaches 45.56% on the same sine. This explicitly demonstrates that increasing bandwidth/body can increase excitation and distortion; E is not labelled smoother.

Independent C2/R/bias sweeps precede the selected combinations. `candidate-response.json` and its plot show small-signal response; `dynamic-character.json` shows intermodulation lines, collector motion and recovery. This is one-at-a-time exploration plus selected interactions, not a complete global sensitivity/interaction optimization.

![Candidate response](../artifacts/m8/candidate-response.png)

The Advanced Circuit panel exposes the branch enable switch, capacitance and series resistance. Worklet changes use candidate preparation, warmup, aligned crossfade and commit. Core oversampling latency is unchanged by the topology.
