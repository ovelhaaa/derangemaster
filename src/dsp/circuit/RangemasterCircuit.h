#pragma once

#include "dsp/components/GummelPoon.h"

#include "dsp/circuit/CircuitMatrices.h"
#include "dsp/circuit/CircuitParameters.h"
#include "dsp/circuit/CircuitState.h"
#include "dsp/circuit/RebiasSearch.h"
#include "dsp/components/TransistorProfiles.h"
#include "dsp/components/ThermalModels.h"
#include "dsp/solver/NewtonSolver.h"
#include "dsp/solver/SolverDiagnostics.h"

#include <cstddef>
#include <cstdint>

namespace rangemaster {

// Centralized calculation of SPICE pnjlim critical junction voltages and solver config
// from the active engine, transistor profile, and solver profile.
NewtonSolverConfig buildSolverConfigForCircuit(const CircuitParameters& params,
                                               const TransistorProfile& profile,
                                               SolverProfile solverProfile = SolverProfile::Reference) noexcept;

class RangemasterCircuit {
public:
    RangemasterCircuit() noexcept = default;

    bool prepare(double sampleRateHz, const CircuitParameters& params) noexcept;
    bool prepare(double sampleRateHz, const CircuitParameters& params, const ThermalConfiguration& thermal, const double* targetVc = nullptr) noexcept;
    // Research configuration, separate from the preset/production ABI.
    // 0 samples disables; theta=1 BE, theta=.55 damped theta method.
    bool setEventIntegration(unsigned internalSamples, double theta = 1.0) noexcept;
    [[nodiscard]] unsigned eventSamplesRemaining() const noexcept { return eventRemaining_; }
    [[nodiscard]] std::uint64_t dampingSamples() const noexcept { return dampingSamples_; }
    [[nodiscard]] std::uint64_t integrationEvents() const noexcept { return integrationEvents_; }
    [[nodiscard]] std::uint64_t alternativeMatrixBuilds() const noexcept { return alternativeMatrixBuilds_; }
    bool resetToDcOperatingPoint() noexcept;
    bool updateParameters(const CircuitParameters& newParams) noexcept;
    bool updateParameters(const CircuitParameters& newParams, const ThermalConfiguration& thermal, const double* targetVc = nullptr) noexcept;
    RebiasResult findThermalR2(const ThermalConfiguration& config, double targetVc,
                              double minR2, double maxR2) const noexcept;
    // Experimental, control-thread only. Reuses the linear matrices and
    // commits only if DC and the instantaneous state reanchor both converge.
    bool setThermalConfiguration(const ThermalConfiguration& config) noexcept;
    // Explicit physical R2 replacement. Search bounds are effective ohms;
    // unresolved or ambiguous results preserve the active circuit.
    RebiasResult setThermalRebiased(const ThermalConfiguration& config, double targetVc,
                                    double minR2, double maxR2) noexcept;
    [[nodiscard]] const ThermalConfiguration& thermalConfiguration() const noexcept { return thermal_; }
    void setExactOptimization(bool enabled) noexcept { exactOptimization_ = enabled; }
    [[nodiscard]] bool exactOptimization() const noexcept { return exactOptimization_; }
    [[nodiscard]] const GummelPoonParams& effectiveGummelPoon() const noexcept { return effectiveGpParams_; }

    void setSolverProfile(SolverProfile profile) noexcept;
    [[nodiscard]] SolverProfile solverProfile() const noexcept { return solver_.config().profile; }
    [[nodiscard]] const NewtonSolverConfig& solverConfig() const noexcept { return solver_.config(); }

    double processSampleVolts(double vinVolts) noexcept;
    double processSampleWithProbe(double vinVolts, NodeProbe& probe) noexcept;
    void processBlockVolts(const double* inVolts, double* outVolts, std::size_t numSamples) noexcept;

    void recordNonFiniteInput() noexcept { ++diag_.nonFiniteEvents; }

    [[nodiscard]] const CircuitParameters& parameters() const noexcept { return params_; }
    [[nodiscard]] const TransistorProfile& transistorProfile() const noexcept { return profile_; }
    [[nodiscard]] const CircuitState& state() const noexcept { return state_; }
    [[nodiscard]] JunctionProbe junctionProbe() const noexcept;
    [[nodiscard]] const DcOperatingPoint& dcOperatingPoint() const noexcept { return state_.dcOp; }
    [[nodiscard]] const NodalDkMatrices& matrices() const noexcept { return mat_; }
    [[nodiscard]] const SolverDiagnostics& diagnostics() const noexcept { return diag_; }
    void resetDiagnostics() noexcept { diag_.reset(); }
    [[nodiscard]] double sampleRate() const noexcept { return sampleRateHz_; }
    [[nodiscard]] bool isPrepared() const noexcept { return prepared_; }
    [[nodiscard]] std::uint64_t matrixRebuildCount() const noexcept { return matrixRebuildCount_; }

private:
    double processSampleImpl(double vinVolts, NodeProbe* probe) noexcept;
    static BjtEvalFn selectEvalFn(const CircuitParameters& params,
                                  const TransistorProfile& profile,
                                  const GummelPoonParams& effectiveGp,
                                  const void*& ctx) noexcept;

    double sampleRateHz_{48000.0};
    CircuitParameters params_{};
    TransistorProfile profile_{defaultTransistorProfile()};
    bool exactOptimization_{true};
    GummelPoonParams effectiveGpParams_{defaultTransistorProfile().gummelPoon};
    GummelPoonCoefficients gpCoefficients_{effectiveGpParams_};
    ThermalConfiguration thermal_{};
    NodalDkMatrices mat_{};
    NodalDkMatrices eventMat_{};
    unsigned eventLength_{0}, eventRemaining_{0};
    double eventTheta_{1.0};
    bool eventActive_{false};
    std::uint64_t dampingSamples_{0}, integrationEvents_{0}, alternativeMatrixBuilds_{0};
    void changeHistory(bool event) noexcept;
    CircuitState state_{};
    void configureJunctions() noexcept;
    std::array<DepletionJunction, 2> junctionLaws_{DepletionJunction{}, DepletionJunction{}};
    std::array<bool, 2> replaceJunction_{};
    DiffusionTimes diffusionTimes_{};
    std::array<double, 2> depletionScale_{1, 1};
    NewtonSolver solver_{};
    SolverDiagnostics diag_{};
    std::array<double, 2> pEqBase_{0.0, 0.0};
    std::array<double, 2> pPrevValid_{0.0, 0.0};
    std::array<double, 2> vnPrevValid_{0.0, 0.0};
    bool hasPrevValidP_{false};
    std::uint64_t matrixRebuildCount_{0};
    bool prepared_{false};
};

} // namespace rangemaster
