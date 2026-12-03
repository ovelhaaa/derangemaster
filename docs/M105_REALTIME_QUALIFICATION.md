# M10.5 · Tempo real

O orçamento nominal de um quantum de 128 amostras a 48 kHz é 2,667 ms. Os critérios foram definidos antes das rodadas. Fator do relógio de pelo menos 0,98, P99 com limite superior do bin dentro de 80% do orçamento, até 0,1% de overruns estimados, ausência de falhas, não finitos ou exaustão de orçamento e confirmação de todas as solicitações do ensaio. Um bin tem 100 µs. O relógio efetivo do navegador pode ter degrau de 1 ms.

`M105_SOAK_SECONDS=60 npm run test:browser -- m105-soak.spec.ts` dentro de `web/` executa cinco condições por navegador. Use `M105_MODE` para selecionar uma delas, `M105_PROFILE`, `M105_OS`, `M105_POLICY`, `M105_TELEMETRY`, `M105_PHASES` e `M105_TRANSITION` para parear variantes. `M105_REQUIRE_REALTIME=1` faz a fixture falhar quando a configuração perde algum critério. Os arquivos com os resultados permanecem em `artifacts/m105/`.

O ensaio usa um AudioContext em navegador headless com saída silenciada. A diferença entre avanço do relógio de áudio e tempo monotônico mede a execução do contexto. Overruns estimam tempo de callback. Dropouts do dispositivo e do restante da cadeia exigem medição de loopback. Resultados são específicos da máquina e do navegador.

Os primeiros ensaios de leitura do Firefox reaproveitaram um servidor Playwright de outro teste e precisaram ser repetidos em um servidor dedicado. Os arquivos abaixo usam as rodadas concluídas. O processamento ao vivo foi isolado por cenário com um worker de teste Playwright. Algumas verificações locais independentes rodaram no mesmo host durante parte da primeira rodada.

