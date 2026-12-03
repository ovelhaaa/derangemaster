# M10.5 · Caracterização musical

A matriz mantém fonte, excitação, espécime, Range, Character e volume fixos dentro de cada par. Os dez modelos separam T2, J1–J3 e S1–S3. Senoides de 82,4 Hz a 12 kHz medem ganho, fase, fundamentais, harmônicos, impedância e assimetria. Multitons no single coil e no humbucker medem IM e limpeza de volume. Bursts medem ataque e recuperação. O ensaio de aliasing usa referência de taxa elevada e decimação independente.

Os estímulos sintéticos excluem a reconstrução de uma DI real previamente gravada. A mesma forma de onda digital no circuito passivo representa tensão induzida no captador. Os resíduos Direct e Balanced usam os WAVs brutos alinhados e o mesmo escalar de saída. RMS Match usa ganho complementar por fonte e monitoração. [Método e dados](../tools/analysis/m105_musical.py)

A classificação de naturalidade, aspereza, dinâmica, acordes e fadiga permanece com os ouvintes. Os números de ABX servem para descrever as tentativas de cada comparação, com os parâmetros efetivos.

Em 150 combinações nativas não houve falhas de convergência. Em 1 kHz e 10 mV com Legacy, T2 variou o ganho em +0,210 dB, J2 em +0,139 dB, e S1 em −0,063 dB frente a T0/J0/S0. As diferenças de fase correspondentes foram −0,094°, +1,985° e −0,845°. S2 isolado ficou abaixo da resolução da comparação nessa condição. Os bursts e os outros níveis devem ser consultados antes de inferir irrelevância.

| Par de áudio | Sinal/resíduo Direct | Sinal/resíduo Balanced |
|---|---:|---:|
| Legacy referência / T2 | 27,33 dB | 27,98 dB |
| Legacy referência / J2 | 25,34 dB | 26,31 dB |
| Legacy referência / S1 | 32,57 dB | 33,54 dB |
| Single coil Classic / Physical | 35,81 dB | 36,06 dB |
| Single coil Classic / Extended | 31,01 dB | 31,21 dB |
| Single coil Extended Reference / Exact | Amostras idênticas | Amostras idênticas |

O gabinete reduziu mais os picos de resíduo que o resíduo relativo. No par Legacy/J2, o pico caiu de 0,01384 a 0,00851 FS e a relação sinal/resíduo subiu 0,97 dB. Uma diferença mensurável continua presente, com relevância musical a avaliar. [Resultados completos](../artifacts/m105/musical-characterization.json)

A matriz complementar de captadores mede a transferência para o nó quente em dez frequências. No humbucker, o máximo na grade aparece em 3 kHz com os três atalhos. No single coil com os controles a 60% de volume e 50% de tone, o maior valor medido na grade é o limite inferior de 220 Hz. Essa leitura pontual não localiza uma ressonância intermediária. Os testes de interação também isolam R2, Character, Range e volume da guitarra. A métrica de headroom lista o maior nível entre 10, 350 e 750 mV em que a mudança de ganho fica dentro de 1 dB. Uma grade de níveis mais fina é necessária para localizar um limiar.
