# M10.5 · Perfis de qualidade física v1

| Atalho | Condução | T/J/S | Condição de partida |
|---|---|---|---|
| Classic | GP-AC | T0/J0/S0 | Referência física |
| Physical | GP-AC | T0/J2/S1 | Hipótese de Ccb não linear e armazenamento direto |
| Extended | GP-AC | T2/J3/S3 | Hipótese de pesquisa a 40 °C |
| Custom | Selecionável | Selecionável | Combinação manual |

Os atalhos materializam parâmetros no slot e preservam OS, fonte, espécime, Range, Bias, Character e a política de otimização. Extended usa TF 30 ns e TR 300 ns, e Physical usa o mesmo TF. As capacitâncias nominais efetivas vêm do espécime selecionado. Os presets antigos mantêm seu conteúdo, e um export M10.5 guarda os valores da configuração em vez de depender da definição futura de um atalho.

Classic reduz o custo e oferece a referência de comparação. Physical permite ensaiar Miller e difusão direta com menor complexidade que o par completo. Extended retém o conjunto de pesquisa e diferenças elétricas comparáveis ao SPICE. A fronteira toma custo, resíduo, robustez e erro de modelo como eixos separados. Com a transparência numérica validada, os pares referência/exato têm o mesmo resultado amostrado. Uma variação de cauda de latência deve permanecer visível ao interpretar ganhos médios. [Pares](../artifacts/m105/native-paired.json) · [SPICE](../artifacts/m105/spice-regression.json)
