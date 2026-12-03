#pragma once

#include <array>
#include <cstddef>

namespace rangemaster {

struct DcOperatingPoint {
    double vb{0.0};
    double ve{0.0};
    double vc{0.0};
    double vbInt{0.0};
    double veInt{0.0};
    double vcInt{0.0};
    double veb{0.0};
    double vcb{0.0};
    double vec{0.0};
    double ib{0.0};
    double ic{0.0};
    double ie{0.0};
    double powerWatts{0.0};
    bool converged{false};
};

struct NodeProbe {
    double vin{0.0};
    double inputTerminalVolts{0.0}, inputCurrentAmps{0.0}, inductorCurrentAmps{0.0};
    double vout{0.0};
    double vb{0.0};
    double ve{0.0};
    double vc{0.0};
    double vbInt{0.0};
    double veInt{0.0};
    double vcInt{0.0};
    double veb{0.0};
    double vcb{0.0};
    double ib{0.0};
    double ic{0.0};
    double ie{0.0};
    double residual{0.0};
    unsigned int iterations{0};
    bool converged{false};
};

struct JunctionState {
    // Committed voltage encodes charge through the immutable depletion law.
    std::array<double, 2> voltage{};
    std::array<double, 2> correctionAmps{};
    double theta{.5};
    std::array<double, 2> diffusionCharge{};
};

struct JunctionProbe {
    std::array<double, 2> voltage{}, capacitance{}, charge{}, displacementAmps{};
    // Terminal current order is base, collector, emitter.
    std::array<double, 3> conductionAmps{}, totalAmps{};
    double theta{.5};
    std::array<double, 2> diffusionCharge{};
    std::array<std::array<double, 2>, 2> differential{};
    std::array<double, 2> depletionScale{1, 1};
    double jacobianCondition{};
};

struct CircuitState {
    static constexpr std::size_t kMaxCaps = 9;

    std::size_t numCaps{3};
    std::array<double, kMaxCaps> x{};        // Reactive incoming histories for the next solve (slot L uses volts)
    std::array<double, kMaxCaps> vcLast{};   // Capacitor voltage; final L slot stores amperes
    std::array<double, kMaxCaps> icLast{};   // Capacitor current; final L slot stores inductor volts
    std::array<double, 2> vnPrev{0.12, -5.5};
    std::array<double, 2> fPrev{0.0, 0.0};
    double lastOutputVolts{0.0};
    double lastInputVolts{0.0};
    DcOperatingPoint dcOp{};
    JunctionState junctions{};
};

} // namespace rangemaster
