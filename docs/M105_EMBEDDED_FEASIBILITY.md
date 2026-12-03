# M10.5 · Portabilidade e integração futura

O C++ continua independente do navegador. Na compilação Release nativa de referência deste host, o benchmark reportou 17.240 bytes por engine com 10.384 bytes do circuito, incluindo as duas famílias de matrizes. O WASM usa memória inicial fixa de 16 MiB e stack configurado de 256 KiB. A verificação de stack WASM completou os 21 blocos do fixture. Isso mede o limite no fixture e deixa o máximo real de uso em aberto.

Relatórios estáticos do GCC registraram 128 bytes no frame de `processBlock`, 1.152 no frame de `NewtonSolver::solve` e 16.848 em `RangemasterEngine::prepare`. São frames de funções sem somar toda a cadeia de chamadas. O stack de preparação merece medição separada em STM32H7, ESP32-P4 ou outro destino. Frequência efetiva, biblioteca matemática, FPU, memória e acesso a instruções mudam custo por bloco. É preciso medir no alvo antes de fazer uma afirmação de capacidade.

No VST3, o adaptador futuro deverá traduzir automação, fornecer a latência real do oversampler ao host, preparar instâncias e serializar os dados efetivos da configuração. O callback deve receber alterações por fronteiras definidas e preservar o processamento em bloco sem alocação do core. A política e o clock de diagnóstico do Worklet ficam fora desse contrato. Precisão mista, SIMD e novos oversamplers ficam para ensaios separados.
