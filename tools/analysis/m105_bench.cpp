#include "dsp/core/RangemasterEngine.h"

#include <algorithm>
#include <array>
#include <bit>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <string_view>
#include <vector>

using namespace rangemaster;

namespace {
using Clock = std::chrono::steady_clock;
constexpr std::size_t blockSize = 128;

double microseconds(Clock::duration elapsed) {
    return std::chrono::duration<double, std::micro>(elapsed).count();
}

struct Case { unsigned thermal, junction, storage; };
constexpr Case models[]{{0,0,0}, {2,0,0}, {0,1,0}, {0,2,0}, {0,3,0},
                        {0,0,1}, {0,0,2}, {0,0,3}, {0,3,3}, {2,3,3}};

bool run(Case model, double rate, int factor, int source, int blocks, int profileId, std::string_view mode, bool exact) {
    ParameterState p{};
    auto& c = p.circuit;
    c.engine = EngineType::GummelPoonAC;
    c.transistor = static_cast<TransistorId>(profileId);
    c.pickup.enabled = source != 0;
    c.pickup.volume = .6;
    c.pickup.tone = .5;
    if (source == 2) {
        c.pickup.windingOhms = 8500;
        c.pickup.inductanceH = 4.5;
    }
    c.C1 = 22e-9;
    c.bypassOhms = 220;
    p.inputVolts = .35;
    p.oversampling = static_cast<OversamplingFactor>(factor);
    const auto nominal = c.nominalTransistor();
    c.junctions = {static_cast<JunctionModel>(model.junction), JunctionAnchor::Explicit,
                   {nominal.capacitances.Ceb}, {nominal.capacitances.Ccb}};
    c.storage = {static_cast<StorageModel>(model.storage), StorageHypothesis::Additive, 30e-9, 300e-9};
    const ThermalConfiguration thermal{static_cast<ThermalModel>(model.thermal), model.thermal ? 313.15 : nominal.referenceTempK};
    RangemasterEngine engine;
#ifdef M105_AUDITED_REFERENCE
    (void)exact;
#else
    engine.setExactOptimization(exact);
#endif
    engine.setSolverProfile(SolverProfile::RealTime);
    const auto preparation = Clock::now();
    if (!engine.prepare(rate, blockSize, p, thermal)) return false;
    const double preparationUs = microseconds(Clock::now() - preparation);
    std::array<double, blockSize> input{}, output{};
    std::vector<double> durations;
    durations.reserve(blocks);
    double applyUs = 0, probeSum = 0;
    unsigned requests = 0;
    std::uint64_t hash = 14695981039346656037ull;
    for (int block = -48; block < blocks; ++block) {
        for (std::size_t i = 0; i < blockSize; ++i) {
            const double t = (block * static_cast<double>(blockSize) + i) / rate;
            const double envelope = block < 0 ? .5 : (block / 24) % 4 / 3.;
            input[i] = envelope * (.67 * std::sin(1382.300767579509 * t) + .25 * std::sin(3248.406803811846 * t));
        }
        if (block == 0) engine.resetDiagnostics();
        if (block >= 0 && block % 64 == 0 && (mode == "controls" || mode == "structural")) {
            if (mode == "controls") c.boost = (requests % 2) ? 1.0 : .5;
            else p.oversampling = requests % 2 ? static_cast<OversamplingFactor>(factor) : OversamplingFactor::X2;
            const auto start = Clock::now();
            if (!engine.setParameters(p)) return false;
            applyUs += microseconds(Clock::now() - start);
            ++requests;
        }
        const auto start = Clock::now();
        engine.processBlock(input.data(), output.data(), blockSize);
        if (mode == "diagnostics" || mode == "charge") probeSum += engine.diagnostics().meanIterations();
        if (mode == "charge") probeSum += engine.circuit().junctionProbe().charge[0];
        if (block < 0) continue;
        durations.push_back(microseconds(Clock::now() - start));
        for (double y : output) {
            if (!std::isfinite(y)) return false;
            hash = (hash ^ std::bit_cast<std::uint64_t>(y)) * 1099511628211ull;
        }
    }
    std::sort(durations.begin(), durations.end());
    const auto percentile = [&](double q) { return durations[static_cast<std::size_t>(std::ceil(q * durations.size())) - 1]; };
    const double mean = std::accumulate(durations.begin(), durations.end(), 0.) / durations.size();
    const double budget = 1e6 * blockSize / rate;
    const auto overruns = std::count_if(durations.begin(), durations.end(), [&](double us) { return us > budget; });
    const auto& d = engine.diagnostics();
    std::cout << mode << ',' << profileId << ',' << source << ',' << model.thermal << ',' << model.junction << ',' << model.storage
              << ',' << rate << ',' << factor << ',' << blocks << ',' << mean << ',' << percentile(.5) << ',' << percentile(.95)
              << ',' << percentile(.99) << ',' << percentile(.999) << ',' << durations.back() << ',' << overruns << ',' << budget / mean
              << ',' << preparationUs << ',' << requests << ',' << applyUs << ',' << sizeof(engine) << ',' << sizeof(RangemasterCircuit)
              << ',' << d.totalCalls << ',' << d.totalIterations << ',' << d.totalNonlinearEvals << ',' << d.totalJacobianEvals
              << ',' << d.backtrackEvents << ',' << d.regularizations << ',' << d.recoveryEvents << ',' << d.budgetExhaustionEvents
              << ',' << d.convergenceFailures << ',' << d.nonFiniteEvents << ',' << probeSum << ',' << std::hex << hash << std::dec << '\n';
    return true;
}

int measureOversampler(int blocks) {
    if (blocks < 1) return 2;
    std::array<double, blockSize> input{};
    for (std::size_t i = 0; i < input.size(); ++i) input[i] = .4 * std::sin(i * .081);
    std::cout << "fs,os,blocks,mean_us,p50_us,p95_us,p99_us,max_us,latency_samples,checksum\n";
    for (int factor : {1, 2, 4, 8, 16}) {
        Oversampler oversampler;
        oversampler.prepare(static_cast<OversamplingFactor>(factor));
        double checksum = 0;
        std::vector<double> times;
        times.reserve(blocks);
        for (int b = -48; b < blocks; ++b) {
            const auto start = Clock::now();
            for (double sample : input)
                checksum += oversampler.processSample(sample, [](double internal) { return internal; });
            if (b >= 0) times.push_back(microseconds(Clock::now() - start));
        }
        std::sort(times.begin(), times.end());
        const auto p = [&](double q) { return times[static_cast<std::size_t>(std::ceil(q * times.size())) - 1]; };
        const double mean = std::accumulate(times.begin(), times.end(), 0.) / times.size();
        std::cout << "48000," << factor << ',' << blocks << ',' << mean << ',' << p(.5) << ',' << p(.95) << ','
                  << p(.99) << ',' << times.back() << ',' << oversampler.latencySamplesBaseRate() << ',' << checksum << '\n';
    }
    return 0;
}
}

int main(int argc, char** argv) {
    if (argc > 1 && std::string_view(argv[1]) == "oversampler")
        return measureOversampler(argc > 2 ? std::atoi(argv[2]) : 4096);
    const int blocks = argc > 1 ? std::atoi(argv[1]) : 1024;
    const bool exact = argc <= 2 || std::string_view(argv[2]) != "reference";
    if (blocks < 1) return 2;
    std::cout << std::setprecision(10) << "mode,profile,source,T,J,S,fs,os,blocks,mean_us,p50_us,p95_us,p99_us,p999_us,max_us,"
                 "overruns,compute_headroom,prepare_us,requests,apply_total_us,engine_bytes,circuit_bytes,calls,iterations,"
                 "evals,jacobians,backtracks,regularizations,recoveries,budget_exhaustions,failures,nonfinite,probe_checksum,output_hash\n";
    for (const auto model : models)
        for (int source : {0, 1, 2})
            for (int factor : {4, 8})
                if (!run(model, 48000, factor, source, blocks, 1, "stationary", exact)) return 1;
    for (const auto rate : {44100., 96000.})
        for (int factor : {1, 2, 16})
            for (int profile : {1, 4})
                if (!run(models[9], rate, factor, 1, blocks, profile, "stationary", exact)) return 1;
    for (const auto mode : {"diagnostics", "charge", "controls", "structural"})
        for (int factor : {4, 8})
            if (!run(models[9], 48000, factor, 1, blocks, 1, mode, exact)) return 1;
}
