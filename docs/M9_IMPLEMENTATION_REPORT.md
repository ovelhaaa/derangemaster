# M9 implementation and delivery status

Reference requested: f7f00e7a7a2afc282d1d6a1728f8001e565dad1d. Effective baseline: a39f2f1215ce5daf9c9cbf5358fe003da888e689 (merged PR #3), including 62481bc and 1ebc0be review fixes. PR head Native and WASM CI both passed. Hosted offline-worker metadata independently confirms clean M8.1 at a39f2f1; see deployment.json. Earlier M8/M8.1 quantitative artifacts are retained; corrected old dynamic-region labels identify their separate steady stimulus.

Branch: codex/m9-physical-pickup. Untracked user research PDFs/manifests/download scripts are untouched and excluded from commits. No new default voicing, transistor parameters, thermal/junction-charge/transit-time model, VST3 or solver rewrite is introduced.

Implemented: physically coupled passive RLC/pots/tone/cable; signed inductor companion; 2x2 Newton; known-load ngspice/analytic/energy qualification; source ABI v3 with old imports selecting legacy; finite validation and atomic rollback; fixed-topology state reanchor and ideal-endpoint handling; guitar panel, editable/savable hypotheses, source telemetry and calculated fixed research curves; listening references; offline regularized DI estimate; native/WASM and Chromium/Firefox source tests.

Quantitative anchors: 21 linear ngspice cases; max AC complex error 4.45e-16, step voltage error 0.197 mV. Native/WASM passive volume/tone trace max difference 8.64e-15 FS across 7,680 samples/20 updates at 8x. Legacy GP-AC multitone WAV is bitwise identical to separately compiled baseline (SHA-256 b3f35c9a66c23e9d7edca1c45741fe9cd6f37a68744f282096b46fe325287671). Twelve native tests include 64 sparse extreme source cases; 25 Vitest tests, one build metadata test, and 42 Chromium/Firefox tests passed (6 explicit long-soak/render skips); see verification.json.

| Acceptance item | Status / scope |
|---|---|
| 1–4: physical coupled network, dynamic transistor load, Newton dimension, pot impedance | Implemented; small signal/selected nonlinear fixtures; broader measured guitar evidence remains open |
| 5: independent linear validation | 21 ngspice AC/step/energy cases; isolated-stage and impulse/impedance suite incomplete |
| 6: nonlinear characterization | Selected multitone/Range/cable/Character grids; full musical/profile/Boost/bias grid incomplete |
| 7: legacy | Bitwise nominal fixture, old engines/tests and old import semantics retained |
| 8: interface | Physical controls and editor available; scientific curves are fixed labeled nominal references |
| 9: Native/WASM | Passive 8x automation trace + endpoint/rollback tests; full cross-product not certified |
| 10: cost | Native and browser raw benchmarks; stack measurement and high-Q replay convergence remain open |
| 11–12: comparisons/cleanup | Listening references and synthetic electrical comparisons; no perceptual approval |
| 13: DI semantics | Explicit domains, duplicate-coloration warning, separate capture estimate |
| 14: inversion | Offline bounded experiment; realtime disabled; target-output and real-DI validation incomplete |
| 15: default sound | Legacy remains initial; no musical winner selected |

Additional partial criteria: full passive+GP SPICE transient covers one configuration only; no in-app capture editor/inverse response comparison; no length-based cable editor; bounded Character policies investigated but not deployed as a new default; 16,384-sample candidate replay is provisional for new extreme networks. Full device realtime/no-dropout and user listening qualification remain outstanding. This report describes an engineering delivery for review, not completion of every M9 research grid.

Reproduction: configure/build Release; ctest; build WASM using scripts/build-wasm; npm build/test/test:browser in web; run m9_validate.py, m9_transition.py, m9_coupled_spice.py, m9_interaction.py, m9_science.py, m9_di_validate.py and m9_equivalence.mjs. Source comments and dedicated reports specify units, hypotheses and limits. Do not use --reuse on transition validation unless its existing SPICE output is from the same fixture.
