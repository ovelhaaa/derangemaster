# WASM laboratory architecture

The C++ source is the only DSP authority. Build with Emscripten 3.1.62 using
`scripts/build-wasm.ps1` or `.sh`, then run `npm ci` and `npm run build` in `web`.
Generated glue, WASM, stamps and worklet bundles are ignored by Git. Only
`web/public/wasm/rangemaster_dsp.wasm` is served at runtime. The source-side JS
file is generated glue used by the bundlers, not a second WASM binary.

The runtime verifies the WASM SHA-256 before main-thread or Worker instantiation. The build rejects stale C++/ABI sources and mismatched JS/WASM hash pairs. It
regenerates the worklet and build identity. Emscripten version is pinned in CI.
Commit, dirty flag, source hashes and WASM hash distinguish local uncommitted
builds; a dirty build must not be described as exactly the named commit.

Audio initialization follows a user gesture. Main fetches the WASM bytes and
transfers a copy to the worklet. The worklet instantiates outside `process()`.

The [M10.4 transistor bench](M104_TRANSISTOR_BENCH_ARCHITECTURE.md) owns an independent analysis Worker and WASM instance. Its requests carry complete nominal configuration snapshots. The [v7 extension](M104_WASM_INTEGRATION.md) copies custom transistor parameters by value into the engine used by the worklet and offline renderer. The ordinary A/B candidate transition acknowledges the applied snapshot.
Offline tasks instantiate their own module inside a Worker; cancellation terminates
that worker. Web Audio monitoring uses asynchronous `OfflineAudioContext` after
worker circuit rendering. The auxiliary main-thread module supplies configuration validation and explicit thermal rebias preparation. Audio playback uses the worklet module.

WASM memory is fixed at 16 MiB per module. Input, active/candidate outputs and
replay input/output are separate allocations. Input history and delay rings are
65,536 samples; scope is 512, timing window 4096 callbacks. Telemetry/message
objects and capture completion can allocate: this is not a zero-allocation claim.
See [worklet audit](M71_AUDIOWORKLET_AUDIT.md) for state transitions and timing.

## Complete configuration ABI v1

`RangemasterConfigC` has size 104 and alignment 8 in both native and wasm32 builds.
All fields use fixed-width integers or IEEE double, no pointers or C++ bool.
WASM/TypeScript byte order is little endian. Compile-time assertions cover every
offset; TypeScript uses explicit DataView offsets, verified against actual WASM.

| Offset | Field | Type |
|---:|---|---|
| 0 | abiVersion = 1 | uint32 |
| 4 | structSize = 104 | uint32 |
| 8 | engine | int32 |
| 12 | transistor | int32 |
| 16 | oversampling (1,2,4,8,16) | int32 |
| 20 | gpAblationMask | uint32 |
| 24 | boost | double |
| 32 | rangeNf | double |
| 40 | inputVolts | double |
| 48 | outputRefVolts | double |
| 56 | outputTrimDb | double |
| 64 | biasTrim | double |
| 72 | supplyVolts | double |
| 80 | sourceOhms | double |
| 88 | loadOhms | double |
| 96 | potTaper | int32 |
| 100 | boostLinearApprox (0/1) | int32 |

`rangemaster_apply_config` returns 1 on success, -1 for null arguments, -2 for
version/size mismatch, -3 for core transaction/preparation failure, or
`-(100 + fieldIndex)` for an invalid field (zero-based declaration order).
Example: outputRefVolts is field 9, error -109. `get_config` requires the caller
initialize version and size. Version and size queries are exported. Solver profile
is a separate execution policy (RealTime live/matching, Reference export), not
a transistor/circuit parameter. Existing individual setters remain supported.

Validation precedes exactly one core transaction. Digital-only changes rebuild
nothing. Multiple changed physical fields rebuild once. A rejected transaction
preserves configuration, circuit state and rebuild count. Unit conversion noise
from F to nF and back does not turn digital updates into physical updates.

The listening laboratory adds alignment to 73 base samples on all paths; core
latencies remain independently available. It uses integer Dry delay and a 63-tap
fractional FIR for wet paths. This is not baked into the reference C++ engine.
No SharedArrayBuffer or special hosting response headers are required.

## M8.1 parameter policy

The physical extension v2 remains 128 bytes with v1 base 104 bytes; Character adds no ABI field. Resistance is the source of truth. A: input/output digital scaling and monitor gain smoothing. B: same-topology positive Rbypass (plus existing Bias/Boost paths), coalesced at boundaries, 20 Hz rebuild cap. C: zero/positive/open changes, C1/C2, engine/profile/oversampling/ablation, candidate warmup and crossfade. Digital requests no longer advance the physical throttle. Telemetry adds parametric/structural/coalesced counters and histogram P50. Reset-performance-metrics resets timing only; no DSP state is reset.

At positive resistance updates the native core solves the fixed capacitor-voltage constraints and reconstructs x and current under candidate matrices, retaining oversampling histories and alignment rings. Failure is transactional. Old nonlinear homotopy anchors are invalidated after matrix changes. Capacitance switching does not use this path. Detailed derivation: M81_DYNAMIC_STATE_TRANSFER.md. Browser counters and timing are diagnostic, not RT guarantees.

## M9 extension

M9 source extension v3 (216 bytes) preserves v1/v2 full imports as Legacy/Buffered. A/B, offline and Worklet paths share the same source configuration serializer. See M9_COUPLED_CIRCUIT_ARCHITECTURE.md.


## M9.1 dynamic integration research

Research-only policy v1 configures physical-time localized BE/theta integration without changing circuit configuration ABI v1/v2/v3. The DSP prepares distinct companion matrix sets during configuration, preserves physical C/L endpoints and transforms histories without advancing time. Default policy is unchanged trapezoidal. Character slew is bounded at callback boundaries; requested/applied/final-confirmed states are distinct, and later valid IDs supersede ramps. Research settings are session-only. See [event integration](M91_EVENT_LOCALIZED_INTEGRATION.md) and [physical smoothing](M91_PHYSICAL_SMOOTHING.md).

WASM keeps fixed 16 MiB memory, reserves 256 KiB stack and enables overflow checking to accommodate bounded alternate-matrix transactions. Existing oversampling limits, 2x2 Newton solve, structural replay/crossfade and sample-loop allocation policy remain. Research telemetry reports processed damping samples, entered events and alternate matrix preparations at the established telemetry interval.

## M10.1B full thermal configuration

The v4 payload is 320 bytes and embeds source v3 (216 bytes), which embeds physical v2 and base v1. Offsets 216–236 are uint32 version, size, model version, rebias version, T0–T3 model and bias policy. Offset 240 starts ten float64 values: kelvin, target collector voltage, prepared R2, and the seven thermal coefficients. The base engine, nominal profile and bias trim remain the shared physical reference. Original config ABI queries still report v1 / 104 bytes. Existing full v1/v2/v3 imports select Reference. Legacy individual setters retain a previously applied v4 policy.

Rebiased settings include the validated resistance. Apply prepares it on the auxiliary module and sends a complete immutable request to the worklet. Neither applying a v4 payload nor replaying a saved preset calls the search. Worklet candidate validation checks the total physical configuration and live solver's resolved target. Reprepare, oversampling, reset, structural replay, A/B and the offline renderer share the same fields. Edits that invalidate the stored collector target are rejected and preserve the confirmed configuration. To change the target through the lab, restore reference bias and explicitly Apply Rebias again. Engines A/B/E reject active thermal models or rebias. Engine E uses its independent calibration.

`Set Reference Temperature` changes the panel draft in kelvin. `Select Reference Model` sets T0 in the draft. Apply commits the draft and explicitly resolves a selected Rebiased policy against its previous target or against the nominal collector voltage on first use. `Restore Reference Bias` releases the effective R2 override and retains the user's underlying trim and other thermal settings. `Restore Reference` resets the entire thermal extension to T0, nominal temperature, default coefficients and uncompensated bias. The separate circuit restore resets the full slot. The applied thermal telemetry accompanies the DC operating point and confirmed slot state.

## M10.2 full junction configuration

The v5 payload is 400 bytes and embeds the full 320-byte thermal v4 recipe. Offsets 320–332 store four uint32 fields (version, size, J0–J3 and anchor provenance). At 336 and 368 the EB and CB records each contain four float64 values (Cj0 F, Vj V, m and FC). The legacy full v1–v4 endpoints select J0. Individual setters preserve a compatible experimental recipe. The selected profile still owns the reference matrix capacitances. Applied Cj0 values are stored once and the ABI reads them verbatim across serialization and import.

Apply validates the complete configuration on an auxiliary WASM handle. The Worklet treats a changed junction recipe as structural and independently prepares its replay/crossfade candidate. Browser presets and the offline worker use the same serializer. The curve API evaluates the same charge law as the solver and the compact telemetry is sampled at the existing reporting cadence for configured slots. It reports voltages, differential capacitances, charges, displacement currents, conductive and total terminal currents, and the last accepted θ. [Junction state and transfer](M102_CHARGE_CONSERVATION.md)

## M10.3 carrier storage extension

ABI v6 embeds the complete 400-byte v5 payload. Offsets 400–420 contain version 6, size 440, storage model version 1, S0–S3 bitmask, parametrization hypothesis and a reserved zero field, all uint32. Offsets 424 and 432 contain float64 TF and TR in seconds. Full imports from v1–v5 select S0. Presets, A/B, the worklet and the offline renderer use the same versioned serializer.

Storage and thermal changes that affect the charge law are structural worklet transitions. A candidate validates and replays input independently before crossfade. The v6 probe reads 19 doubles at the last accepted internal sample, including the full 2×2 differential charge matrix and Jacobian condition. The research burst invokes the same served WASM on an auxiliary handle and reruns the circuit with S0. [ABI declarations](../src/abi/rangemaster_c_api.h) · [State and homotopy](M103_STATE_AND_HOMOTOPY.md)

## M10.5 · Qualidade física e orçamento

O seletor de otimização usa `rangemaster_set_optimization_policy` no mesmo handle, fora do loop de amostras. As estruturas de configuração v1–v7 continuam compatíveis. O Worklet suporta uma política experimental de replay pós-render com orçamento estimado, e mantém o replay fixo por padrão. A telemetria de fases e o nível de sondas são configuráveis para ensaio. A bancada usa um Worker reaproveitável e resultados identificados por revisão. [Transições](M105_STRUCTURAL_TRANSITIONS.md) · [Tempo real](M105_REALTIME_QUALIFICATION.md)
