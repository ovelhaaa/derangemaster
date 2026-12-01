# WASM architecture (M7.1)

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
Offline tasks instantiate their own module inside a Worker; cancellation terminates
that worker. Web Audio monitoring uses asynchronous `OfflineAudioContext` after
worker circuit rendering. An idle main-thread module remains only for configuration
validation compatibility, not audio sample rendering.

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
