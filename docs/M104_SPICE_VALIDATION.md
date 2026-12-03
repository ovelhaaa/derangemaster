# Validação independente no ngspice

`python tools/analysis/m104_spice.py --ngspice <executável> --probe <m9-probe> --bench <m104-bench>`

O programa aciona duas fontes AC independentes em cada fixture ngspice e deriva a matriz a partir das correntes dessas fontes. O netlist usa as equações comportamentais M10.1/M10.3 reexpressas no ngspice, com fontes de carga e integração de depleção independente. O ngspice lineariza os ramos no ponto DC. As duas polarizações térmicas usam 296,45 K e 313,15 K. A matriz cobre OC44 #1, OC44 #2 e AC128 #1, J0/S0 e J3/S3, com e sem resistências terminais.

Foram 24 fixtures, 1.704 pontos e cinco observáveis complexas por ponto. O maior erro relativo complexo foi 2,96 × 10⁻⁷. O maior erro de fase foi 7,58 × 10⁻⁶ grau. Os resultados completos estão no [JSON da qualificação](../artifacts/m104/ac-validation.json). Há [netlists executáveis](../tests/spice/m104/) para os extremos do conjunto.

O BJT convencional do ngspice pode usar formulações diferentes para rolloff e derivadas cruzadas de armazenamento. O comparativo quantitativo desta etapa emprega o modelo comportamental equivalente. A comparação anterior com o BJT convencional e os pulsos de referência estão no [relatório M10.3](M103_SPICE_VALIDATION.md).
