# Relatório de implementação M10.4

Baseline auditado `45cd05f180a55bfe35549c04249ee2bd211aadb1`. As Actions Windows, Linux e WASM passaram no PR #8. A revisão de importação M10.3 apontava uma versão ausente no importador, corrigida por `5bd5555` e revalidada em Chromium e Firefox. O Pages respondeu HTTP 200 e seu último deploy verificado usava `4ebcf718b745dd8034ca3845d14ebfba8d9eada7`. A integração do PR #8 aguarda aprovação registrada.

A bancada compartilha as leis físicas do DSP, inclui curvatura DC, fuga, temperatura, bias físico, carga, pequeno sinal e pulso. O editor clona o catálogo imutável, guarda procedência e snapshots nominais, aplica via extensão v7 e exporta configurações A/B autocontidas. O fluxo cobre confirmação do worklet e preservação da configuração anterior em caso de erro.

## Evidências

- 18 testes nativos, incluindo clone bit a bit, rollback, reprepare, oversampling, condições de fuga, saída a Ib constante e derivadas laterais.
- Regressão de 1.228.800 amostras J0 e 2.359.296 J1–J3 bit a bit frente ao M10.2, inclusive S3 explícito com tempos zero.
- 29 blocos ou snapshots de equivalência Native/WASM da extensão v6 e 34 da extensão v7, incluindo perfil editado, reprepare, rollback e importação legada.
- 24 fixtures AC e 1.704 pontos comparados ao ngspice comportamental.
- Chromium e Firefox usam Worker WASM, cancelam varreduras, editam e persistem perfil, confirmam aplicação DSP, exportam preset e importam medições. O teste WASM compara o render do clone ao catálogo e confirma rollback e oversampling.
- Exemplo no WASM em GP-AC/T0/J0/S0 a 48 kHz. OC44 #2 passa de Vc = −6,61072 V e Ic = 238,93 µA para −6,66581 V e 233,42 µA quando BetaF passa de 283,5 para 150, com a configuração nominal fixa.

## Limitações

A meta de tempo real a 48 kHz com captador passivo e J3/S3 em 4×/8× não passou no host local, com ou sem varreduras. Os resultados indicam sobrecarga do callback, sem medição de dropout físico. Consulte o [benchmark](M104_PERFORMANCE_BENCHMARK.md).

A análise de pulsos tem passo fixo e a resolução temporal depende do intervalo. A comparação de resposta do pedal usa tom senoidal e uma janela coerente. A recuperação exibida pertence à fixture de transistor isolado. A matriz AC foi comparada ao modelo comportamental equivalente. O modelo BJT convencional tem somente a comparação M10.3 anterior para os pulsos. O ajuste automático de parâmetros permanece opcional. A bancada caracteriza o modelo quase-estático e os coeficientes dinâmicos e térmicos continuam hipóteses experimentais.
