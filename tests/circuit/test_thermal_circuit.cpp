#include "dsp/circuit/RangemasterCircuit.h"
#include "dsp/core/RangemasterEngine.h"
#include <cmath>
#include <iostream>
#include <limits>
using namespace rangemaster;
int main() {
    int errors = 0;
    auto check = [&](bool ok, const char* name) { if (!ok) { ++errors; std::cerr << name << '\n'; } };
    const auto synthetic = [](auto function) {
        return findSampledRebiasRoot(1000, 100000, -4, 9, [&](double r, double& residual) {
            residual = function(std::log10(r)-4.0);
            return std::isfinite(residual);
        });
    };
    check(synthetic([](double x) { return x*(1+.75*x); }).status == RebiasStatus::Success,
          "nonmonotone sampled response with a single root");
    check(synthetic([](double x) { return (x+.4)*(x-.3); }).status == RebiasStatus::MultipleSolutions,
          "two sign changes yield an ambiguous request");
    check(synthetic([](double x) { return x*x; }).status == RebiasStatus::Success,
          "sampled tangential root counted once");
    check(synthetic([](double x) { return (x-.015)*(x-.015); }).status == RebiasStatus::NoResolvedRoot,
          "off-grid tangency remains unresolved");
    check(synthetic([](double) { return std::numeric_limits<double>::quiet_NaN(); }).status == RebiasStatus::CandidateFailed,
          "numerical gaps are distinguished from an unresolved target");
    for (auto id : {TransistorId::OC44_01, TransistorId::OC44_02, TransistorId::OC44_03, TransistorId::AC128_01}) {
        CircuitParameters p{}; p.engine = EngineType::GummelPoonAC; p.transistor = id;
        for (bool passive : {false, true}) {
            p.pickup.enabled = passive;
            RangemasterCircuit c;
            check(c.prepare(192000, p), "prepare");
            const auto initial = c.dcOperatingPoint();
            for (int i=0; i<100; ++i) c.processSampleVolts(.02*std::sin(i*.1));
            const auto old = c.state();
            const auto matrices = c.matrixRebuildCount();
            ThermalConfiguration t{}; t.model = ThermalModel::TransportLeakage; t.temperatureK = 313.15;
            check(c.setThermalConfiguration(t), "warm update");
            check(c.matrixRebuildCount() == matrices, "temperature reuses linear matrices");
            check(c.dcOperatingPoint().converged && std::isfinite(c.dcOperatingPoint().vc), "warm DC valid");
            check(std::abs(c.dcOperatingPoint().vc - initial.vc) > 1e-5, "uncompensated DC drift");
            for (std::size_t k=0; k<old.numCaps; ++k) check(c.state().vcLast[k] == old.vcLast[k], "reactive state preserved");
            check(c.solverConfig().vtEffF == c.effectiveGummelPoon().Nf*c.effectiveGummelPoon().Vt, "limiter uses effective temperature");
            const auto warm = c.dcOperatingPoint();
            auto invalid = t; invalid.temperatureK = std::numeric_limits<double>::quiet_NaN();
            check(!c.setThermalConfiguration(invalid) && c.dcOperatingPoint().vc == warm.vc && c.thermalConfiguration() == t, "rollback invalid temperature");
            auto disabled = p; disabled.gpAblation.enableLeakageCurrents = false;
            check(c.updateParameters(disabled), "ablation update");
            check(c.effectiveGummelPoon().Ise == 0 && c.effectiveGummelPoon().Isc == 0, "ablation remains disabled");
            check(c.setThermalConfiguration(ThermalConfiguration{}), "return reference");
            check(std::isfinite(c.processSampleVolts(0)), "finite audio");
            RangemasterCircuit rebias;
            check(rebias.prepare(192000, p), "rebias prepare");
            const auto target=rebias.dcOperatingPoint().vc;
            const auto result=rebias.setThermalRebiased(t, target, 30000, 100000);
            if (id == TransistorId::AC128_01) {
                check(result.status==RebiasStatus::NoResolvedRoot && rebias.dcOperatingPoint().vc==target,
                      "AC128 bounded target rejection");
            } else {
                check(result.status==RebiasStatus::Success && std::abs(rebias.dcOperatingPoint().vc-target)<1e-6, "rebias target");
                check(rebias.parameters().effectiveR2()==result.effectiveR2, "rebias physical R2");
            }
            auto fixture = p;
            fixture.R2 = 30000;
            RangemasterCircuit endpoint;
            check(endpoint.prepare(192000, fixture, t), "endpoint prepare");
            const auto atEndpoint = rebias.findThermalR2(t, endpoint.dcOperatingPoint().vc, 30000, 100000);
            check(atEndpoint.status == RebiasStatus::Success && atEndpoint.effectiveR2 == 30000,
                  "endpoint grid root counted once");
            fixture.R2 = std::exp((std::log(30000.0) + std::log(100000.0))/2);
            check(endpoint.prepare(192000, fixture, t), "grid midpoint prepare");
            const auto atGrid = rebias.findThermalR2(t, endpoint.dcOperatingPoint().vc, 30000, 100000);
            check(atGrid.status == RebiasStatus::Success && std::abs(atGrid.effectiveR2 - fixture.R2) < 1e-8,
                  "interior grid root counted once");
            if (result.status == RebiasStatus::Success) {
                const std::array temperatures{283.15, 293.15, 296.45, 303.15, 308.15, 313.15, 318.15, 323.15};
                for (const auto temperature : temperatures) {
                    auto config = t; config.temperatureK = temperature;
                    rebias.processSampleVolts(.1);
                    const auto before = rebias.state();
                    const auto applied = rebias.setThermalRebiased(config, target, 30000, 100000);
                    check(applied.status == RebiasStatus::Success, "live temperature sweep");
                    for (std::size_t k = 0; k < before.numCaps; ++k) {
                        check(rebias.state().vcLast[k] == before.vcLast[k], "preserved storage after joint rebias");
                        const auto& m = rebias.matrices();
                        const double sign = static_cast<int>(k) == m.inductorIndex ? -1 : 1;
                        check(rebias.state().x[k] == sign*(m.gC[k]*before.vcLast[k] + rebias.state().icLast[k]),
                              "outgoing companion history after joint rebias");
                    }
                }
            }
            const auto saved=rebias.dcOperatingPoint();
            const auto rejected=rebias.setThermalRebiased(t, 1000, 30000, 100000);
            check(rejected.status!=RebiasStatus::Success && rebias.dcOperatingPoint().vc==saved.vc, "unreachable target rollback");
        }
    }
    RangemasterCircuit em; CircuitParameters p{};
    check(em.prepare(48000, p), "EM prepare");
    ThermalConfiguration t{}; t.model=ThermalModel::VoltageOnly; t.temperatureK=313.15;
    check(!em.setThermalConfiguration(t), "unsupported engine rejected");
    p.engine=EngineType::GummelPoonAC;
    for (auto model : {ThermalModel::VoltageOnly, ThermalModel::TransportLeakage, ThermalModel::Extended}) {
        RangemasterCircuit baseline, nominal;
        check(baseline.prepare(192000,p) && nominal.prepare(192000,p), "identity prepare");
        ThermalConfiguration reference{}; reference.model=model;
        reference.temperatureK=getTransistorProfile(p.transistor).referenceTempK;
        check(nominal.setThermalConfiguration(reference), "nominal thermal activate");
        for (int i=0; i<512; ++i) {
            const double input=.1*std::sin(i*.07);
            check(baseline.processSampleVolts(input)==nominal.processSampleVolts(input), "nominal audio exact");
        }
    }
    ParameterState state{}; state.circuit.engine=EngineType::GummelPoonAC;
    RangemasterEngine engine;
    check(engine.prepare(48000, 128, state), "engine prepare");
    ThermalConfiguration warm{}; warm.model=ThermalModel::TransportLeakage; warm.temperatureK=313.15;
    check(engine.setThermalConfiguration(warm), "engine temperature");
    state.oversampling=OversamplingFactor::X2;
    check(engine.setParameters(state) && engine.circuit().thermalConfiguration()==warm, "thermal survives oversampling change");
    state.circuit.engine=EngineType::PublishedCalibratedOC44;
    check(!engine.setParameters(state) && engine.circuit().thermalConfiguration()==warm, "calibrated engine rejected while thermal active");
    for (auto id : {TransistorId::OC44_02, TransistorId::AC128_01}) {
        for (bool passive : {false, true}) {
            CircuitParameters stress{}; stress.engine=EngineType::GummelPoonAC;
            stress.transistor=id; stress.pickup.enabled=passive; stress.bypassOhms=220;
            RangemasterCircuit live;
            check(live.prepare(192000, stress) && live.setEventIntegration(8), "stress prepare");
            for (int stage=0; stage<6; ++stage) {
                ThermalConfiguration cfg{}; cfg.model=ThermalModel::TransportLeakage;
                cfg.temperatureK=(stage%2) ? 283.15 : 323.15;
                check(live.setThermalConfiguration(cfg), "stress temperature update");
                auto changed=stress; changed.biasTrim=(stage%2) ? .9 : 1.1;
                check(live.updateParameters(changed), "stress bias update");
                check(std::isfinite(live.processSampleVolts(.05)), "event start finite");
                check(live.eventSamplesRemaining()>0, "event active before thermal edit");
                auto during=cfg; during.temperatureK=cfg.temperatureK==283.15 ? 313.15 : 303.15;
                check(live.setThermalConfiguration(during), "temperature edit during event");
                for (int i=0; i<512; ++i) {
                    const double x=(i==0 ? .5 : .15*std::sin(i*.033)+.05*std::sin(i*.177));
                    check(std::isfinite(live.processSampleVolts(x)), "stress finite audio");
                }
            }
            check(live.diagnostics().convergenceFailures==0 && live.diagnostics().nonFiniteEvents==0,
                  "stress numerical diagnostics");
        }
    }
    return errors ? 1 : 0;
}
