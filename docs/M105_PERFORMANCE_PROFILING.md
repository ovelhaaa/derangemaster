# M10.5 · Profiling

`m105-bench` mede blocos de 128 amostras em 80 casos. Cruza os dez modelos T/J/S com Legacy, single coil e uma hipótese de humbucker, a 48 kHz em 4×/8×. Os testes adicionais usam 44,1/96 kHz, 1×/2×/16× e AC128. Cada execução aquece 48 blocos e mede 1024 blocos por caso. Os estímulos com patamares de silêncio e amplitudes diferentes são gerados fora da janela medida.

A matriz mede processamento estacionário, leitura de diagnósticos e sonda de carga. As alterações de Boost e de oversampling reportam o tempo de aplicação à parte. O ensaio do navegador inclui preparação, replay, segunda instância, mistura de crossfade, confirmação e telemetria. As varreduras do Worker alternam DC, AC, superfície, pulso e resposta do pedal. [Dados brutos e pares](../artifacts/m105/) · [Ensaio de navegador](../web/browser/m105-soak.spec.ts)

| Fonte passiva, 48 kHz | P50 referência 4× | P50 exato 4× | P50 referência 8× | P50 exato 8× |
|---|---:|---:|---:|---:|
| T0/J0/S0 | 172,55 µs | 172,55 µs | 331,40 µs | 331,60 µs |
| T2/J3/S3 | 358,60 µs | 342,50 µs | 703,95 µs | 676,55 µs |

Use `python tools/analysis/m105_benchmark.py build/m105-bench.exe` para alternar a ordem referência/exato. Para reconstruir o histórico, obtenha o core do commit auditado numa árvore separada e compile `m105_bench.cpp` com `-DM105_AUDITED_REFERENCE`, apontando includes e biblioteca para a referida árvore. Passe esse binário em `--historical`.

O custo de cronômetro dentro de GP, Jacobiano, FIR e integração ainda está agregado no processamento nativo. No Worklet, a instrumentação de fases é opcional e a resolução observada dos relógios precisa acompanhar a interpretação dos percentis. Consulte os ensaios com e sem fases antes de estimar seu overhead.

O FIR isolado com kernel identidade teve P50 de 0,1, 18,9, 35,8, 64,9 e 101,9 µs por 128 amostras em 1×, 2×, 4×, 8× e 16×. A latência medida pela fórmula dos estágios continuou de 0 a 40,6875 amostras base. A cascata já usa estágios de 2× e fases FIR. O custo isolado em 4× e 8× ficou abaixo do custo do DSP Extendido nos pares nativos. [FIR isolado](../artifacts/m105/oversampler-only.csv)

O ensaio exploratório de telemetria no Chromium Extended 4× mediu médias de 633 µs com envio desabilitado, 706 µs no resumo, 680 µs com sondas elétricas, 717 µs no modo completo e 671 µs no modo completo com cronômetros de fase. Cada passagem durou 20 s. A diferença completa versus envio desabilitado foi +84 µs nesta amostra. A ordem dos valores mostra variação suficiente para deixar o custo isolado de cada leitura e dos cronômetros inconclusivo. O build padrão mede duração de bloco e deixa os cronômetros extras de fase desligados. [Rodadas de telemetria](../artifacts/m105/)
