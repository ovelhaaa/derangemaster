# Integração WASM e ABI

`RangemasterCustomConfigC` mede 664 bytes e contém a configuração v6 integral, versão 7, tamanho e um pacote nominal de 216 bytes. O pacote começa com duas palavras de 32 bits (versão do modelo e máscara de disponibilidade de capacitância), seguidas de 26 doubles SI. A API de catálogo usa o mesmo pacote. As chamadas para descritores v1–v6 continuam disponíveis e uma configuração integral legada seleciona o catálogo.

`rangemaster_transistor_bench` v1 preenche até 4.096 linhas de 46 doubles. Colunas 0–2 contêm x, y, Hz. As saídas são:

- 3 validade; 4–7 Veb/Vcb internos e externos; 8–10 Ib/Ic/Ie; 11–14 transporte, corrente não ideal EB/CB e carga de base normalizada; 15 região.
- 16–19 Jacobiano condutivo; 20–21 carga de depleção EB/CB; 22–23 carga de difusão EB/CB; 24–27 matriz diferencial total, por linha; 28–29 capacitância diferencial de depleção.
- 30–39 cinco pares real/imaginário para ganho de corrente, ganho de tensão, Yin, Yout e gm; 40–45 Vt, Is, Ise, Isc, BetaF e BetaR efetivos.

`rangemaster_transistor_pulse` v1 usa sete parâmetros SI e devolve tempo, validade, tensões de junção e coletor, correntes de base e coletor, cargas totais e drive. A descontinuidade das derivadas laterais é resolvida por Newton com busca amortecida. A integração de carga no instrumento de pulso usa Euler implícito. A definição de recuperação usa o primeiro ponto após a descida do drive em que Vc retorna a até 10% da excursão de patamar.

Mensagens Worker v1 têm ID monotônico. Mudanças eliminam a instância obsoleta. O Worker valida o hash WASM e recebe snapshots completos. O worklet recebe o snapshot do slot, prepara o candidato, verifica falhas durante o replay e confirma após a transição. O áudio renderizado offline usa o mesmo encoder v7.
