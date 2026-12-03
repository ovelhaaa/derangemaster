# M10.3 · Germanium Carrier Storage & Recovery

Inicie o áudio em GP-AC, abra **Research → Carrier Storage Lab**, selecione S1, S2 ou S3, informe TF/TR em ns e use **Apply**. Zero é um valor explícito. **Simulate 350 mV burst** executa o circuito selecionado e um S0 com os demais controles iguais. A seção exibe corrente de deslocamento, correntes condutivas, cargas, matriz diferencial e uma trajetória de tensão durante a recuperação.

Abra **Listening Session → Germanium Carrier Storage & Recovery**. O conjunto principal tem seis candidatos. A–F correspondem a Reference, Thermal, Depletion, Diffusion, Full Junction e Full Experimental. Os pares adicionais isolam S1 e S2, depleção versus difusão, combinação J3/S3, temperatura, captador e Character. Use primeiro Raw Level com a mesma entrada, depois calibre RMS Match e faça a comparação cega. Registre “No perceptible difference” quando apropriado e exporte o JSON da sessão.

O pacote tem 24 WAVs renderizados em Chromium pelo WASM servido mais a DI sintética. Cada candidato tem Direct e Balanced minimum-phase, em Raw Level e com RMS alinhado à referência do mesmo monitor. Os arquivos de audição usam PCM de 24 bits e um fator de reprodução comum de 0,25 aplicado ao sinal de circuito. O manifesto contém parâmetros completos, escalas, níveis, hashes e segmentos. A sessão ao vivo inclui os pares S1/S2 separados. [Pacote WAV](../artifacts/m103/listening-pack.zip) · [Manifesto](../artifacts/m103/listening-manifest.json)

Para reconstruir o pacote, compile o WASM e execute `M103_RENDER_PACK=1 npx playwright test m101-listening-render.spec.ts -g m103 --project=chromium` em `web/`. Os WAVs e o manifesto aparecem em `build/m103-listening/`.
