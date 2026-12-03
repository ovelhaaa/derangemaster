#include "dsp/core/RangemasterEngine.h"

#include <array>
#include <chrono>
#include <cmath>
#include <iostream>
#include <fstream>
#include <string_view>

using namespace rangemaster;
using Clock = std::chrono::steady_clock;

int main(int argc, char** argv) {
#ifndef M102_BASELINE
    if (argc >= 6 && std::string_view(argv[1]) == "audio") {
        ParameterState p;
        p.circuit.engine = EngineType::GummelPoonAC;
        p.circuit.junctions = {static_cast<JunctionModel>(std::stoi(argv[2])), JunctionAnchor::ZeroBias,
            {410e-12}, {10.5e-12}};
        const double fs = std::stod(argv[3]);
        p.oversampling = static_cast<OversamplingFactor>(std::stoi(argv[4]));
        p.inputVolts = .75;
        RangemasterEngine engine;
        engine.setSolverProfile(SolverProfile::RealTime);
        if (!engine.prepare(fs, 128, p)) return 2;
        std::ofstream output(argv[5], std::ios::binary);
        const bool single = argc == 7 && std::string_view(argv[6]) == "single";
        for (int i=0; i<fs*.2; ++i) {
            const double t = i/fs;
            const double wave = single ? .9*std::sin(t*2*3.141592653589793*5300) :
                .52*std::sin(t*2*3.141592653589793*3500) + .47*std::sin(t*2*3.141592653589793*5100);
            const double y = engine.processSample(wave);
            output.write(reinterpret_cast<const char*>(&y), sizeof(y));
        }
        std::cout << engine.latencySamples() << ',' << engine.circuit().diagnostics().convergenceFailures << '\n';
        return output ? 0 : 3;
    }
#endif
    const bool stress = argc > 1 && std::string_view(argv[1]) == "stress";
#ifdef M102_BASELINE
    constexpr int models = 1;
#else
    constexpr int models = 4;
#endif
    constexpr std::size_t n = 128;
    std::array<double,n> in{}, out{};
    std::cout << "model,fs,os,source,temperature,profile,grade,amp,prepare_us,ns_per_sample,us_per_block,"
                 "engine_bytes,circuit_bytes,calls,evaluations,jacobians,iterations,backtracks,regularizations,recoveries,failures,nonfinite,peak\n";
    for (int model = 0; model < models; ++model)
    for (const auto fs : {48000., 96000.})
    for (int os : {4, 8, 16})
    for (bool passive : {false, true})
    for (int variant = 0; variant < (stress ? 8 : 1); ++variant) {
        ParameterState p;
        p.circuit.engine = EngineType::GummelPoonAC;
        p.circuit.transistor = static_cast<TransistorId>(stress ? variant : 1);
        p.oversampling = static_cast<OversamplingFactor>(os);
        p.circuit.pickup.enabled = passive;
        p.circuit.pickup.volume = .6;
        p.circuit.pickup.tone = .5;
        p.circuit.bypassOhms = passive ? 220 : 0;
        p.circuit.C1 = passive ? 22e-9 : 4.7e-9;
        const auto& profile = getTransistorProfile(p.circuit.transistor);
        const double grade = stress ? (variant%3 == 0 ? 1. : variant%3 == 1 ? 1e-8 : .5) : 1./3;
        const double amplitude = stress ? .75 : .35;
        p.inputVolts = amplitude;
#ifndef M102_BASELINE
        const double potential = stress ? .15 : .25;
        const double fc = stress ? (variant%2 ? .75 : .25) : .5;
        p.circuit.junctions = {static_cast<JunctionModel>(model), JunctionAnchor::ZeroBias,
            {profile.capacitances.Ceb, potential, grade, fc}, {profile.capacitances.Ccb, potential, grade, fc}};
#endif
        const ThermalConfiguration t{stress ? ThermalModel::TransportLeakage : ThermalModel::Reference,
                                     stress ? (variant%2 ? 313.15 : 283.15) : profile.referenceTempK};
        RangemasterEngine engine;
        engine.setSolverProfile(SolverProfile::RealTime);
        const auto prep = Clock::now();
        const bool valid = engine.prepare(fs, n, p, t);
        const double prepUs = std::chrono::duration<double, std::micro>(Clock::now()-prep).count();
        if (!valid) return 2;
        constexpr int blocks = 64;
        double peak = 0, processUs = 0;
        for (int b=0; b<blocks; ++b) {
            for (std::size_t i=0; i<n; ++i) {
                const double k = static_cast<double>(b*n+i) * 48000/fs;
                in[i] = .7*std::sin(k*.054) + .25*std::sin(k*.177);
            }
            const auto start = Clock::now();
            engine.processBlock(in.data(), out.data(), n);
            processUs += std::chrono::duration<double, std::micro>(Clock::now()-start).count();
            for (double sample : out) peak = std::max(peak, std::abs(sample));
        }
        const auto& d = engine.circuit().diagnostics();
        std::cout << model << ',' << fs << ',' << os << ',' << passive << ',' << t.temperatureK << ','
                  << profile.id << ',' << grade << ',' << amplitude << ',' << prepUs << ','
                  << 1000*processUs/(n*blocks) << ',' << processUs/blocks << ','
                  << sizeof(engine) << ',' << sizeof(RangemasterCircuit) << ','
                  << d.totalCalls << ',' << d.totalNonlinearEvals << ',' << d.totalJacobianEvals << ','
                  << d.totalIterations << ',' << d.backtrackEvents << ',' << d.regularizations << ','
                  << d.recoveryEvents << ',' << d.convergenceFailures << ',' << d.nonFiniteEvents << ',' << peak << '\n';
    }
}
