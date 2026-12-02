# Structural transitions and ideal potentiometers

M9's active/candidate, input replay, bounded catch-up, delay alignment, 256-sample crossfade and transactional commit remain authoritative. Nominal replay is 16,384 base samples; catch-up is limited to n+ceil(n/4) samples per callback. No temporary change of active/candidate oversampling quality is introduced.

Representing an ideal potentiometer endpoint using conductance diverges at zero resistance. MNA voltage-source constraints can express exact shorts but require consistent rank/topology and energy-redistribution treatment when formerly independent capacitor nodes merge. M9 already has explicit endpoint constraints and redundant-capacitor handling. Replacing all endpoints with a unified descriptor formulation is not justified by the present numerical evidence. Therefore volume 0/1 and tone 0 remain structural; no arbitrary small resistance is inserted.

Range, transistor, source profile, L/C and oversampling changes retain replay. Resistance updates at unchanged storage retain constrained state transfer. A/B of identical circuits keeps its existing sample-exact fast path. Worklet research policy is applied to both handles and survives a candidate's engine reprepare, so a structural commit does not silently change the chosen research setting.

`m91-bench warmup` compares seven network hypotheses with 256..32768 base-sample histories against two seconds of processing from DC using an amplitude-modulated two-tone excitation. It records final-window output RMS/peak and storage errors, not just pole estimates. Names refer to engineering fixtures, not measured commercial pickups. The long reference is finite, not a proof of arbitrary nonlinear settling.

No adaptive warmup or partial L/C state transfer is enabled. A measured short replay error in one stimulus cannot certify all attacks, high-Q sources or extreme cable settings. Deterministic work budgeting remains preferred over the browser's coarse clock, but the existing 1.25-quantum cap is retained until worst-case callback and musical qualification supports a change.
