# Coupled DK implementation

DK injects (f=[-I_E,+I_C]) through incidence rows for E–B and C–B. Define (i_E) as displacement E→B and (i_C) as displacement C→B. Terminal currents including these branches are (I_E+i_E), (I_C-i_C) and (I_B+i_E+i_C), which gives terminal conservation in the project's sign convention.

A direct nonlinear stamp with linear EB/CB removed is possible. It would also remove their voltage constraints from the existing instantaneous transfer solve. The implemented residual-charge method leaves the original linear capacitor in DK and injects only the integrated correction (\Delta(q-C_{lin}v)) with signs ([-i_{E,res},-i_{C,res}]). Adding the original branch current to its correction gives the full physical current. This keeps the same matrix dimensions, conditioning and constraint machinery and handles the exact linear limit without double counting.

The 2×2 equations remain (g=p+F_Nf-v=0). The same final f drives output, linear history and probe equations. GP ablation removes both the linear stamp and its correction. An absent junction conducts no displacement. Physical state derives from the last accepted nonlinear voltages, plus conjugates for the two correction charges. A future diffusion term can supply additional and cross-port Jacobian entries without adding Newton unknowns.
