#pragma once

#include "dsp/circuit/CircuitParameters.h"
#include "dsp/components/GummelPoon.h"
#include "dsp/components/ThermalModels.h"

#include <complex>

namespace rangemaster {

using JunctionPair = std::array<double, 2>;
using JunctionMatrix = std::array<JunctionPair, 2>;

enum class BenchFixture : unsigned {
    JunctionVoltages, ConstantBaseCurrent, CollectorBaseOpenEmitter, CollectorEmitterOpenBase
};

enum class OperatingRegion : unsigned { Cutoff, ForwardActive, ReverseActive, Saturation };

struct TransistorPoint {
    JunctionPair internal{}, external{};
    BjtEvaluation conduction{};
    GummelPoonBranches branches{};
    DiffusionCharge diffusion{};
    JunctionPair depletionCharge{}, depletionCapacitance{};
    JunctionMatrix differentialCharge{};
    OperatingRegion region{};
    bool valid{};
};

struct TransistorAC {
    using Complex = std::complex<double>;
    Complex currentGain{}, voltageGain{}, inputAdmittance{}, outputAdmittance{}, transconductance{};
    bool valid{};
};

struct TransistorPulse {
    double amplitudeVolts{.34}, baseOhms{100}, collectorOhms{1000}, supplyVolts{5};
    double durationSeconds{5e-6}, riseSeconds{300e-9}, fallSeconds{300e-9};
    bool terminal{};
};

struct TransistorPulseSample {
    JunctionPair voltage{}, stored{};
    double collectorVolts{}, baseAmps{}, collectorAmps{};
};

// Uses the same constitutive laws as the circuit, with an optional depletion
// scale supplied by the circuit's operating-point anchoring hypothesis.
class TransistorBench {
public:
    TransistorBench(const CircuitParameters&, const ThermalConfiguration&,
                    JunctionPair depletionScale = {1, 1}) noexcept;
    [[nodiscard]] TransistorPoint evaluate(BenchFixture, double x, double y, bool terminal) const noexcept;
    [[nodiscard]] TransistorAC smallSignal(const TransistorPoint&, double hz, double loadOhms, bool terminal) const noexcept;
    // Positive-ground M10.3 pulse fixture with implicit charge integration.
    // Pass inverseStep=0 to establish the pre-pulse DC state.
    bool pulseStep(const TransistorPulse&, double driveVolts, double inverseStep,
                   TransistorPulseSample&) const noexcept;
    [[nodiscard]] const GummelPoonParams& effectiveGp() const noexcept { return gp_; }

private:
    [[nodiscard]] BjtEvaluation conduct(JunctionPair) const noexcept;
    [[nodiscard]] JunctionPair terminalVoltages(JunctionPair, const BjtEvaluation&) const noexcept;
    [[nodiscard]] JunctionMatrix terminalJacobian(const BjtEvaluation&) const noexcept;

    bool valid_{}, isGp_{};
    EbersMollParams em_{};
    GummelPoonParams gp_{};
    JunctionPair linearCaps_{}, scale_{};
    JunctionConfiguration junctions_{};
    DiffusionTimes times_{};
};

} // namespace rangemaster
