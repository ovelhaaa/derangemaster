#include "dsp/core/RangemasterEngine.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <string_view>

using namespace rangemaster;

int main(int argc, char** argv) {
    const auto mode = argc > 1 ? std::string_view(argv[1]) : "";
    const bool stress = mode == "stress";
    const bool search = mode == "recovery-fixture";
    if (search) {
        for (double rate : {192000., 384000., 768000.})
        for (int id : {1, 0, 4})
        for (double amplitude : {1., 4., 12., 25., 60.}) {
            CircuitParameters p{};
            p.engine = EngineType::GummelPoonAC;
            p.transistor = static_cast<TransistorId>(id);
            const auto& caps = getTransistorProfile(p.transistor).capacitances;
            p.junctions = {JunctionModel::NonlinearPair, JunctionAnchor::ZeroBias, {caps.Ceb}, {caps.Ccb}};
            p.storage = {StorageModel::Both, StorageHypothesis::Additive, 10e-6, 100e-6};
            RangemasterCircuit circuit;
            const ThermalConfiguration thermal{ThermalModel::TransportLeakage, 313.15};
            if (!circuit.prepare(rate, p, thermal)) return 2;
            std::uint32_t seed = 5203;
            for (unsigned n = 0; n < 2500; ++n) {
                seed = seed*1664525u + 1013904223u;
                const double input = amplitude * (std::ldexp(static_cast<double>(seed), -31) - 1);
                circuit.processSampleVolts(input);
                if (circuit.diagnostics().homotopyRecoveries) {
                    const auto& d = circuit.diagnostics();
                    std::cout << rate << ',' << id << ',' << amplitude << ',' << n << ','
                              << d.homotopyRecoveries << ',' << d.backtrackEvents << ',' << d.regularizations << ','
                              << d.convergenceFailures << '\n';
                    return 0;
                }
            }
        }
        return 1;
    }
    using Clock = std::chrono::steady_clock;
    constexpr std::size_t count = 128;
    constexpr int blocks = 40;
    std::array<double, count> input{}, output{};
    std::array<double, blocks> times{};
    std::cout << "junction,storage,fs,os,source,profile,temp_k,tf_s,tr_s,median_us_block,ns_per_sample,"
                 "max_us_block,engine_bytes,circuit_bytes,calls,evals,jacobians,iterations,backtracks,"
                 "regularizations,dc_fallback,homotopy,failures,nonfinite,peak_condition,peak_output\n";
    for (auto junction : {JunctionModel::Constant, JunctionModel::NonlinearPair})
    for (int storage = 0; storage <= 3; ++storage)
    for (double fs : {48000., 96000.})
    for (int os : {4, 8, 16})
    for (bool passive : {false, true})
    for (int variant = 0; variant < (stress ? 8 : 1); ++variant) {
        ParameterState p{};
        auto& c = p.circuit;
        c.engine = EngineType::GummelPoonAC;
        c.transistor = static_cast<TransistorId>(stress ? variant : 1);
        p.oversampling = static_cast<OversamplingFactor>(os);
        p.inputVolts = stress ? 1.5 : .35;
        c.pickup.enabled = passive;
        c.pickup.volume = .6;
        c.pickup.tone = .5;
        c.bypassOhms = passive ? 220 : 0;
        c.C1 = passive ? 22e-9 : 4.7e-9;
        const auto& device = getTransistorProfile(c.transistor);
        const auto& caps = device.capacitances;
        c.junctions = {junction, JunctionAnchor::ZeroBias, {caps.Ceb}, {caps.Ccb}};
        c.storage = {static_cast<StorageModel>(storage), StorageHypothesis::Additive,
                     stress ? 10e-6 : 10e-9, stress ? 100e-6 : 300e-9};
        const ThermalConfiguration thermal{stress ? ThermalModel::TransportLeakage : ThermalModel::Reference,
            stress ? (variant % 2 ? 313.15 : 283.15) : device.referenceTempK};
        RangemasterEngine engine;
        engine.setSolverProfile(SolverProfile::RealTime);
        if (!engine.prepare(fs, count, p, thermal)) return 2;
        double peakCondition = 0, peakOutput = 0;
        for (int b = 0; b < blocks; ++b) {
            for (std::size_t i = 0; i < count; ++i) {
                const double t = (b*count+i) * 48000.0 / fs;
                input[i] = .7*std::sin(.054*t) + .25*std::sin(.177*t);
            }
            const auto start = Clock::now();
            engine.processBlock(input.data(), output.data(), count);
            times[b] = std::chrono::duration<double, std::micro>(Clock::now()-start).count();
            peakCondition = std::max(peakCondition, engine.circuit().junctionProbe().jacobianCondition);
            for (double y : output) peakOutput = std::max(peakOutput, std::abs(y));
        }
        std::sort(times.begin(), times.end());
        const double median = (times[blocks/2-1]+times[blocks/2])*.5;
        const auto& d = engine.circuit().diagnostics();
        std::cout << static_cast<unsigned>(junction) << ',' << storage << ',' << fs << ',' << os << ',' << passive
                  << ',' << device.id << ',' << thermal.temperatureK << ',' << c.storage.tf << ',' << c.storage.tr
                  << ',' << median << ',' << median * 1000 / count << ',' << times.back() << ','
                  << sizeof(engine) << ',' << sizeof(RangemasterCircuit) << ',' << d.totalCalls << ','
                  << d.totalNonlinearEvals << ',' << d.totalJacobianEvals << ',' << d.totalIterations << ','
                  << d.backtrackEvents << ',' << d.regularizations << ',' << d.dcFallbackRecoveries << ','
                  << d.homotopyRecoveries << ',' << d.convergenceFailures << ',' << d.nonFiniteEvents << ','
                  << peakCondition << ',' << peakOutput << '\n';
    }
}
