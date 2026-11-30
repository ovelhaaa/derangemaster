# M8 — Candidate catalogue

All candidates use GP-AC / OC44 #2 / 9 V / physical 10 kOhm pot at full boost / C2=47 uF / 8× oversampling. R1=470 kOhm, R3=3.9 kOhm, output coupling=10 nF, source=1 kOhm, load=1 MOhm. Only the listed physical values differ. No additional EQ or clipper enters the core.

| Candidate | C1 | R2 | Series bypass R | Vc DC | THD at 500 Hz / 350 mV |
|---|---:|---:|---:|---:|---:|
|A Original|4.7 nF|68 kOhm|0|−6.610718 V|29.56%|
|B Bias hypothesis|4.7 nF|90.281 kOhm|0|−6.000001 V|21.92%|
|C Partial bypass|4.7 nF|68 kOhm|220 Ohm|−6.610718 V|15.63%|
|D Controlled drive hypothesis|4.7 nF|90.281 kOhm|220 Ohm|−6.000001 V|10.51%|
|E Wide partial bypass|22 nF|68 kOhm|220 Ohm|−6.610718 V|45.56%|

Schematics are the original common-emitter network with the bias resistor shown above and the series RC emitter branch documented in M8_EMITTER_DEGENERATION.md. Nominal DC collector current is 0.238928 mA; B/D are approximately 0.300000 mA. A's float32 reference render compared bitwise equal before and after the topology addition (`nominal-regression.json`).

Selection rules are deliberately auditable: B approximates 75% of A's THD at one stimulus; C approximates 50%; D tests their combination; E changes C1 alone relative to C to explore bandwidth interaction. These rules select distinct hypotheses, not a musical ranking. No candidate has user approval or a “winner” label.

Machine-readable components / DC / harmonic arrays / residuals / diagnostics / measured render time: `artifacts/m8/candidates.json`. Small-signal frequency response and geometric headroom proxies: `candidate-response.json`. Two-tone products, burst compression, recovery and operating-region diagnostics: `dynamic-character.json`. Typical measured 0.75 s native renders were about 98–114 ms on this machine, but individual elapsed times are workload/scheduler sensitive and do not replace a deadline benchmark. Baseline whole-core benchmark is separately recorded.

Candidates are directly selectable in the web Distortion Character session, loaded as baseline A / candidate B with shared source and monitoring. Every candidate is also rendered at 0.1, 0.35 and 0.75 V peak. Direct/Cabinet versions have raw and RMS-matched files; the browser-generated Aux Amp + Cabinet pack has both levels too. Its empirical amp is explicit and separately documented.

The original default, all pre-existing engines and the separate Holmes calibrated engine remain available. Legacy v1 configuration application selects nominal C2/zero series resistance/connected bypass. M8 JSON adds the physical extension fields. No nominal engine was replaced.
