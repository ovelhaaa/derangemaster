# Coupled Nodal DK architecture

`PassivePickup` belongs to CircuitParameters and is disabled by default. Its source stamps are shared with a known-load qualification harness. Engines A–D can use the network; Engine D is the musical investigation target. Engine E rejects passive mode, preserving its independent published netlist.

Two extra guitar voltage nodes and one series inductor MNA current unknown augment the linear network. Fixed capacities: MNA dimension 24; source constraints 12; reactive slots 9 (up to eight capacitors plus one inductor); probes 9. No dynamic allocation or matrix rebuilding occurs in the sample loop. The nonlinear residual, Jacobian and Newton dimension remain two. Existing iteration/guard/recovery policies remain unchanged.

Compatibility names `numCaps`, `gC`, `vcLast`, `icLast` remain internal. For the final inductor slot their units are respectively reactive count, ohms, amperes and volts. Matrix metadata explicitly identifies that slot and guitar cap indices. Do not interpret its values as capacitor charge.

Source ABI extension v3 has size 216 and alignment 8. First 128 bytes are v2; v1 remains at offset zero. Offsets: extensionVersion 128, structSize 132, passiveEnabled 136, volumeTaper 140; doubles Rp 144, L 152, Cp 160, volume R 168, volume position 176, tone R 184, tone position 192, tone C 200, cable C 208. All physical values use SI units. Static assertions cover every offset. Validation and candidate preparation precede one atomic commit. Bad sizes, flags, nonfinite/out-of-range values, invalid Engine E combinations and failed matrices reject without replacing active state.

Full v1/v2 imports explicitly select legacy source; missing web pickup data also means legacy. v3 roundtrips retain independent guitar values. Standalone old setters retain their existing semantics. Editing inactive guitar values alone has no matrix rebuild or audible state effect, tested bitwise.

Legacy dynamic ABI retains its five historical slots; source probes have a separate query. Source telemetry reports last internal sample, not peak/continuous waveform. It is not a realtime impedance estimate.
