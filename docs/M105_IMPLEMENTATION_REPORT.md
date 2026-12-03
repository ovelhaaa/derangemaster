# DERangeMaster · Relatório M10.5

A branch `codex/m105-dsp-optimization` está empilhada sobre as correções publicadas no PR #9. A integração à `master` depende das aprovações dos PRs anteriores. [PR M10.5](https://github.com/ovelhaaa/derangemaster/pull/10)

| Área | Entrega |
|---|---|
| Bancada | [Correções do baseline](M105_BASELINE_CORRECTIONS.md) |
| Desempenho | [Profiling](M105_PERFORMANCE_PROFILING.md) e [tempo real](M105_REALTIME_QUALIFICATION.md) |
| DSP | [Otimização exata](M105_DSP_OPTIMIZATION.md), [depleção](M105_DEPLETION_OPTIMIZATION.md) e [solver](M105_SOLVER_OPTIMIZATION.md) |
| Transições | [Replay e política experimental](M105_STRUCTURAL_TRANSITIONS.md) |
| Validação | [Regressão numérica](M105_NUMERICAL_VALIDATION.md) e [SPICE](M105_SPICE_REGRESSION.md) |
| Audição | [Caracterização](M105_MUSICAL_CHARACTERIZATION.md), [perfis](M105_QUALITY_PROFILES.md) e [roteiro](M105_LISTENING_GUIDE.md) |
| Integração futura | [Embedded e VST3](M105_EMBEDDED_FEASIBILITY.md) |

O DSP usa GP-AC/T0/J0/S0 como configuração física inicial. O perfil Physical T0/J2/S1 é uma hipótese de avaliação. O pacote usa o WASM do laboratório e inclui o caminho Reference e o caminho Exact para o mesmo Extended. M11 permanece aguardando avaliação musical.
