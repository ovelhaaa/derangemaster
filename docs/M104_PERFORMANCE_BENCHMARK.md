# Desempenho da bancada

O Worker tem 16 MiB de heap WASM fixo. Ele aloca um buffer de até 4.096 linhas para os experimentos. O áudio usa instância separada. Os parâmetros próprios são valores fixos de configuração, sem alocação dinâmica adicional por amostra.

`M104_SOAK_SECONDS=30 npx playwright test m104-soak.spec.ts`, a partir de web, roda playback real no AudioWorklet com captador passivo, J3/S3, oversampling 4× e 8×, troca de BetaF e mapas de calor simultâneos. O instrumento registra tempo de resposta de varredura, heap, tempo até a confirmação de aplicação, duração do áudio e diagnósticos por fator de oversampling. Os resultados medem tempo relatado pelo callback e continuidade do relógio de áudio. Dropout físico requer captura externa.

Para uma corrida mais longa, use o número de segundos desejado. A instrumentação do Worker mede a duração até a resposta e inclui a inicialização na primeira solicitação.

Na máquina local, em aproximadamente 30 s a 48 kHz, o relógio de áudio avançou 20,53 s no Chromium e 17,85 s no Firefox com varreduras. O controle `M104_SOAK_CONTROL=1` avançou 19,29 s e 17,06 s, respectivamente. Nenhuma corrida atingiu o piso de 24 s do teste. O resultado indica uma limitação do caminho de áudio sob essa carga mesmo com o Worker desligado. Os ensaios locais não isolam a contribuição de CPU do Worker com precisão.

Os dois navegadores concluíram 30 de 30 varreduras paralelas. A maior duração de varredura foi 48 ms com 16 MiB de heap WASM. O maior callback relatado entre as corridas com varreduras foi 16 ms em 8×, diante de 2,67 ms por quantum. Não houve falhas de convergência nem valores não finitos. A confirmação de aplicação atingiu 998 ms, incluindo espera na fila e transição. Algumas solicitações foram coalescidas. [Chromium](../artifacts/m104/soak-chromium.json) · [Firefox](../artifacts/m104/soak-firefox.json) · [Controle Chromium](../artifacts/m104/soak-chromium-control.json) · [Controle Firefox](../artifacts/m104/soak-firefox-control.json)
