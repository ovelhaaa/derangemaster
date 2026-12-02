# M9.1 implementation report

M9 PR #4 was checked at head `68d453ca35656fccfd3a0f4e26774ac6eba4fc87`: Windows, Linux/sanitizers and WASM/web checks passed; both Codex findings were already corrected in that head. It was merged as `b6f4a77b71a0760e569f7201733adfe5b52e12b2`. M9.1 branch `codex/m91-dynamic-integration` starts at that merge. The original head remains recoverable. Previous tracked artifacts/reports and unrelated local reference downloads are preserved.

The M9 merge's [Pages deployment](https://github.com/ovelhaaa/derangemaster/actions/runs/46746141446) succeeded. Public HTML/worklet were fetched. The deployed WASM is byte-identical to the independently compiled original M9 WASM (SHA256 b3b6a864b2d0aca8e71b42e132f99b6effe0e47c67761f59856c0bf8fbf56c0a), confirming the published DSP baseline. Both obsolete review threads were resolved after verifying their fixes. See `artifacts/m91/baseline.json`.

Implemented: localized BE, a theta .55 alternative, explicit physical/history conversion, precomputed matrix sets, bounded event duration, separate research API v1, physical resistance slew and latest-target semantics, Research lab and measured-trace loader, listening session, exact linear fixtures, independent GP/SPICE step/method refinement, native/WASM and baseline regression, benchmarks/warmup tools, raw compressed traces and reproducible audio manifests. No new transistor physics or production sound selection is included.

The numerical inference is that stiff trapezoidal modes dominate the short excess transition error in the selected Character fixture. Algebraic jumps remain legitimate, state continuity alone does not eliminate the error, and the physical-only audit excludes input-gain/decimator changes as sole explanations. Independent finer-step SPICE, alternative-method behavior, solver residuals and junction-cap ablation should be considered together. An adjacent-output step alone is never a perceptual click score.

The first Legacy matched-trajectory result reduces immediate-window peak error from 0.323884 V to 0.0925084 V with localized BE; theta .55 yields 0.254507 V. The coupled passive abrupt case improves from 36.3272 mV peak / 6.50588 mV RMS to 1.75558 mV peak / 0.185601 mV RMS with BE8. In the matched passive stepped-slew case, trap/BE8 RMS is 0.996623/0.0256446 mV. See `validation.json` and measured-summary.json for complete windows and reference uncertainty. Original-policy captures are byte-identical to the M9 executable in Legacy, passive and original Character-transition traces. A separately linked 768-case baseline sweep (all eight profiles, Legacy/passive, 4.7/22 nF, Character 0/47/220/470 ohm, 4/8/16x, 48/96 kHz) checks 393,216 base samples: original and event-enabled/no-event policies are bit-identical to M9. Linux CI reproduces this comparison. Native/WASM output differences in the policy fixture are below 7e-15 FS, with exact damping-count decisions.

Acceptance status, deliberately separated from musical approval:

| Criterion | Status and evidence |
|---|---|
| Predominant ringing origin | Characterized for selected stiff Character fixture; broader event taxonomy partial |
| Independent reference | Exact linear fixtures and full behavioral-GP SPICE refinement; 54 independent three-profile DC points added; nonlinear transient catalog expansion partial |
| Alternative integrator | BE and theta .55 implemented/investigated; Gear reference and TR-BDF2 research |
| Physical state consistency | Fixed-storage C/L continuity, history conversion, bounded rollback tests; structural conservation not claimed |
| Quantitative reduction | Demonstrated on selected matched trajectories; no universal/perceptual claim |
| Normal behavior | Original captures byte-identical; nominal trapezoidal/filters/profiles preserved |
| Responsive controls | Latest-target bounded research slew; interior guitar updates and endpoint replay retained; musical qualification partial |
| Additional cost | Serial native repetitions, Chromium/Firefox phases and two real ten-minute Chromium runs; broader long-run/worst-stack coverage partial |
| Native/WASM | Policy outputs, all nine physical/conjugate/history slots, source probes and decision counts checked with separate offline research API v1; existing UI payload unchanged |
| Recoverable baseline | Original commit, merge, isolated baseline executable and SHA256 regression records |
| Structural/RLC characterization | Seven-network replay sweep; adaptive replay and partial transfer deliberately unselected |
| Musical comparison lab | Research controls, listening session, measured viewer, fixed-gain audio pack; human ratings pending |
| Limitations explicit | Listed throughout these reports; no assertion that M9.1 is fully musically approved |

Recommendation: preserve original production integration and 20 Hz/slew-off policy. Localized BE is an experimental candidate supported by selected numerical error reduction. The independent high-Q 12 kHz fixture exposes a negative result: worst relative storage-energy error grows from 1.20% (trap) to 20.20% (BE8) and 34.96% (BE16). Prefer investigating the shortest effective restart, not more damping. Choose duration/rate only after listening and broader nonlinear/endpoint qualification. Do not infer that more damping or smoother-looking output is more physical.

Required remaining qualification includes other OC44/AC128, Humbucker and Range extremes in independent nonlinear SPICE, full automation sideband/energy/recovery metrics, broader slew laws, ideal-endpoint interaction sweeps, broader long browser source/rate/browser coverage and listener ratings. Structural replay latency remains. This delivery strengthens the priority-1 ringing infrastructure without pretending those broader acceptance items are complete.

Selected long qualification: serial real ten-minute Chromium runs passed for Legacy 4x original and passive SC 8x combined research policy at 48 kHz. The latter issued 12,000 physical requests; both had zero solver failures/nonfinite events. Callback clocks are coarse and estimated budget exceedances remain nonzero. See soak-summary.json and the performance report; this is not universal real-time or listening approval.
