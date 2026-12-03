# Arquitetura da bancada M10.4

O ponto de partida é `45cd05f180a55bfe35549c04249ee2bd211aadb1`, cabeça auditada do PR #8. O padrão de áudio permanece GP-AC/T0/J0/S0.

`TransistorBench` recebe `CircuitParameters` e `ThermalConfiguration`, resolve a definição nominal e chama os avaliadores analíticos já usados pelo DSP. Uma avaliação retorna tensões internas e externas, correntes, Jacobiano condutivo, cargas, matriz diferencial e validade. A classe também oferece análise AC e um passo implícito para a fixture de pulso. As resistências internas entram somente quando a fixture seleciona os terminais externos. As sondas mantêm a convenção PNP do Nodal DK.

O frontend organiza o instrumento em seções independentes. O Worker instancia WASM próprio e recebe a configuração integral de cada espécime. A análise no navegador usa a mesma biblioteca que a ferramenta de linha de comando `m104-bench`. A aplicação musical segue o caminho normal de configuração, fila, preparação, replay e crossfade do AudioWorklet.

Para a auditoria numérica, o teste M10.4 verifica continuidade da carga e derivadas laterais diferentes em Veb=0, e atravessa a fronteira no passo implícito de pulso. Os testes M10.3 existentes abrangem transferência de estado, theta alternativo e a ausência do capacitor linear EB no AC128. A formulação GP usa a derivada do lado Veb≤0 exatamente no ponto de fronteira.
