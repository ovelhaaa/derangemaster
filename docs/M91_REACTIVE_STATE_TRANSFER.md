# Physical endpoints and companion histories

Let h be the actual internal timestep, theta in [.5,1], beta=(1-theta)/theta. At fixed C, define g=C/(theta*h). Capacitor companion equations are:

```
i[n+1] = g*v[n+1] - H[n]
H[n]   = g*v[n] + beta*i[n]
H[n+1] = (1+beta)*g*v[n+1] - beta*H[n]
q = C*v; stored energy = C*v*v/2
```

At fixed L define r=L/(theta*h). Inductor equations, with the existing signed history convention, are:

```
v[n+1] = r*i[n+1] + H[n]
H[n]   = -r*i[n] - beta*v[n]
H[n+1] = -(1+beta)*r*i[n+1] - beta*H[n]
flux = L*i; stored energy = L*i*i/2
```

Theta=.5 gives the established trapezoidal histories; theta=1 gives BE, which does not retain the old conjugate current/voltage in the incoming history. Conversion copies physical vC and iL exactly and reconstructs H. It must not copy old numeric H to matrices with different coefficients. Returning to trap uses the last **computed** BE current/voltage, not a stale pre-event value.

The original-policy resistance reanchor is retained for its established Character/pickup edits. Event-enabled research extends reanchoring to other fixed-storage physical updates (including Bias/Boost), so theta histories use the new algebraic conjugates as well. The resistance reanchor first solves algebraic consistency at the frozen physical storage endpoint with the new resistance. It can change capacitor current and inductor voltage instantly. That is allowed physics; vC and iL stay fixed where topology permits. The localized step follows this reanchor, rather than integrating twice at the switching instant. Native tests check all nine storage slots, repeated events, invalid/nonfinite values and interruption. Legacy ABI exports only five capacitor pairs; the extra source probe includes pickup current and does not masquerade as a full-state payload.

Ideal endpoint constraints, zero resistance bypass, changed L/C and different pickup topology remain structural. No arbitrary epsilon resistor is substituted for an ideal short. Replay represents a virtual configuration replacement; it is not claimed to conserve individual charge/flux across instantaneous component or topology changes. Partial state transfer across those changes is not enabled.

This separation is sufficient for constant storage. Future nonlinear C must formulate q(v) and its history consistently; substituting a voltage-dependent C into these linear formulas would not establish charge conservation. No new germanium charge or thermal equations are included.


For offline equivalence, research API v1 `rangemaster_get_research_storage_state` reads the live core endpoint after a processed block: 9 storage coordinates, 9 conjugates, 9 histories (27 doubles, constant stride 9; return value is the active storage count). Capacitor coordinates are V/A/A; the final inductor slot, where present, is A/V/V. Version/short-buffer failures write nothing. This getter is not polled by the UI and does not replace the completed-block legacy telemetry cache. It proves all nine Native/WASM physical/history slots without changing the circuit config ABI or adding continuous capture cost.
