# Physical automation policy

Research offers independent integration and Character slew choices. Default remains original integration, slew off, 20 Hz physical update ceiling. The same validated latest-request queue, digital-only path and structural candidate state machine remain in use.

Experimental live slew operates on effective Rbypass in ohms at 3 ohm/ms. At each allowed boundary its maximum increment is 3000/updateHz ohms. Selectable rates are 20/30/60/100 Hz. It does not rebuild matrices per sample. At 100 Hz a 47->470 ohm ramp requires fifteen increments, about 150 ms subject to quantum scheduling. At 20 Hz its larger staircase is deliberately visible; it is not claimed to be an optimized musical rate. Near-target changes snap exactly to the known target rather than asymptotically failing to confirm.

Requested circuit, applied intermediate R, and final acknowledged request ID are distinct. Intermediate applications do not acknowledge completion. The latest valid request replaces an unfinished ramp; older IDs cannot overwrite it. Validation occurs before queue replacement. An invalid request retains the last applied valid state and cannot poison the matrix/state transaction. Source endpoint/topology changes bypass this simple resistance ramp and retain replay/crossfade.

Presets export requested slot targets during a transition. They do not export an arbitrary intermediate resistance. Research integration/rate/slew policy is session-only, separate from circuit presets; listening records include the confirmed policy and physical applied/requested values. Offline preset rendering retains the original policy unless explicitly rendered by the research scripts.

Offline independent SPICE experiments also test the M9 30 ohm **per 1 ms step** trajectory. This is a different, ten-times-faster trajectory than the bounded live 3 ohm/ms policy. Its reference reproduces the exact staircase. Results cannot be attributed solely to integrator damping or used as direct qualification of the live ramp. The listening pack uses the live 30-ohm-per-10-ms staircase.

Linear/logarithmic resistance, Character-domain, exponential and sensitivity-based ramps have different endpoint and perceptual semantics. Only bounded linear physical resistance slew is implemented. No universal ranking of these unqualified alternatives is asserted. Bias, physical Boost and interior Volume/Tone retain bounded coalesced updates; they are exercised in browser comparison but do not acquire an unqualified generalized slew. Ideal guitar endpoints retain structural transitions.
