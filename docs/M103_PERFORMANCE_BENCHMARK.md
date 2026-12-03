# M10.3 · Desempenho

O benchmark nativo percorre J0/J3, S0–S3, 48/96 kHz, 4×/8×/16×, Legacy e captador passivo. Cada linha mede 40 blocos de 128 amostras com o perfil RealTime. A tabela registra custos por bloco e amostra, bytes de estado, iterações, avaliações, regularizações, backtracking, fallback DC, homotopia, falhas e condicionamento amostrado. A grade de stress repete o desenho nos oito espécimes com temperaturas de 10 °C/40 °C e TF 10 µs/TR 100 µs. O loop de áudio não recompõe matrizes nem aloca estado. J0/S0 e tempos nulos usam avaliação de condução sem exponenciais adicionais.

Os testes Chromium/Firefox executam a grade com o binário servido e reportam tempo por bloco e heap. A memória do módulo é fixa em 16 MiB e a reserva de pilha WASM é 256 KiB com verificação de estouro. A medição GCC `-fstack-usage` estima quadros individuais nativos, sem medir o máximo da pilha em WASM. Amostras de tempo de benchmark e callbacks em navegador não estabelecem garantia de deadline ou ausência de dropouts em hardware.

| Depleção | S0 | S1 | S2 | S3 |
| --- | ---: | ---: | ---: | ---: |
| J0 | 3,149 | 3,748 | 3,439 | 3,716 |
| J3 | 5,752 | 5,988 | 5,883 | 5,922 |

Medianas em µs por amostra base entre as 12 combinações de cada célula. Nas 96 linhas nominais e 768 de stress, não houve falhas, valores não finitos ou recuperações automáticas. O condicionamento amostrado atingiu aproximadamente 17.859 no nominal e 22.225 no stress. Chromium e Firefox passaram os 48 casos por navegador sem falhas; os piores custos médios de bloco foram 2,88 ms e 4,23 ms, respectivamente. A 96 kHz, um bloco de 128 amostras tem orçamento de 1,33 ms. A bancada local pode excedê-lo. [Chromium](../artifacts/m103/browser-chromium.json) · [Firefox](../artifacts/m103/browser-firefox.json)

O platô M10.2 de −41 dBc reproduz-se entre 20–24 kHz, principalmente no bin dobrado de 21,5 kHz. Em S0/J0, a energia dobrada até 20 kHz cai de −93,0 dBc em 4× para −106,6 dBc em 8× e −108,6 dBc em 16×. A análise aplica avanço fracionário no domínio da frequência com preenchimento, antes da decimação independente de 192 para 48 kHz. O resíduo global ainda carrega diferenças de filtro e integração. [Benchmark](../artifacts/m103/benchmark.csv) · [Stress](../artifacts/m103/stress.csv) · [Pilha nativa](../artifacts/m103/stack-native.txt) · [Dobras por banda](../artifacts/m103/oversampling.json)
