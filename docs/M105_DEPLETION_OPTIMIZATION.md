# M10.5 · Depleção

No passo descendente abaixo de FC, a capacitância no extremo final também escala a integral reversa. `evaluateStep` calcula esse extremo uma vez. Se o passo atravessa FC, soma a porção reversa e o prolongamento linear na ordem da implementação de referência. A diferença local ainda usa `log1p` e `expm1`, inclusive nos casos com diferenças de tensão pequenas e com m próximo de 1.

A lei retém o joelho, a capacitância e sua derivada no joelho por instância. Capacitância zero e m igual a zero continuam com os atalhos exatos. A leitura de carga absoluta e os fixtures físicos independentes usam a lei de referência. Nenhuma aproximação de interpolação, LUT ou fast-math foi introduzida. [Traços pareados e conservação](../artifacts/m105/spice-regression.json)

O teste de borda compara bits de carga incremental e capacitância para cada par de extremos, um ULP abaixo e acima de FC, com FC de 0 a 0,9 e m de 0 a 1.
