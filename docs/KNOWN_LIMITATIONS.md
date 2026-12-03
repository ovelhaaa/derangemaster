# KNOWN_LIMITATIONS — Limitações Técnicas e Físicas Conhecidas

Este documento registra as limitações físicas, numéricas e experimentais conhecidas do DERangeMaster até a etapa M10.3.

---

## 1. Itens da Auditoria M6 Resolvidos em M7

- Atualizações não transacionais de parâmetros e ausência de validação `NaN`/`±Inf` na C ABI e em `RangemasterEngine`: **resolvido em M7A**.
- Reconstrução de matrizes em mudanças apenas de ganho e `std::pow()` por amostra: **resolvido em M7A**.
- Atualização inconsistente da configuração `pnjlim` ao trocar transistor/engine: **resolvido em M7A**.
- Rótulo incorreto de Levenberg-Marquardt (`J - λI`) e âncora inconsistente de homotopia: **resolvido em M7A**.
- Ausência de orçamento global por amostra e exposição explícita do condicionamento MNA: **resolvido em M7A** (LU equilibrada de Ruiz + refinamento iterativo).
- Platô aparente de `32 dB` de aliasing acima de `4x`: **explicado em M7B** (energia do 7º harmônico a `24.5 kHz` dobrando para `23.5 kHz` na banda de transição `20–24 kHz` do Estágio 0; supressão na banda audível `0–20 kHz` cresce monotonicamente de `15.5 dB` em `1x` até `69.3 dB` em `16x`).

---

## 2. Ausência de Medição Direta em Hardware Físico Real

- Não houve comparação elétrica contra um pedal Dallas Rangemaster físico em bancada nem contra eventuais áudios experimentais externos não publicados com a tese de Ben Holmes.
- A entrada ao vivo (`getUserMedia()`) com guitarra elétrica e interface USB real não foi testada fisicamente no ambiente automatizado de desenvolvimento (ver roteiro manual em [docs/WASM_MANUAL_TEST_PLAN.md](WASM_MANUAL_TEST_PLAN.md)).

---

## 3. Referência linear e modelos experimentais

- GP-AC/T0/J0/S0 preserva as capacitâncias lineares de datasheet e a temperatura nominal de Holmes. T1–T3, J1–J3 e S1–S3 são extensões experimentais.
- Os dados disponíveis não identificam depleção e difusão separadamente. A ancoragem ajusta a diagonal local até o limite de depleção zero. Oferece uma hipótese para quantificar a dupla contabilização.

---

## 4. Dado Faltante de $C_{eb}$ nos Perfis AC128

- Os datasheets históricos do **AC128** usados por Holmes (2019, Table 4.3) informam $C_{cb} = 100\text{ pF}$ mas omitem $C_{eb}$. Todos os perfis `ac128-01..04` mantêm `hasCeb = false` (`Ceb = 0`) com alerta explícito na interface, em vez de inventar valores não publicados.

---

## 5. Alimentação ideal e fonte de guitarra

- A bateria é uma fonte DC ideal. Legacy usa resistência de fonte configurável. Os perfis passivos usam redes RLC hipotéticas e carecem de caracterização individual de captador e cabo.

---

## 6. Natureza Não Física do Engine E e do Modo de Ablação GP

- O **Engine E** (`calibrated-oc44`, Holmes 2019 Table 6.2) polariza com $V_c \approx -0{,}305\text{ V}$ devido ao ajuste numérico original ($C_2 \approx 6{,}252 \times 10^{-26}\text{ F}$) e permanece estritamente isolado e marcado como **Experimental**.
- O **GP Research Ablation Mode** (desativação seletiva de capacitâncias, Early, fugas, knee ou resistências internas) é uma ferramenta matemática experimental para estudo de formulação, não devendo ser interpretado como perfis físicos caracterizados em laboratório.

---

## 7. Cadeia Auxiliar de Monitoramento e Alinhamento de Latência no Navegador

- O modo opcional **`Aux Amp + IR`** na cadeia de monitoramento do laboratório WASM utiliza uma curva de saturação simples auxiliar para audição musical em fones; **não** constitui emulação física validada de um amplificador valvulado específico e pode ser desativado integralmente (`Direct`) ou substituído por qualquer WAV de Cabinet IR próprio do usuário.
- M7.1 replaces linear Dry interpolation with an exact integer 73-sample delay and a 63-tap fractional FIR on wet paths. Near-Nyquist limitations remain; see the measured frequency-response report.

## M7.1 remaining qualification limits

- Real guitar capture is implemented, but no physical guitar/interface was available
  for the automated tests. Musical preference and real-device dropout checks remain
  the user's listening step. Synthetic DI is explicitly identified.
- Replay length 16,384 is validated on a nominal amplitude-step sine across all five
  engines, not every technical impedance, sample rate or saturation history.
  Nonidentical configurations use a controlled transition, not exact state transfer.
- Preparation remains on the audio thread at a block boundary. Progressive replay
  bounds replay work, but a slow machine can still miss a deadline during matrix/DC
  preparation. Timing telemetry must be inspected; device underruns are not measured.
- Level matching discards 250 ms, aligns the same interval and rejects silence or
  gains outside 0.05..8. It is static RMS matching, not perceptual equivalence.
- Full Tail has bounded two-second circuit decay plus bounded IR extension; extreme
  allowed time constants may remain above silence at the cutoff.
- Auxiliary WaveShaper oversampling and Convolver scheduling are browser algorithms;
  exact live/offline null equivalence of that optional chain has not been established.
- Worklet sample buffers are fixed, but telemetry, control messages and completed
  capture copies allocate. JS heap readings include test harness allocations and GC.
- Offline jobs can be terminated; browser-native monitoring renders may finish in
  the background before cancellation is observed. No audio is sent to a server.
- GitHub Pages published M10.2 after merges #6 and #7. The M10.3 PR builds a separate qualification artifact. [Pages run](https://github.com/ovelhaaa/derangemaster/actions/runs/47104955066)
- Native/WASM equivalence is currently sampled for engines A-D at 8x; it is not a new
  exhaustive numerical requalification across every physical parameter combination.

- The final ten-minute stress recording still reports 2304 / 225089 callbacks above
  the 2.667 ms budget (1.024%), measured with 1 ms quantization. P95 is 2 ms,
  P99/P99.9 3 ms and maximum 7 ms. Do not claim strict real-time qualification;
  use 8x as a first listening setting and inspect this machine's callback telemetry.
- The optional monitoring export is mono; stereo IR/live monitoring need not null
  exactly against that fold-down. IR hash, channels, sample rate and gain are recorded.

## M8.1 qualification limits

Positive Rbypass updates now reconstruct capacitor currents from voltage constraints, with quantum-boundary transactions and a 20 Hz cap. Short-browser response measurements are available; zero/positive transitions, C1/C2, engine, transistor and oversampling still replay. Large-step adjacent deltas are quantified but not a perceptual no-click/zipper certificate. The mapping/1 kΩ endpoint and preset names await user audition. Full long-duration realtime/device-dropout qualification, complete operational-region maps and exhaustive normalized IM spectra remain open. Bias remains direct R2 rather than a target-voltage search.

Cepstral cabinets reduce energy delay; group delay remains frequency-dependent and browser/hardware latency is not measured. FIR length/cost remains 1,025 taps. Live IR crossfade fades the old path for 25 ms, not its full arbitrary tail; rapid IR changes queue the latest buffer until the active fade completes. Meter event counts are sampled overlapping over-FS windows, not unique clipping events. Phase-independent exact power matching, real DI evidence and subjective musical approval are absent. See M81 reports for measured scope.

## M9 extension

M9 adds a hypothetical passive electrical source, not a physical string/magnetic model. Abrupt physical updates can excite short trapezoidal ringing; the new high-Q replay/warmup range is not comprehensively qualified. DI reconstruction is an offline bounded electrical estimate. See M9_IMPLEMENTATION_REPORT.md and M9_DI_RECONSTRUCTION.md.


## M9.1 qualification boundary

Localized BE reduces selected matched-reference Character transition errors; it is experimental and does not establish universal absence of clicks or musical approval. Original integration remains the production default. Full nonlinear SPICE coverage of the transistor/source/Range catalog, alternative slew laws, total nonlinear energy accounting, automation sidebands and broader long real-time browser soak coverage remain partial (selected ten-minute Chromium Legacy 4x and passive 8x runs passed). Ideal Volume/Tone endpoints still use structural replay and can respond more slowly. The 16,384-sample warmup remains conservative rather than an automatically shortened pole estimate. See [M9.1 implementation and acceptance status](M91_IMPLEMENTATION_REPORT.md).


## M10.1B thermal qualification boundary

Junction temperature is externally imposed. Published profiles supply the nominal parameters, while the thermal coefficients are common engineering hypotheses. Breakdown, self-heating and temperature-dependent junction capacitance remain outside this model. The sampled R2 scan can miss tangency and narrowly spaced roots. Ambiguous, unresolved and invalid transactions preserve the active configuration. A collector-voltage match also changes the input network through R2. [Thermal catalog](M101_THERMAL_PROFILE_CATALOG.md) · [Rebias evidence](M101_REBIAS_ALGORITHM.md)

## M10.2 depletion hypotheses

Published capacitances are biased datasheet values. Each J1–J3 curve relies on explicitly selected parameters and the AC128 emitter-base curve is unavailable. The forward continuation covers the numerical domain with a depletion polynomial. Independent C–V temperature coefficients and specimen calibration remain open. Strong bursts show integration-sensitive differences against SPICE. [Profile catalog](M102_JUNCTION_PROFILE_CATALOG.md) · [SPICE comparison](M102_SPICE_VALIDATION.md)

## M10.3 carrier storage

TF/TR are research hypotheses. S1–S3 model quasi-static charge, giving circuit-dependent recovery with the existing external caps. Bias-dependent TF and excess phase are outside this release. The −41 dBc alias plateau arises in the transition band near 21.5 kHz. A low measured electrical difference in the audible band still requires listening evaluation. [Transit-time catalog](M103_TRANSIT_TIME_CATALOG.md) · [Oversampling data](../artifacts/m103/oversampling.json) · [Listening guide](M103_LISTENING_GUIDE.md)

Headless callback timing includes reported deadline overruns. It supplies no physical playback dropout count. High-amplitude transient SPICE comparison shows larger residuals at the nominal internal rate than at its doubled rate. Pickup-resonance and temperature/Character results apply to selected source networks, and the output package uses a synthetic DI. Subjective audition is pending. [Numerical evidence](M101_NUMERICAL_VALIDATION.md) · [Listening guide](M101_LISTENING_GUIDE.md)
