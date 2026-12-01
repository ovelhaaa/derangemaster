# Volume cleanup and nonlinear loading

Native fixtures use the same approximate induced excitation: 500 Hz plus 0.25 times 713 Hz, peak scale 0.35 V, 384 kHz, OC44-02 GP-AC. Physical volume changes both pot segments. Digital attenuation uses the same logarithmic alpha as a scalar into the legacy source. Buffered volume uses the passive guitar into a fixed 1 Mohm capture load then an explicit zero-ohm source into the pedal. These are deliberately different source conditions.

Positions: 100/80/60/40/20/10/0%. Read nonlinear-interactions.json: output/input fundamentals, selected harmonics and difference-product amplitude. Zero-volume harmonic/impedance ratios are not meaningful; judge its absolute output/noise floor instead. Signals are synthetic, not a listening session with a guitarist. Range covers 2.2/4.7/10/22/47 nF; cable covers 0/150/300/470/680/1000 pF; Character covers 0/100/220/470/1000 ohm.

The physical volume source retains L/C and variable source impedance, whereas scalar attenuation cannot reproduce that network change. Feedforward reference loading is fixed; coupled pedal current is solved at every nonlinear step. Numerical differences characterize this fixture only; their musical usefulness/cleanup preference requires listening, including Raw Level. Full single-coil/P90/humbucker excitation-matched trajectories and buffered cleanup calibration remain partial.
