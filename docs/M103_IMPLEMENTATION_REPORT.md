# M10.3 · Relatório de implementação

M10.1 (#6) e M10.2 (#7) foram integrados sequencialmente após CI. O merge `4ebcf718` parte da mesma árvore do baseline auditado `c9f2a50`. A publicação de M10.2 concluiu no Pages. M10.3 mantém GP-AC/T0/J0/S0 como referência padrão. [PR #6](https://github.com/ovelhaaa/derangemaster/pull/6) · [PR #7](https://github.com/ovelhaaa/derangemaster/pull/7) · [Deploy](https://github.com/ovelhaaa/derangemaster/actions/runs/47104955066)

| Critério | Evidência |
| --- | --- |
| Extensão modular S0–S3 | Lei GP level 1, hipóteses aditiva e ancorada, solver DK 2×2 e matriz completa |
| Conservação e recuperação | Diferenças centrais, theta localizado, homotopia acionada sob orçamento reduzido e rollback de falha real |
| Regressão | 1.228.800 amostras J0 idênticas ao baseline em 2.400 configurações, mais 2.359.296 amostras J1/J2/J3 nominais e quentes. S3 com tempos zero coincide |
| Validação | 12 configurações SPICE com referência comportamental e BJT convencional, refinamento 192/384/768 kHz e AC de transistor |
| WASM e laboratório | ABI v6 compatível com v1–v5, equivalência de 29 linhas de telemetria/blocos, presets, Worklet, Chromium e Firefox |
| Audição | Seis candidatos principais, pares controlados, pacote de 24 WAVs, DI e manifesto |

Pendências de pesquisa incluem valores de TF/TR e caudas medidos nos espécimes, C–V independente do AC128, medição física de dropouts, plano de audição com DI real, avaliação subjetiva, S4 e excess phase. O comportamento do BJT convencional e da fonte comportamental diverge em até cerca de 0,93 mV no burst quente. Isso limita a atribuição dos menores resíduos de forma de onda. O stress testa os limites numéricos sem promover tempos altos a candidatos musicais.

[Modelo](M103_DIFFUSION_CHARGE_MODEL.md) · [Derivadas](M103_ANALYTICAL_JACOBIAN.md) · [Validação](M103_SPICE_VALIDATION.md) · [Benchmark](M103_PERFORMANCE_BENCHMARK.md) · [Audição](M103_LISTENING_GUIDE.md) · [Artefatos](../artifacts/m103/)
