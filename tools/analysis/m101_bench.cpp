#include "dsp/core/RangemasterEngine.h"
#if !defined(M101_M91) && !defined(M101_AUDITED)
#include "dsp/circuit/ReactiveStateTransfer.h"
#include "dsp/components/GummelPoon.h"
#endif

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <limits>
#include <string_view>
#include <vector>

using namespace rangemaster;
namespace {
using Clock = std::chrono::steady_clock;
double elapsed(Clock::time_point from) {
    return std::chrono::duration<double, std::micro>(Clock::now()-from).count();
}
double median(std::vector<double> samples) {
    std::sort(samples.begin(), samples.end());
    return samples[samples.size()/2];
}

void stationary(const char* variant) {
    constexpr int count = 8192;
    std::array<double, count> input{}, output{};
    for (int i = 0; i < count; ++i) input[i] = .4*(std::sin(i*.057)+.2*std::sin(i*.139));
    for (double fs : {48000., 96000.}) for (auto os : {OversamplingFactor::X4, OversamplingFactor::X8, OversamplingFactor::X16})
        for (bool passive : {false, true}) {
            ParameterState params{};
            params.circuit.engine = EngineType::GummelPoonAC;
            params.circuit.pickup.enabled = passive;
            params.circuit.pickup.volume = .6;
            params.circuit.pickup.tone = .5;
            params.circuit.bypassOhms = 220;
            params.oversampling = os;
#ifdef M101_M91
            const int maxModel = 0;
#else
            const int maxModel = 3;
#endif
            for (int model = 0; model <= maxModel; ++model) {
                std::vector<double> prep, times, iterations;
                for (int run = 0; run < 5; ++run) {
                    RangemasterEngine engine;
                    const auto started = Clock::now();
#ifdef M101_M91
                    const bool prepared = engine.prepare(fs, count, params);
#else
                    const ThermalConfiguration t{static_cast<ThermalModel>(model), 313.15};
#ifdef M101_AUDITED
                    const bool prepared = engine.prepare(fs, count, params) && engine.setThermalConfiguration(t);
#else
                    const bool prepared = engine.prepare(fs, count, params, t);
#endif
#endif
                    if (!prepared) std::exit(2);
                    prep.push_back(elapsed(started));
                    engine.processBlock(input.data(), output.data(), count);
                    engine.resetDiagnostics();
                    const auto before = Clock::now();
                    engine.processBlock(input.data(), output.data(), count);
                    times.push_back(elapsed(before)/count);
                    const auto& diagnostics = engine.diagnostics();
                    iterations.push_back(double(diagnostics.totalIterations)/diagnostics.totalCalls);
                }
                std::cout << variant << ',' << fs << ',' << static_cast<int>(os) << ',' << passive << ',' << model << ','
                          << median(prep) << ',' << median(times) << ',' << median(iterations) << ','
                          << sizeof(RangemasterEngine) << ',' << sizeof(RangemasterCircuit) << '\n';
            }
        }
}

#ifndef M101_M91
void transition(const char* variant) {
    for (bool passive : {false, true}) {
        CircuitParameters params{};
        params.engine = EngineType::GummelPoonAC;
        params.pickup.enabled = passive;
        params.pickup.volume = .6;
        params.pickup.tone = .5;
        RangemasterCircuit base;
        if (!base.prepare(192000, params)) std::exit(3);
        const auto target = base.dcOperatingPoint().vc;
        const ThermalConfiguration t{ThermalModel::TransportLeakage, 313.15};
        for (int i = 0; i < 100; ++i) base.processSampleVolts(.2*std::sin(i*.05));

        std::vector<double> transform, linear, nonlinear, search, commit, transfer, joint, temperature;
        RangemasterCircuit final;
        for (int repeat = 0; repeat < 31; ++repeat) {
            GummelPoonParams gp{};
            const auto coeffStart = Clock::now();
            if (!thermalGummelPoon(base.transistorProfile(), t.model, t.temperatureK, t.coefficients, gp)) std::exit(4);
            transform.push_back(elapsed(coeffStart));
            auto warmed = base;
            const auto warmStart = Clock::now();
            if (!warmed.setThermalConfiguration(t)) std::exit(5);
            temperature.push_back(elapsed(warmStart));
#ifndef M101_AUDITED
            const auto linearStart = Clock::now();
            const auto dc = buildDcBiasMatrices(params, base.transistorProfile());
            if (!dc.valid) std::exit(6);
            linear.push_back(elapsed(linearStart));
            const NewtonSolver solver(warmed.solverConfig());
            const auto eval = [](double veb, double vcb, const void* context) noexcept {
                return evaluateGummelPoon(veb, vcb, *static_cast<const GummelPoonParams*>(context));
            };
            const std::array guess{.12, -5.0};
            const auto nonlinearStart = Clock::now();
            const auto op = solver.solve(dc.p, dc.f, guess, guess, dc.p, eval, &gp, nullptr);
            nonlinear.push_back(elapsed(nonlinearStart));
            if (!op.converged) std::exit(9);
            const auto searchStart = Clock::now();
            const auto result = base.findThermalR2(t, target, 30000, 100000);
            search.push_back(elapsed(searchStart));
            auto edited = base;
            auto biased = params;
            biased.R2 = result.effectiveR2;
            const auto applyStart = Clock::now();
            if (!edited.updateParameters(biased, t, &target)) std::exit(7);
            commit.push_back(elapsed(applyStart));
            auto storage = base.state();
            const auto transferStart = Clock::now();
            const bool transferred = reanchorResistance(edited.matrices(), edited.parameters(), solver, eval, &gp, storage);
            transfer.push_back(elapsed(transferStart));
            if (!transferred) std::exit(10);
#endif
            final = base;
            const auto start = Clock::now();
            const auto rebias = final.setThermalRebiased(t, target, 30000, 100000);
            joint.push_back(elapsed(start));
            if (rebias.status != RebiasStatus::Success) std::exit(8);
        }
        const auto& s = final.state();
        const auto& m = final.matrices();
        const auto& initial = base.state();
        std::array<double, CircuitState::kMaxCaps> incoming{};
        for (std::size_t i = 0; i < s.numCaps; ++i)
            incoming[i] = (static_cast<int>(i) == m.inductorIndex ? -1 : 1)*(m.gC[i]*s.vcLast[i]-s.icLast[i]);
        double capError = 0, inductorError = 0, storageChange = 0;
        for (std::size_t i = 0; i < s.numCaps; ++i) {
            double storage = m.E_C[i][0]*s.lastInputVolts + m.E_C[i][1]*params.Vcc +
                m.F_C[i][0]*s.fPrev[0] + m.F_C[i][1]*s.fPrev[1];
            for (std::size_t j = 0; j < s.numCaps; ++j) storage += m.D_C[i][j]*incoming[j];
            const double error = std::abs(storage-s.vcLast[i]);
            if (static_cast<int>(i) == m.inductorIndex) inductorError = error;
            else capError = std::max(capError, error);
            storageChange = std::max(storageChange, std::abs(initial.vcLast[i]-s.vcLast[i]));
        }
        const double next = final.processSampleVolts(.2*std::sin(100*.05));
        std::cout << variant << ',' << passive << ',' << median(transform) << ',' << median(temperature) << ','
                  << (linear.empty() ? 0 : median(linear)) << ',' << (search.empty() ? 0 : median(search)) << ','
                  << (commit.empty() ? 0 : median(commit)) << ',' << median(joint) << ',' << storageChange << ','
                  << capError << ',' << inductorError << ',' << final.dcOperatingPoint().vc-target << ',' << next << ','
                  << (nonlinear.empty() ? 0 : median(nonlinear)) << ',' << (transfer.empty() ? 0 : median(transfer)) << '\n';
    }
}
#endif

#if !defined(M101_M91) && !defined(M101_AUDITED)
void stress() {
    for (int id = 0; id < static_cast<int>(TransistorId::Count); ++id) for (const double t : {273.15, 283.15, 318.15, 333.15})
        for (int source : {0, 1}) for (const auto os : {OversamplingFactor::X4, OversamplingFactor::X8, OversamplingFactor::X16})
            for (const auto model : {ThermalModel::VoltageOnly, ThermalModel::TransportLeakage, ThermalModel::Extended}) {
                const bool severe = (id+source)%2 == 0;
                const double amplitude = severe ? .75 : .1;
                ParameterState p{};
                p.circuit.engine = EngineType::GummelPoonAC;
                p.circuit.transistor = static_cast<TransistorId>(id);
                p.circuit.pickup.enabled = source == 1;
                p.circuit.pickup.volume = .6; p.circuit.pickup.tone = .5;
                p.circuit.bypassOhms = severe ? 470 : 0;
                p.circuit.C1 = severe ? 22e-9 : 4.7e-9;
                p.circuit.biasTrim = severe ? 1.2 : .9;
                p.oversampling = os;
                ThermalConfiguration tcfg{model, t};
                if (model == ThermalModel::Extended) tcfg.coefficients.betaExponent = 5;
                RangemasterEngine e;
                e.setSolverProfile(SolverProfile::RealTime);
                bool prepared = e.prepare(48000, 128, p, tcfg);
                bool changed = false, rollback = false;
                if (prepared && e.setResearchIntegration(1, 40, .55)) {
                    for (int i = 0; i < 384; ++i) e.processSample(amplitude*std::sin(i*.09));
                    auto edit = p; edit.circuit.biasTrim += .01;
                    if (e.setParameters(edit)) {
                        e.processSample(.5);
                        auto adjusted = tcfg; adjusted.temperatureK = (t+296.45)/2;
                        changed = e.setThermalConfiguration(adjusted);
                    }
                    auto invalid = tcfg;
                    invalid.temperatureK = std::numeric_limits<double>::quiet_NaN();
                    const auto last = e.circuit().dcOperatingPoint().vc;
                    rollback = !e.setThermalConfiguration(invalid) && e.circuit().dcOperatingPoint().vc == last;
                    for (int i = 0; i < 384; ++i) e.processSample(amplitude*std::sin(i*.09));
                }
                const auto& d = e.diagnostics();
                std::cout << id << ',' << t << ',' << source << ',' << static_cast<int>(os) << ','
                          << static_cast<int>(model) << ',' << amplitude << ',' << p.circuit.bypassOhms << ','
                          << p.circuit.C1*1e9 << ',' << p.circuit.biasTrim << ',' << prepared << ',' << changed << ','
                          << rollback << ',' << d.convergenceFailures << ',' << d.nonFiniteEvents << ','
                          << d.backtrackEvents << ',' << d.regularizations << ',' << d.recoveryEvents << ','
                          << d.budgetExhaustionEvents << ',' << d.totalCalls << '\n';
            }
}
#endif
}

int main(int argc, char** argv) {
    if (argc < 2) return 1;
    std::cout << std::setprecision(17);
#if defined(M101_M91)
    const char* variant = "M9.1";
#elif defined(M101_AUDITED)
    const char* variant = "M10.1A";
#else
    const char* variant = "M10.1B";
#endif
    if (std::string_view(argv[1]) == "stationary") {
        std::cout << "variant,rate,oversampling,passive,model,prepare_us,us_per_base_sample,mean_solver_iterations,engine_bytes,circuit_bytes\n";
        stationary(variant);
    }
#ifndef M101_M91
    else if (std::string_view(argv[1]) == "transition") {
        std::cout << "variant,passive,transform_us,temperature_update_us,linear_dc_us,search_us,joint_apply_us,total_rebias_us,storage_change,cap_constraint_error_v,inductor_constraint_error_a,vc_residual_v,next_output_v,nonlinear_dc_us,transfer_us\n";
        transition(variant);
    }
#endif
#if !defined(M101_M91) && !defined(M101_AUDITED)
    else if (std::string_view(argv[1]) == "stress") {
        std::cout << "profile,temperature_k,source,oversampling,model,amplitude,character_ohm,range_nf,bias_trim,prepared,changed,rollback,failures,nonfinite,backtrack,regularize,recover,exhaust,calls\n";
        stress();
    }
#endif
    else return 1;
}
