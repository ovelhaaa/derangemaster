# M9.1 integration research

The question is event handling, not a new steady-state sound. A fixed-step trapezoidal discretization maps a stable real mode with z=h*lambda to R(z)=(1+z/2)/(1-z/2). For a very stiff negative mode R approaches -1: a change can excite an alternating numerical component even though physical storage variables are continuous. Preserving C voltage/L current does not remove this mode.

| Method | Order | Stability/damping | Storage and nonlinear cost | Nodal DK fit |
|---|---|---|---|---|
| Trapezoidal | 2 | A-stable, not L-stable; stiff limit -1 | Existing physical pair/history; one 2x2 solve | Nominal reference, unchanged |
| Backward Euler | 1 | A/L-stable, stiff limit 0 | Physical endpoint only; one 2x2 solve | Separate companion matrix set; selected localized candidate |
| Theta, theta=.55 | 1 (2 only at .5) | A-stable for theta>=.5; stiff limit -(1-theta)/theta | Same physical pair/history; one solve | Separate stamps; second implemented experimental candidate |
| BDF2/Gear 2 | 2 | A-stable, strongly damps stiff modes | Two physical endpoints and restart policy; one solve per step | Possible, but additional history/restart complexity; independent SPICE comparison only |
| TR-BDF2 | 2 | L-stable at the standard stage fraction | Two implicit stages, additional nonlinear work; can reuse an effective linear factorization | Plausible future candidate, not implemented |
| Two BE half steps at event | 1 locally | Strong damping, bounded doubled event work | Fractional-time input evaluation needed | Deferred: consistent oversampler/intermediate excitation must be specified |

For theta integration x[n+1]=x[n]+h*((1-theta)*f[n]+theta*f[n+1]), the scalar amplification factor follows directly by substitution. This is a discretization of storage equations, not interpolation between two already-reduced matrices or filtering pedal output. The .55 candidate is a theta method; it is **not** claimed to reproduce ngspice's XMU implementation.

Restarting with a small number of BE steps avoids the stiff alternating root without imposing global numerical dissipation. The experiment compares 1/2/4/8/16 internal samples. Research UI duration is in microseconds, rounded upward to the actual internal rate; an internal-sample count alone is not rate independent. There is no adaptive per-sample matrix rebuilding or variable unbounded retry budget.

Sources inspected on 2026-12-01:

- [ngspice manual, version 47+](https://ngspice.sourceforge.io/docs/ngspice-manual.pdf), sections on MAXORD/METHOD/XMU. The manual warns that damping may conceal actual oscillation; step/tolerance convergence remains necessary.
- [Hosea & Shampine, Analysis and implementation of TR-BDF2 (1996)](https://doi.org/10.1016/0168-9274(95)00115-8), [author-paper copy](https://pages.mtu.edu/~struther/Courses/OLD/Other/LessOld/5628_11/TRBDF2_Hosea_AppNumMath_20_pp21-37_1996.pdf). Its stage/restart discussion motivates a one-step localized candidate before a multi-stage rewrite.
- [SIMetrix simulator reference](https://www.simetrix.co.uk/Files/manuals/8.0/SimulatorReference.pdf), integration-method discussion: BE restarts, Gear damping and resonant-circuit cautions.

The final production default remains trapezoidal. A numerical error reduction is grounds for further qualification, not evidence of universal click-free operation or musical approval.


## Negative result: legitimate high-Q storage response

The exact linear high-Q fixture at 12 kHz (worst over four phases) has maximum stored-energy error normalized by the reference peak of 1.20% with trap, 3.55% with BE1, 20.20% with BE8 and 34.96% with BE16. These are finite-step driven-response errors, not an assertion of net energy creation or a perceptual threshold. The same fixture at 500 Hz is much less affected. Thus increasing the restart duration can materially damage legitimate high-frequency resonant dynamics even when the Rangemaster error trace looks smoother. This is a concrete reason to keep original production integration and to qualify the shortest effective event duration, rather than promote BE8/16 globally.
