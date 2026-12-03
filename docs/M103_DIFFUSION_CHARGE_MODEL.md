# M10.3 · Carga de difusão

O GP do DERangeMaster usa tensões PNP `Veb = Ve − Vb`, `Vcb = Vc − Vb`. Os ramos ideais são `IF = IS·expm1(Veb/(NF·VT))` e `IR = IS·expm1(Vcb/(NR·VT))`. A condução já calculava `A = 1 − Veb/VAR − Vcb/VAF` (efeito Early), `B = IF/IKF + IR/IKR` (rolloff) e `D = A·2/(1+sqrt(1+4B)) = 1/qb`. Assim, `Icc = D(IF − IR)`. A avaliação conjunta reaproveita os ramos ideais, `D` e suas derivadas.

| Modelo | EB | CB |
| --- | --- | --- |
| S0 | 0 | 0 |
| S1 | `TF·IF·D` para Veb > 0, `TF·IF` abaixo | 0 |
| S2 | 0 | `TR·IR` |
| S3 | S1 | S2 |

As correntes de fuga e as correntes de base dependentes de beta continuam na condução. Em polarização reversa, o termo de difusão ideal tende a um offset constante, com derivada tendendo a zero. O ponto Veb = 0 é contínuo em carga, com derivada unilateral segundo a mesma seleção de ramo do ngspice. Alterações de armazenamento mantêm o ponto DC.

**Aditiva** usa a depleção J0–J3 escolhida e soma difusão. **Operating-point anchor** reduz a escala da depleção para tentar preservar a diagonal diferencial da junção pré-S em um Rangemaster T0 canônico do espécime. A escala é `clamp(1 − Cdiff,kk/Cdep,kk, 0, 1)` onde existe capacitância de referência. Compensação incompleta permanece observável na matriz e na fração de depleção retida. A parte cruzada segue o GP e não é apagada pelo ajuste diagonal. Se o ponto canônico estiver indisponível, a escala permanece unitária.

J1–J3 com parâmetros explícitos permitem formular uma hipótese de depleção independente. As medições disponíveis ainda são insuficientes para ajustar depleção e difusão simultaneamente. O AC128 mantém a ausência de Ceb linear e suporta carga EB dinâmica em S1/S3 pela fonte residual não linear. A ablação “Junction Caps” desabilita ambas as contribuições dinâmicas de junção.
