# Depletion charge

Use forward PNP voltages (v_{EB}=V_E-V_B) and (v_{CB}=V_C-V_B). Forward charge is positive on E/C and its negative is on B. Each law accepts SI Cj0, Vj, m and FC. FC is independently configurable on EB and CB to support ablation although standard SPICE BJT commonly shares FC.

Below (v_c=FC\,V_j), the capacitance is (C_0(1-v/V_j)^{-m}). Its integral from zero is (C_0 V_j [1-(1-v/V_j)^{1-m}]/(1-m)). At m=1 the logarithmic limit applies, and m=0 gives exactly (q=C_0v). Forward of the knee, Taylor-continue charge through the quadratic term. Charge, capacitance and the derivative of capacitance match at the knee. The extrapolation remains nonsingular and positive for Cj0>0 and m≥0, including forward bias on both junctions.

The implementation integrates over the actual voltage interval. For reverse-region endpoints (a,b), set (w=V_j-a), (L=\log(1-(b-a)/w)), and compute (C(a)w[-\mathrm{expm1}((1-m)L)/(1-m)]). Use (-L) at m=1 and `log1p` locally. The forward interval uses ((b-a)C((a+b)/2)). Split intervals crossing the knee. This avoids subtracting absolute charges at adjacent voltages. The tests include adjacent IEEE doubles and values either side of the knee.

Qualified editor bounds are Cj0 0–2 nF, Vj 0.1–1 V, m 0–1 and FC 0–0.9. The implementation currently models (Q_{total}=Q_{depletion}), with (Q_{diffusion}=0).
