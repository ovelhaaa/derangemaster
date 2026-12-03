# DERangeMaster — Physics-Based Dallas Rangemaster DSP & Germanium Circuit Lab

Núcleo DSP white-box em **C++20** para o booster clássico **Dallas Rangemaster Treble Booster**, fundamentado na formulação **Nodal DK** (Holters & Zölzer) e nos modelos físicos de transistores PNP de germânio caracterizados na literatura científica (Holmes, Holters & van Walstijn — *DAFx-16*, *DAFx-17*, *DAFx-19* e Tese de PhD de Ben Holmes, 2019).

O mesmo núcleo C++ alimenta a biblioteca nativa, os testes científicos, o renderizador CLI, os benchmarks e o laboratório web interativo **DERangeMaster — Germanium Circuit Lab** compilado em WebAssembly (`AudioWorklet`, sem aproximações JS).

---

## Motores e Perfis Disponíveis

- **5 Engines:** `EM-DC` (Ebers-Moll estático), `EM-AC` (Ebers-Moll + $C_{eb}/C_{cb}$), `GP-DC` (Gummel-Poon completo estático), `GP-AC` (Gummel-Poon completo + capacitâncias de junção, padrão inicial), e `Holmes Calibrated` (Engine E, Tese Table 6.2 — mantido isolado como modelo experimental).
- **8 Perfis Caracterizados por SMU:** `oc44-01`, `oc44-02` (padrão), `oc44-03`, `oc44-dafx17`, `ac128-01`, `ac128-02`, `ac128-03`, `ac128-04` (com sinalização explícita da ausência de $C_{eb}$ nos datasheets históricos do AC128).
- **Oversampling Multirate:** `1x, 2x, 4x, 8x, 16x` com filtros FIR half-band de fase linear em cascata.

---

## Reprodutibilidade — Build e Execução

### 1. Build Native & Testes (Linux / macOS / Windows)

```bash
# Linux / macOS
./scripts/build-native.sh

# Windows (PowerShell)
./scripts/build-native.ps1
```

Manualmente via CMake:

```bash
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j 8
ctest --test-dir build --output-on-failure

# Matriz extensa completa de robustez (1.326 casos)
./build/test_robustness --mode full
```

### 2. Build WASM (Emscripten 3.1.62) & Equivalência Native/WASM

```bash
# Linux / macOS (com emsdk ativado)
./scripts/build-wasm.sh

# Windows (PowerShell)
./scripts/build-wasm.ps1

# Verificar equivalência numérica Native vs WASM (tolerância < 1e-5 FS)
node tools/analysis/test_wasm_equivalence.mjs
```

### 3. Laboratório Web (`web/` — Vite + TypeScript + AudioWorklet)

```bash
cd web
npm ci
npm run dev       # Servidor local de desenvolvimento (http://localhost:5173)
npm run typecheck
npm run build     # Gera web/dist (ou VITE_BASE_PATH=/derangemaster/ npm run build)
```

Ou usando o script de conveniência: `./scripts/build-web.sh` (ou `.ps1`).

### 4. Benchmarks e Validação Científica

```bash
# Benchmarks Native (64/128/256 amostras, 1x..16x, RealTime & Reference)
./build/rangemaster-bench --json artifacts/m7_benchmark_results.json

# Validação científica (SciPy Radau ODE, MNA 32x, DAFx-17 Fig. 10, BJT Gummel/CE)
python tools/analysis/validate_scientific.py

# Regressão M6 vs M7 & Análise Coerente de Aliasing
python tools/analysis/m7_validate_and_aliasing.py
```

---

## Documentação

### M10.3 — Carrier Storage Lab

Em **Research → Carrier Storage Lab**, o GP-AC oferece carga direta, reversa ou combinada com TF/TR configuráveis, hipótese de ancoragem e comparação de bursts contra S0. A sessão **Germanium Carrier Storage & Recovery** reúne comparações A/B e cegas. Os tempos são hipóteses de pesquisa. A referência padrão continua GP-AC/T0/J0/S0. [Relatório](docs/M103_IMPLEMENTATION_REPORT.md) · [Guia de audição](docs/M103_LISTENING_GUIDE.md) · [Pacote WAV](artifacts/m103/listening-pack.zip)

### M10.4 — Virtual Germanium Transistor Bench

Em **Research → Virtual Germanium Transistor Bench**, trace curvas DC, fuga, deriva térmica, carga e pequeno sinal com as mesmas equações do DSP. Clone um espécime, edite os parâmetros físicos e use o perfil no Rangemaster pelos slots A/B. As varreduras usam WASM num Worker. Os presets M10.4 incluem os perfis completos. [Guia](docs/M104_USER_GUIDE.md) · [Arquitetura](docs/M104_TRANSISTOR_BENCH_ARCHITECTURE.md) · [Validação](docs/M104_IMPLEMENTATION_REPORT.md)

### M10.5 · DSP, desempenho e audição

Em **Research → DSP Performance Monitor**, os atalhos físicos, oversampling e política de execução são independentes. Em **Listening Session**, use Physical Extensions, Optimization Transparency ou Musical Profiles com A/B, RMS Match e ABX em Blind Test. Os ensaios e o pacote WASM têm reprodução documentada. [Relatório M10.5](docs/M105_IMPLEMENTATION_REPORT.md) · [Roteiro de audição](docs/M105_LISTENING_GUIDE.md) · [Evidências](artifacts/m105/)

### M10.2 — Junction Physics Lab

Em **Research → Junction Physics Lab**, o GP-AC oferece J0–J3, configuração de depleção por junção, ancoragem nominal, curvas C–V/Q–V e telemetria da última amostra interna. Aplique explicitamente para preparar a nova configuração. O J0 permanece como referência padrão. Em **Listening Session → Germanium Junction Dynamics** estão as comparações A/B, com teste cego e opção de registrar ausência de diferença perceptível. [Relatório e resultados](docs/M102_IMPLEMENTATION_REPORT.md) · [Guia de audição](docs/M102_LISTENING_GUIDE.md) · [Pacote WAV](artifacts/m102/listening-pack.zip)

### M10.1B — Germanium Thermal Lab

No modo **Research**, selecione GP-AC ou GP-DC e abra **Germanium Thermal Lab**. Escolha T0–T3, a temperatura de junção e a política de bias. Use **Apply Thermal Configuration** para aplicar ou calcular R2. Em **Listening Session → Germanium Temperature & Bias**, compare as configurações em Direct e Cabinet Balanced ou use o pacote de WAVs com a mesma DI. Os coeficientes são hipóteses de pesquisa e a sonoridade padrão continua em Reference. [Roteiro de audição](docs/M101_LISTENING_GUIDE.md) · [Pacote WAV](artifacts/m101/listening-pack.zip) · [Relatório técnico e evidências](docs/M101_IMPLEMENTATION_REPORT.md)

### Etapa M7 (Endurecimento Numérico & Laboratório WASM)
- [docs/M7_IMPLEMENTATION_REPORT.md](docs/M7_IMPLEMENTATION_REPORT.md) — Resumo arquitetural da etapa M7.
- [docs/M7_NUMERICAL_AUDIT.md](docs/M7_NUMERICAL_AUDIT.md) — Auditoria das correções P0 (transacionalidade, LM, homotopia, LU equilibrada, orçamento global).
- [docs/M7_VALIDATION_REPORT.md](docs/M7_VALIDATION_REPORT.md) — Regressão M6 vs M7, matriz estendida de testes e investigação do platô de aliasing.
- [docs/M7_BENCHMARK_REPORT.md](docs/M7_BENCHMARK_REPORT.md) — Benchmarks Native e medições AudioWorklet em Chromium.
- [docs/WASM_ARCHITECTURE.md](docs/WASM_ARCHITECTURE.md) — Arquitetura AudioWorklet, dual-instance crossfade, latência e memória fixa.
- [docs/WASM_LISTENING_GUIDE.md](docs/WASM_LISTENING_GUIDE.md) — Guia de uso musical, A/B, Level Match, comparação cega e monitoramento.
- [docs/WASM_MANUAL_TEST_PLAN.md](docs/WASM_MANUAL_TEST_PLAN.md) — Roteiro de qualificação manual (guitarra real USB, Chrome/Firefox, GitHub Pages).
- [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) — Limitações físicas, numéricas e experimentais registradas.

### Fundamentos Científicos (M0–M6)
- [docs/RESEARCH_SYNTHESIS.md](docs/RESEARCH_SYNTHESIS.md)
- [docs/CIRCUIT_DERIVATION.md](docs/CIRCUIT_DERIVATION.md)
- [docs/SOLVER_DESIGN.md](docs/SOLVER_DESIGN.md)
- [docs/TRANSISTOR_PROFILES.md](docs/TRANSISTOR_PROFILES.md)
- [docs/VALIDATION_REPORT.md](docs/VALIDATION_REPORT.md)
- [docs/BENCHMARK_REPORT.md](docs/BENCHMARK_REPORT.md)
- [docs/LISTENING_GUIDE.md](docs/LISTENING_GUIDE.md)

## M7.1 stability and listening readiness

The stabilization branch preserves the M7 physical core and adds atomic C ABI v1,
block-boundary transitions, constant 73-sample laboratory alignment, local guitar
reference capture, offline Workers, reproducible export manifests and six listening
sessions. Generated WASM/worklet files are no longer versioned: build C++ first.

```powershell
./scripts/build-wasm.ps1
cd web
npm ci
npm run build
npm test
npx playwright install chromium firefox
npm run test:browser
# Optional ten-minute real AudioWorklet qualification:
$env:RUN_SOAK='1'; npm run test:browser -- --project chromium
```

Reports: [implementation](docs/M71_IMPLEMENTATION_REPORT.md),
[worklet audit](docs/M71_AUDIOWORKLET_AUDIT.md),
[transitions](docs/M71_TRANSITION_VALIDATION.md),
[browser qualification](docs/M71_BROWSER_BENCHMARK.md),
[musical protocol](docs/MUSICAL_EVALUATION_PROTOCOL.md).

First listen: GP-AC, OC44 #2, 4.7 nF, Boost 100%, nominal bias/supply, 8x,
0.35 V/FS as an exploratory starting point. Capture four seconds, loop it, load
Session 01 and calibrate RMS A/B. Record ties freely; the engine choice remains
musical. The intended [public lab](https://ovelhaaa.github.io/derangemaster/)
returned 404 during M7.1; enable GitHub Actions as the repository's Pages source.

Qualification: 9 native tests, 1326 stress cases and 18 WASM/web tests pass. Both
Chromium and Firefox pass Worker/audio integration and production-subpath smoke.
Ten-minute stress runs have zero observed numeric failures, but the reduced-replay
run still measures 1.024% callbacks over budget with a 1 ms clock. See the browser
report before treating this as strict real-time qualification on your device.
Review: [draft PR #1](https://github.com/ovelhaaa/derangemaster/pull/1).

## M8 distortion and monitoring investigation

The local M8 implementation adds a qualified shared monitoring graph, synthetic cabinet reference, stage meters, physical emitter degeneration, candidate listening session and reproducible measurements. Start with [the implementation report](docs/M8_IMPLEMENTATION_REPORT.md) and [listening guide](docs/M8_LISTENING_GUIDE.md). The [candidate catalogue](docs/M8_CANDIDATE_CATALOG.md) contains hypotheses for audition, with no approved winner. M8 has not yet been published to GitHub Pages.

## M8.1 continuous physical controls

Character represents the physical emitter bypass resistance (0–1 kΩ main range, exact Advanced Ω and open branch retained). Positive resistance updates preserve capacitor voltage/charge and recompute algebraic currents without replay; zero crossings and C1/C2 changes retain candidate transitions. Extended is the initial presentation; Classic and Research change visibility, and Restore Classic explicitly resets the active slot. Drive = input V/FS, Boost = physical collector pot, Bias = R2, Level = post-circuit trim. C1 applies on gesture release.

Eight experimental presets, Continuous Character & Voicing, and synthetic minimum-phase cabinets are available; nominal startup and M8 A–E remain. Use 8× for reference listening. See [implementation](docs/M81_IMPLEMENTATION_REPORT.md), [mapping](docs/M81_CHARACTER_MAPPING.md), [state transfer](docs/M81_DYNAMIC_STATE_TRANSFER.md), [benchmark](docs/M81_PERFORMANCE_BENCHMARK.md), and [listening guide](docs/M81_LISTENING_GUIDE.md). Raw data/scripts are in artifacts/m81 and tools/analysis/m81_*. These are measured exploratory changes, not user-approved tone or strict realtime/no-click certification.

## M9 physical source experiment

Legacy/Buffered remains the default. Guitar Interaction optionally resolves a passive pickup, physical volume/tone pots and cable inside the pedal MNA network. Research exposes electrical values and measured reference curves; the Pickup Loading & Guitar Cleanup session supplies exploratory comparisons. A common DI can be colored twice in passive mode. DI load reconstruction is an experimental offline CLI, not a realtime input mode. See [implementation and open qualification items](docs/M9_IMPLEMENTATION_REPORT.md) and [listening guide](docs/M9_LISTENING_GUIDE.md).


## M9.1 — Dynamic Integration Lab (experimental)

M9.1 adds opt-in event-localized Backward Euler/theta integration, bounded physical Character slew, measured transition viewing and the **Dynamic Controls & Transition Quality** listening session in Research. Original production integration and sound remain the default. See [implementation and acceptance status](docs/M91_IMPLEMENTATION_REPORT.md), [independent reference qualification](docs/M91_SPICE_VALIDATION.md) and the [short listening guide](docs/M91_LISTENING_GUIDE.md). Numerical results are not musical approval.
