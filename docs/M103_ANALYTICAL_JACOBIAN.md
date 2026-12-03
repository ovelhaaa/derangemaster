# M10.3 · Jacobiano analítico e convenção terminal

Com `s = sqrt(1+4B)` e `ψ = 2/(1+s)`, `∂D/∂Vk = (∂A/∂Vk)ψ − 4A(∂B/∂Vk)/(s(1+s)²)`. As derivadas `∂A/∂Vk` são `−1/VAR` e `−1/VAF`. As derivadas `∂B/∂Vk` são `IF′/IKF` e `IR′/IKR`.

Para Veb > 0, a linha EB da matriz de difusão é `TF·[D·IF′ + IF·D_eb, IF·D_cb]`. Para Veb ≤ 0 é `[TF·IF′, 0]`. A linha CB é `[0, TR·IR′]`. A depleção acrescenta sua derivada, com o fator da hipótese, na diagonal. Toda a matriz entra em `∂f/∂vn = ∂f_condução/∂vn − (CQ−Clinear)/(θh)`. Newton recebe `F_N·∂f/∂vn − I`. A sonda estima o condicionamento 2-norma usando o maior valor singular e o determinante dessa matriz.

Cargas entrando nas placas físicas E, C e B são `Qeb`, `Qcb` e `−Qeb−Qcb`. Para a orientação do código, as correntes totais são `Ie + iQeb`, `Ic − iQcb` e `Ib + iQeb + iQcb`. Portanto `Ie_total = Ib_total + Ic_total`. O teste compara as quatro derivadas contra diferenças centrais em três regiões de polarização e verifica a equação discreta com theta 0,55 e 1, inclusive sem o carimbo linear EB no AC128. Defeito máximo observado 4,07×10⁻²¹ C e resíduo terminal máximo 2,17×10⁻¹⁹ A nesses testes.
