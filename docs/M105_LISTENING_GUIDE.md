# M10.5 · Roteiro de audição

Escolha um trecho de 10–20 segundos que tenha ataque de palheta, notas sustentadas e acordes. Fixe o ganho de entrada. Escute Direct e depois Cabinet Balanced minimum-phase, em volume confortável. Reserve 15 minutos.

1. **4 min · Physical Extensions.** Compare T0/J0/S0 com T2, J2 e S1. Use o mesmo trecho em Raw Level e depois em RMS Match. Observe ataque, brilho e sustentação.
2. **3 min · Optimization Transparency.** Compare Extended reference e exact. Faça algumas tentativas ABX com o áudio estabilizado em A, B e X. Registre a resposta de cada tentativa. Uma contagem curta serve para familiarização.
3. **6 min · Musical Profiles.** Compare Classic, Physical e Extended com o mesmo captador e OS. Use notas fracas, palhetadas fortes e acordes. Dê atenção à limpeza do volume no ensaio ao vivo.
4. **2 min · Notas.** Marque empate ou ausência de diferença perceptível quando aplicável. Exporte o JSON da sessão com os parâmetros e o contexto. Registre a condição em que o gabinete alterou a impressão.

A sessão ampliada lista todos os dez mecanismos. O pacote offline usa WASM do laboratório a 48 kHz, PCM de 24 bits, Direct e Balanced e versões Raw e RMS Match. O manifesto registra os hashes, os ganhos e a proveniência. A forma de onda sintética é mantida como entrada comum. Comparações entre saídas do captador passivo e da fonte Legacy devem levar em conta o significado diferente dessa entrada.

Para regenerar, execute `M105_RENDER_PACK=1 npm run test:browser -- m101-listening-render.spec.ts --project chromium -g 'render the m105'` em `web/`. O pacote está em `build/m105-listening/` e o workflow WASM publica `m105-listening-pack` como artefato.

O teste do pacote compara também o SHA-256 do áudio de circuito Float32, antes de monitoramento e quantização. Os dois caminhos do Extended produziram o mesmo hash.
