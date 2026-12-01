# Input loading and impedance

`sourceProbe` exposes physical input terminal volts, C1 current into pedal, and pickup branch inductor amps. These are last-internal-sample observations. Small-signal impedance uses Vterminal/Iinput, excluding source resistance. Voltage/current fundamental ratios at large signal are excitation-dependent descriptors, not a universal linear impedance.

`m9_science.py` generates small-signal.json and the UI's m9Measured.json from actual GP-AC processing at 384 kHz, 100 uV peak, OC44-02, nominal bias/Range/Character/Boost, nine frequencies 50 Hz–16 kHz. Hann projection uses final 100 ms; low-frequency finite-record settling is a limitation. UI curves are explicitly fixed nominal references, not silently recalculated for arbitrary control positions. Gray curve is analytic pickup into 1 Mohm; orange is measured coupled input. The table reports pedal |Z| and phase; live numbers are labeled nonlinear observations.

`m9_interaction.py` characterizes 500/713 Hz multitone fundamentals, H2/H3, 213 Hz difference product, peak output and effective fundamental Z across source mode, guitar volume, Character, cable and Range. Raw traces for two passive volumes are compressed. The feedforward comparison uses a pickup into fixed 1 Mohm, buffered into pedal Rin=0; the coupled case resolves C1/BJT current back into the pickup. No fixed load is claimed to equal the transistor across amplitude/frequency.

Partial: only nominal transistor/bias/Boost gets a full small-signal frequency sweep. Character/amplitude sweeps use multitone fundamentals. Full grids over transistor/bias/Boost, complete complex source impedance, and measured resonance fitting/damping uncertainty remain open. No audibility is inferred from electrical differences.
