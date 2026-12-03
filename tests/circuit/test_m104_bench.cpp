#include "abi/rangemaster_c_api.h"
#include "dsp/components/TransistorBench.h"
#include "dsp/circuit/RangemasterCircuit.h"
#include "dsp/core/RangemasterEngine.h"

#include <array>
#include <cmath>
#include <cstdlib>
#include <iostream>

using namespace rangemaster;

void require(bool condition, const char* message) {
    if (!condition) {
        std::cerr << message << '\n';
        std::exit(1);
    }
}

int main() {
    CircuitParameters c{};
    c.engine = EngineType::GummelPoonAC;
    c.storage = {StorageModel::Both, StorageHypothesis::Additive, 30e-9, 300e-9};
    const TransistorBench bench(c, {});
    for (bool terminal : {false, true}) {
        for (const double vec : {.2, 2., 5., 8.}) {
            const auto p = bench.evaluate(BenchFixture::ConstantBaseCurrent, vec, 8e-6, terminal);
            const auto v = terminal ? p.external : p.internal;
            require(p.valid && std::abs(p.conduction.ib - 8e-6) < 1e-12 &&
                    std::abs(v[0] - v[1] - vec) < 1e-9, "fixed-Ib constraints");
        }
        const auto cb = bench.evaluate(BenchFixture::CollectorBaseOpenEmitter, 5., 0., terminal);
        const auto ce = bench.evaluate(BenchFixture::CollectorEmitterOpenBase, 5., 0., terminal);
        require(cb.valid && std::abs(cb.conduction.ie) < 1e-12, "ICBO requires Ie=0");
        require(ce.valid && std::abs(ce.conduction.ib) < 1e-12, "ICEO requires Ib=0");
        require(std::abs((terminal ? cb.external : cb.internal)[1] + 5) < 1e-9, "ICBO bias constraint");
        const auto v = terminal ? ce.external : ce.internal;
        require(std::abs(v[0] - v[1] - 5) < 1e-9, "ICEO bias constraint");
        require(bench.smallSignal(ce, 2e4, 1e4, terminal).valid, "bounded AC linearization");
    }
    const auto at = [&](double eb, double cb) { return bench.evaluate(BenchFixture::JunctionVoltages, eb, cb, false); };
    const auto zero = at(0, -4), left = at(-1e-7, -4), right = at(1e-7, -4);
    require(zero.valid && left.valid && right.valid && zero.diffusion.charge[0] == 0, "continuous zero-bias storage");
    const double leftSlope = -left.diffusion.charge[0] / 1e-7;
    const double rightSlope = right.diffusion.charge[0] / 1e-7;
    require(std::abs(leftSlope - left.diffusion.gradient[0][0]) < 1e-5 * leftSlope &&
            std::abs(rightSlope - right.diffusion.gradient[0][0]) < 1e-5 * rightSlope &&
            std::abs(rightSlope - leftSlope) > .1 * leftSlope, "distinct one-sided derivatives");
    require(zero.diffusion.gradient[0][1] == 0 && right.diffusion.gradient[0][1] < 0, "cross derivative at boundary");

    ParameterState native{};
    native.circuit = c;
    const auto p = native.circuit.nominalTransistor();
    auto clone = native;
    clone.circuit.customTransistor = CustomTransistorParameters{p.referenceTempK, p.ebersMoll, p.gummelPoon, p.capacitances};
    RangemasterEngine original, custom;
    require(original.prepare(48000, 128, native) && custom.prepare(48000, 128, clone), "prepare original and clone");
    auto compare = [&] {
        for (int sample = 0; sample < 4096; ++sample) {
            const double x = .44 * std::sin(.143 * sample);
            require(original.processSample(x) == custom.processSample(x), "bit-identical clone audio");
        }
    };
    compare();
    auto bad = clone;
    bad.circuit.customTransistor->gp.Vaf = 0;
    require(!custom.setParameters(bad), "invalid profile rejected");
    compare();
    native.oversampling = clone.oversampling = OversamplingFactor::X4;
    require(original.setParameters(native) && custom.setParameters(clone), "clone survives oversampling");
    compare();
    require(original.prepare(96000, 128, native) && custom.prepare(96000, 128, clone), "clone survives reprepare");
    compare();
    clone.circuit.customTransistor->gp.betaF /= 2;
    require(custom.setParameters(clone), "edited profile applied");
    require(original.circuit().dcOperatingPoint().vc != custom.circuit().dcOperatingPoint().vc, "edited profile changes physical bias");

    RangemasterTransistorParametersC wire{};
    require(rangemaster_get_catalog_parameters(4, &wire) == 1 && wire.capacitanceMask == 2,
            "unknown AC128 EB capacitance preserved");
    for (const auto id : {static_cast<TransistorId>(1), static_cast<TransistorId>(4)}) {
        const auto parent = getTransistorProfile(id);
        for (const int variant : {-1, 0, 1, 2, 3}) {
            // Catalog, identical clone, edited positive Ceb, known zero, and missing Ceb.
            auto candidate = native;
            auto& cp = candidate.circuit;
            cp.transistor = id;
            if (variant >= 0) {
                cp.customTransistor = CustomTransistorParameters{parent.referenceTempK, parent.ebersMoll,
                                                                  parent.gummelPoon, parent.capacitances};
                auto& caps = cp.customTransistor->capacitances;
                if (variant > 0) {
                    caps.hasCeb = variant != 3;
                    caps.Ceb = variant == 1 ? 210e-12 : 0;
                }
            }
            const auto caps = cp.nominalTransistor().capacitances;
            for (unsigned j = 0; j < 4; ++j) for (unsigned storage = 0; storage < 4; ++storage) {
                cp.junctions = {static_cast<JunctionModel>(j), JunctionAnchor::Explicit,
                                {210e-12}, {caps.Ccb}};
                cp.storage.model = static_cast<StorageModel>(storage);
                const bool accepted = !(j & 1) || caps.hasCeb;
                RangemasterEngine engine;
                require(engine.prepare(48000, 128, candidate) == accepted, "DSP nominal capacitance validation");
                const TransistorBench fixture(cp, {});
                const auto point = fixture.evaluate(BenchFixture::JunctionVoltages, .1, -4, false);
                require(point.valid == accepted, "bench nominal capacitance validation");
                if (!accepted) continue;
                const auto probe = engine.circuit().junctionProbe();
                const auto samePoint = fixture.evaluate(BenchFixture::JunctionVoltages, probe.voltage[0], probe.voltage[1], false);
                require(samePoint.valid && std::abs(probe.differential[0][0] -
                        (samePoint.depletionCapacitance[0] + samePoint.diffusion.gradient[0][0])) < 1e-21,
                        "DSP and bench agree on depletion and diffusion");
            }
        }
    }

    TransistorPulseSample state{{0, -5}};
    const TransistorPulse fixture{};
    require(bench.pulseStep(fixture, 0, 0, state), "pulse DC");
    for (int i = 0; i < 4000; ++i) {
        double drive = -.34 * std::min(std::clamp((i - 400.) / 60, 0., 1.), std::clamp((1520. - i) / 60, 0., 1.));
        require(bench.pulseStep(fixture, drive, 2e8, state), "pulse solver crosses storage boundary");
    }
}
