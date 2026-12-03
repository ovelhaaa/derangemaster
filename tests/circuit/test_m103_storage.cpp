#include "dsp/circuit/RangemasterCircuit.h"
#include "dsp/components/GummelPoon.h"

#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>

using namespace rangemaster;

namespace {
void require(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

CircuitParameters circuitParameters(TransistorId id) {
    CircuitParameters p{};
    p.engine = EngineType::GummelPoonAC;
    p.transistor = id;
    const auto& caps = getTransistorProfile(id).capacitances;
    p.junctions = {JunctionModel::NonlinearPair, JunctionAnchor::ZeroBias, {caps.Ceb}, {caps.Ccb}};
    p.storage = {StorageModel::Both, StorageHypothesis::Additive, 30e-9, 300e-9};
    return p;
}

void analyticalGradient() {
    for (auto id : {TransistorId::OC44_02, TransistorId::AC128_01}) {
        const auto& gp = getTransistorProfile(id).gummelPoon;
        for (double eb : {-.12, .085, .19}) for (double cb : {-5.0, .05, .17}) {
            const DiffusionTimes times{30e-9, 300e-9};
            DiffusionCharge charge{};
            const auto result = evaluateGummelPoon(eb, cb, gp, times, charge);
            require(result.valid, "nominal diffusion evaluation");
            require(charge.gradient[1][0] == 0, "unnormalized reverse branch");
            if (eb > 0) require(charge.gradient[0][1] < 0, "forward cross derivative");
            for (unsigned j = 0; j < 2; ++j) {
                constexpr double h = 1e-6;
                DiffusionCharge plus{}, minus{};
                require(evaluateGummelPoon(eb + (j == 0 ? h : 0), cb + (j == 1 ? h : 0), gp, times, plus).valid,
                        "positive perturbation");
                require(evaluateGummelPoon(eb - (j == 0 ? h : 0), cb - (j == 1 ? h : 0), gp, times, minus).valid,
                        "negative perturbation");
                for (unsigned k = 0; k < 2; ++k) {
                    const double numerical = (plus.charge[k] - minus.charge[k]) / (2*h);
                    require(std::abs(charge.gradient[k][j] - numerical) < 2e-9 * std::abs(numerical) + 2e-18,
                            "diffusion gradient finite-difference mismatch");
                }
            }
        }
    }
}

void integration(TransistorId id, double theta) {
    constexpr double rate = 384000;
    auto p = circuitParameters(id);
    RangemasterCircuit circuit;
    require(circuit.prepare(rate, p), "storage preparation");
    auto prev = circuit.junctionProbe();
    require(prev.displacementAmps[0] == 0 && prev.displacementAmps[1] == 0, "DC displacement");
    require(prev.diffusionCharge[0] > 0, "DC forward charge");
    require(circuit.setEventIntegration(23, theta), "theta setup");
    p.boost = .99;
    require(circuit.updateParameters(p), "trigger local theta");
    unsigned eventCount = 0;
    double chargeDefect = 0, terminalDefect = 0;
    for (unsigned n = 0; n < 2048; ++n) {
        const double input = n < 1000 ? .5 * std::sin(n * .029) : 0;
        NodeProbe node;
        circuit.processSampleWithProbe(input, node);
        require(node.converged, "coupled sample convergence");
        const auto next = circuit.junctionProbe();
        for (unsigned k = 0; k < 2; ++k) {
            const double dq = (next.theta * next.displacementAmps[k] +
                              (1-next.theta) * prev.displacementAmps[k]) / rate;
            if (n > 0) chargeDefect = std::max(chargeDefect, std::abs(next.charge[k] - prev.charge[k] - dq));
        }
        terminalDefect = std::max(terminalDefect, std::abs(next.totalAmps[0] + next.totalAmps[1] - next.totalAmps[2]));
        if (next.theta == theta) ++eventCount;
        prev = next;
    }
    require(eventCount == 23, "local theta activated");
    require(chargeDefect < 3e-19, "discrete charge conservation");
    require(terminalDefect < 2e-18, "terminal KCL");
    if (id == TransistorId::AC128_01) require(circuit.matrices().junctionIndex[0] < 0, "AC128 EB stamp must stay absent");
    std::cout << "theta=" << theta << ", charge defect=" << chargeDefect << " C, KCL=" << terminalDefect << " A\n";
}

void rollback() {
    auto p = circuitParameters(TransistorId::OC44_02);
    RangemasterCircuit circuit;
    require(circuit.prepare(384000, p), "rollback preparation");
    require(circuit.setEventIntegration(16, .55), "rollback theta");
    p.boost = .9;
    require(circuit.updateParameters(p), "arm rollback event");
    const auto before = circuit.state();
    NodeProbe node;
    circuit.processSampleWithProbe(std::numeric_limits<double>::max(), node);
    const auto& after = circuit.state();
    require(!node.converged && circuit.diagnostics().convergenceFailures != 0, "failed numerical attempt");
    require(before.x == after.x && before.vcLast == after.vcLast && before.icLast == after.icLast &&
            before.junctions.voltage == after.junctions.voltage &&
            before.junctions.diffusionCharge == after.junctions.diffusionCharge &&
            before.junctions.correctionAmps == after.junctions.correctionAmps &&
            circuit.eventSamplesRemaining() == 16 && circuit.integrationEvents() == 0,
            "failure advanced a history");
    circuit.processSampleWithProbe(.05, node);
    require(node.converged && circuit.eventSamplesRemaining() == 15, "retry after failure");
}

void homotopyWithHistory() {
    struct Fixture {
        const GummelPoonParams& gp;
        DiffusionTimes times{30e-9, 300e-9};
        double rate{768000};
        std::array<double, 2> qPrevious{};
        std::array<double, 2> iPrevious{2e-7, -1e-8};
        static BjtEvaluation evaluate(double eb, double cb, const void* context) noexcept {
            const auto& x = *static_cast<const Fixture*>(context);
            DiffusionCharge q;
            auto result = evaluateGummelPoon(eb, cb, x.gp, x.times, q);
            if (!result.valid) return result;
            for (unsigned r = 0; r < 2; ++r) {
                result.junctionCorrectionAmps[r] = x.rate * (q.charge[r] - x.qPrevious[r]) - x.iPrevious[r];
                result.f[r] -= result.junctionCorrectionAmps[r];
                for (unsigned c = 0; c < 2; ++c) result.df[r][c] -= x.rate * q.gradient[r][c];
            }
            return result;
        }
    };
    Fixture fixture{getTransistorProfile(TransistorId::OC44_02).gummelPoon};
    const std::array<double, 2> anchor{.11, -.1};
    DiffusionCharge charge;
    const auto conduction = evaluateGummelPoon(anchor[0], anchor[1], fixture.gp, fixture.times, charge);
    fixture.qPrevious = charge.charge;
    const auto frozenCharge = fixture.qPrevious;
    const auto frozenCurrent = fixture.iPrevious;
    const double fn[2][2]{{1400, 1200}, {1200, 1800}};
    const std::array<double, 2> pEq{
        anchor[0] - fn[0][0]*conduction.f[0] - fn[0][1]*conduction.f[1],
        anchor[1] - fn[1][0]*conduction.f[0] - fn[1][1]*conduction.f[1]
    };
    auto config = NewtonSolverConfig::forProfile(SolverProfile::Reference);
    config.maxIterations = 5;
    config.maxContinuationSteps = 48;
    config.maxTotalNewtonIters = 512;
    config.maxTotalJacobianEvals = 512;
    NewtonSolver solver(config);
    const std::array<double, 2> target{pEq[0] + .1, pEq[1] + .24};
    SolverDiagnostics d{};
    const auto result = solver.solve(target, fn, anchor, anchor, pEq, pEq, anchor, false,
                                     &Fixture::evaluate, &fixture, &d, &fixture.iPrevious);
    require(result.converged && result.usedHomotopy && d.homotopyRecoveries == 1,
            "frozen diffusion history must exercise successful homotopy");
    require(fixture.qPrevious == frozenCharge && fixture.iPrevious == frozenCurrent, "history changed during homotopy");
    std::cout << "homotopy residual=" << result.finalResidual << " V, evaluations=" << d.totalNonlinearEvals
              << ", backtracks=" << d.backtrackEvents << '\n';
}
}

int main() {
    analyticalGradient();
    integration(TransistorId::OC44_02, .55);
    integration(TransistorId::AC128_01, 1.0);
    rollback();
    homotopyWithHistory();
}
