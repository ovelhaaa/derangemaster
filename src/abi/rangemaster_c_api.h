#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct RangemasterHandle RangemasterHandle;

// ABI v1: little-endian WASM, natural alignment 8, size 104. No pointers/bools.
// apply: 1 success, -1 null, -2 ABI/size, -3 core preparation failure;
// invalid field: -(100 + zero-based field index), in declaration order.
typedef struct RangemasterConfigC {
    uint32_t abiVersion;
    uint32_t structSize;
    int32_t engine;
    int32_t transistor;
    int32_t oversampling;
    uint32_t gpAblationMask;
    double boost;
    double rangeNf;
    double inputVolts;
    double outputRefVolts;
    double outputTrimDb;
    double biasTrim;
    double supplyVolts;
    double sourceOhms;
    double loadOhms;
    int32_t potTaper;
    int32_t boostLinearApprox;
} RangemasterConfigC;
// M8 physical extension v2. Legacy v1 remains byte-for-byte compatible.
// Atomic application includes the complete v1 base plus topology fields.
// extensionVersion=2, sizeof=128; base header remains v1/104.
typedef struct RangemasterPhysicalConfigC {
    RangemasterConfigC base;
    double emitterCapUf;
    double bypassOhms;
    uint32_t emitterBypassEnabled;
    uint32_t extensionVersion;
} RangemasterPhysicalConfigC;
// Source extension v3, size 216, SI units. Old full configs always select legacy.
typedef struct RangemasterSourceConfigC {
    RangemasterPhysicalConfigC physical;
    uint32_t extensionVersion, structSize, passiveEnabled, volumeTaper;
    double windingOhms, inductanceH, parasiticF, volumeOhms, volume;
    double toneOhms, tone, toneF, cableF;
} RangemasterSourceConfigC;
int32_t rangemaster_get_source_config(const RangemasterHandle*, RangemasterSourceConfigC*);
int32_t rangemaster_apply_source_config(RangemasterHandle*, const RangemasterSourceConfigC*);
// terminal volts, pedal input amps, inductor amps from last internal sub-sample.
int32_t rangemaster_get_source_probe(const RangemasterHandle*, double*, uint32_t);
int32_t rangemaster_get_physical_config(const RangemasterHandle*, RangemasterPhysicalConfigC*);
int32_t rangemaster_apply_physical_config(RangemasterHandle*, const RangemasterPhysicalConfigC*);
// Full laboratory configuration, extension v4. Base biasTrim is the
// reference trim; an explicitly prepared R2 is applied in Rebiased mode.
typedef struct RangemasterThermalConfigC {
    RangemasterSourceConfigC source;
    uint32_t extensionVersion, structSize, modelVersion, rebiasVersion;
    uint32_t model, biasMode;
    double temperatureK, targetVc, effectiveR2;
    double transportActivationEv, transportExponent;
    double emitterLeakageActivationEv, emitterLeakageExponent;
    double collectorLeakageActivationEv, collectorLeakageExponent, betaExponent;
} RangemasterThermalConfigC;
int32_t rangemaster_apply_thermal_config(RangemasterHandle*, const RangemasterThermalConfigC*);
int32_t rangemaster_get_thermal_config(const RangemasterHandle*, RangemasterThermalConfigC*);
// Control thread only. Returns 1 or -(1 + RebiasStatus). Writes R2 and Vc on success.
int32_t rangemaster_find_thermal_r2(const RangemasterHandle*, const RangemasterThermalConfigC*,
                                  double minR2, double maxR2, double* result);
// Requested K, applied K, reference K, Vt, Is, Ise, Isc, betaF, betaR,
// reference R2, effective R2, target Vc, residual Vc, biasMode.
int32_t rangemaster_get_thermal_state(const RangemasterHandle*, double* out, uint32_t count);

// Full extension v5, size 400. Stored Cj0 is authoritative for every anchor.
typedef struct RangemasterDepletionParametersC {
    double zeroBiasF, potentialV, grading, forwardCoefficient;
} RangemasterDepletionParametersC;
typedef struct RangemasterJunctionConfigC {
    RangemasterThermalConfigC thermal;
    uint32_t extensionVersion, structSize, model, anchor;
    RangemasterDepletionParametersC eb, cb;
} RangemasterJunctionConfigC;
int32_t rangemaster_apply_junction_config(RangemasterHandle*, const RangemasterJunctionConfigC*);
int32_t rangemaster_get_junction_config(const RangemasterHandle*, RangemasterJunctionConfigC*);
// Instantaneous last-accepted internal sample: V, F, C and A (each EB/CB),
// conduction and total current (each B/C/E), then theta. 15 doubles.
int32_t rangemaster_get_junction_state(const RangemasterHandle*, double* out, uint32_t count);
// In-place pairs: read voltage from each first element, then write charge and C.
int32_t rangemaster_evaluate_depletion(const RangemasterDepletionParametersC*, double* pairs, uint32_t count);

// Full extension v6, 440 bytes. Nested headers use their original versions.
// TF and TR are seconds. Config versions 1–5 select S0.
typedef struct RangemasterStorageConfigC {
    RangemasterJunctionConfigC junction;
    uint32_t extensionVersion, structSize, modelVersion, model;
    uint32_t hypothesis, reserved;
    double tf, tr;
} RangemasterStorageConfigC;
int32_t rangemaster_apply_storage_config(RangemasterHandle*, const RangemasterStorageConfigC*);
int32_t rangemaster_get_storage_config(const RangemasterHandle*, RangemasterStorageConfigC*);

typedef struct RangemasterTransistorParametersC {
    uint32_t modelVersion; /* 1 */
    uint32_t capacitanceMask; /* bit 0 EB present, bit 1 CB present */
    /* Tref; EM (Is, betaF, betaR, Nf, Nr, Vt); GP (same six followed by
       Vaf, Var, Ikf, Ikr, Ise, Isc, Ne, Nc, Rb, Re, Rc); Ceb, Ccb. SI units. */
    double values[26];
} RangemasterTransistorParametersC;

typedef struct RangemasterCustomConfigC {
    RangemasterStorageConfigC storage;
    uint32_t extensionVersion; /* 7 */
    uint32_t structSize;
    RangemasterTransistorParametersC profile;
} RangemasterCustomConfigC;

int32_t rangemaster_apply_custom_config(RangemasterHandle*, const RangemasterCustomConfigC*);
int32_t rangemaster_get_custom_config(const RangemasterHandle*, RangemasterCustomConfigC*);
int32_t rangemaster_get_catalog_parameters(int32_t transistor, RangemasterTransistorParametersC*);
/* In-place rows of 46 doubles. Inputs x, y and frequency occupy columns 0–2.
   The remaining columns are defined in docs/M104_WASM_INTEGRATION.md. */
int32_t rangemaster_transistor_bench(const RangemasterHandle*, uint32_t version, uint32_t fixture,
                                    uint32_t terminal, double loadOhms, double* rows, uint32_t count);
/* Settings: amplitude (V), drive/load resistance (ohms), supply (V), pulse
   hold/rise/fall (s). Rows: t, valid, Veb, Vcb, Vc, Ib, Ic, Qeb, Qcb, drive. */
int32_t rangemaster_transistor_pulse(const RangemasterHandle*, uint32_t version, uint32_t terminal,
                                    const double* settings, double* rows, uint32_t count);
// 19 doubles: V(EB,BC), diffusion Q(EB,BC), total junction Q(EB,BC),
// displacement I(EB,BC), conduction I(B,C,E), differential C (row-major),
// retained depletion scales (EB,BC), theta, Jacobian condition number.
int32_t rangemaster_get_storage_probe(const RangemasterHandle*, double* out, uint32_t count);

// Research API v1, independent of preset/config ABI versions 1/2/3.
int32_t rangemaster_set_research_integration(RangemasterHandle*, uint32_t version, double microseconds, double theta);
double rangemaster_get_research_damping_samples(const RangemasterHandle*);
double rangemaster_get_research_events(const RangemasterHandle*);
double rangemaster_get_research_matrix_builds(const RangemasterHandle*);
// Offline research snapshot: 9 storage endpoints, 9 conjugates, 9 histories.
// Call after a processed block; unlike legacy UI telemetry this reads live core state.
int32_t rangemaster_get_research_storage_state(const RangemasterHandle*, uint32_t version, double*, uint32_t count);
uint32_t rangemaster_get_config_abi_version(void);
uint32_t rangemaster_get_config_struct_size(void);
int32_t rangemaster_apply_config(RangemasterHandle*, const RangemasterConfigC*);
int32_t rangemaster_get_config(const RangemasterHandle*, RangemasterConfigC*);

typedef struct RangemasterDiagnosticsC {
    uint64_t totalCalls;
    uint64_t totalIterations;
    uint64_t totalSubIterations;
    uint32_t maxIterationsObserved;
    double meanIterations;
    double meanSubIterations;
    double lastResidual;
    double maxFinalResidual;
    uint64_t recoveryEvents;
    uint64_t convergenceFailures;
    uint64_t nonFiniteEvents;

    // M7A extended telemetry
    uint64_t totalNonlinearEvals;
    uint32_t maxNonlinearEvalsPerCall;
    uint64_t totalJacobianEvals;
    uint64_t regularizations;
    uint64_t backtrackEvents;
    uint64_t dcFallbackRecoveries;
    uint64_t homotopyRecoveries;
    uint64_t budgetExhaustionEvents;
    uint64_t domainGuardEvents;
    uint64_t stagnationEvents;
    uint32_t maxConsecutiveFailures;
} RangemasterDiagnosticsC;

typedef struct RangemasterDcOpC {
    double vb;
    double ve;
    double vc;
    double veb;
    double vcb;
    double vec;
    double ib;
    double ic;
    double ie;
    double powerWatts;
    int32_t converged;
} RangemasterDcOpC;

RangemasterHandle* rangemaster_create(void);
void rangemaster_destroy(RangemasterHandle* handle);

int32_t rangemaster_prepare(RangemasterHandle* handle, double sampleRateHz, uint32_t maxBlockSize);
int32_t rangemaster_reset(RangemasterHandle* handle);
void rangemaster_reset_diagnostics(RangemasterHandle* handle);

// Processing
void rangemaster_process_f64(RangemasterHandle* handle, const double* input, double* output, uint32_t numSamples);
void rangemaster_process_f32(RangemasterHandle* handle, const float* input, float* output, uint32_t numSamples);

// Parameter setters (transactional: return 1 on success, 0 on invalid input/failure with full rollback)
int32_t rangemaster_set_engine(RangemasterHandle* handle, int32_t engineId);
int32_t rangemaster_set_transistor(RangemasterHandle* handle, int32_t transistorId);
int32_t rangemaster_set_transistor_by_name(RangemasterHandle* handle, const char* id);
int32_t rangemaster_set_oversampling(RangemasterHandle* handle, int32_t factor);
int32_t rangemaster_set_boost(RangemasterHandle* handle, double boost01);
int32_t rangemaster_set_pot_taper(RangemasterHandle* handle, int32_t taperId);
int32_t rangemaster_set_boost_linear_approx(RangemasterHandle* handle, int32_t enabled);
int32_t rangemaster_set_input_volts(RangemasterHandle* handle, double voltsAtFullScale);
int32_t rangemaster_set_output_ref_volts(RangemasterHandle* handle, double refVolts);
int32_t rangemaster_set_output_trim_db(RangemasterHandle* handle, double trimDb);
int32_t rangemaster_set_range_nf(RangemasterHandle* handle, double c1Nanofarads);
int32_t rangemaster_set_source_ohms(RangemasterHandle* handle, double rinOhms);
int32_t rangemaster_set_load_ohms(RangemasterHandle* handle, double r4Ohms);
int32_t rangemaster_set_supply_volts(RangemasterHandle* handle, double vccVolts);
int32_t rangemaster_set_bias_trim(RangemasterHandle* handle, double r2Multiplier);
// Caller serializes policy changes with processing. 0 = reference, 1 = exact.
int32_t rangemaster_set_optimization_policy(RangemasterHandle*, uint32_t policy);
int32_t rangemaster_set_solver_profile(RangemasterHandle* handle, int32_t profileId);
int32_t rangemaster_set_gp_ablation(RangemasterHandle* handle, uint32_t mask);

// 18 doubles: Veb,Vcb,Vec,Ic,Ib,Vc,Vb,Ve, five cap voltages, five cap currents.
// Last internal sub-sample of most recently processed block; returns exported count (max 5).
// Additional passive-source reactive states are not part of this legacy payload.
int32_t rangemaster_get_dynamic_state(const RangemasterHandle*, double*, uint32_t count);

// Queries
double rangemaster_get_sample_rate(const RangemasterHandle* handle);
double rangemaster_get_internal_sample_rate(const RangemasterHandle* handle);
double rangemaster_get_latency_samples(const RangemasterHandle* handle);
uint64_t rangemaster_get_matrix_rebuild_count(const RangemasterHandle* handle);
void rangemaster_get_conditioning(const RangemasterHandle* handle,
                                  double* outCondDyn,
                                  double* outCondDc,
                                  double* outResDyn,
                                  double* outResDc);
void rangemaster_get_diagnostics(const RangemasterHandle* handle, RangemasterDiagnosticsC* outDiag);
void rangemaster_get_dc_operating_point(const RangemasterHandle* handle, RangemasterDcOpC* outDc);

#ifdef __cplusplus
}
#endif
