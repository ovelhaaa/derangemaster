#include "dsp/components/ThermalModels.h"
#include "dsp/components/GummelPoon.h"
#include <cmath>
#include <iostream>
#include <limits>
using namespace rangemaster;
int main() {
    int failures = 0;
    auto check = [&](bool x, const char* s) { if (!x) { std::cerr << s << '\n'; ++failures; } };
    ThermalCoefficients c{};
    for (int i = 0; i < static_cast<int>(TransistorId::Count); ++i) {
        const auto& p = getTransistorProfile(static_cast<TransistorId>(i));
        for (auto model : {ThermalModel::Reference, ThermalModel::VoltageOnly,
                           ThermalModel::TransportLeakage, ThermalModel::Extended}) {
            GummelPoonParams q{};
            check(thermalGummelPoon(p, model, p.referenceTempK, c, q), "nominal transform");
            check(q.Is == p.gummelPoon.Is && q.Vt == p.gummelPoon.Vt &&
                  q.Ise == p.gummelPoon.Ise && q.Isc == p.gummelPoon.Isc &&
                  q.betaF == p.gummelPoon.betaF, "exact nominal values");
        }
        GummelPoonParams cold{}, hot{}, again{};
        check(thermalGummelPoon(p, ThermalModel::TransportLeakage, 273.15, c, cold), "cold");
        check(thermalGummelPoon(p, ThermalModel::TransportLeakage, 323.15, c, hot), "hot");
        check(cold.Is < p.gummelPoon.Is && hot.Is > p.gummelPoon.Is && hot.Ise > cold.Ise && hot.Isc > cold.Isc, "hypothesis monotonic");
        check(thermalGummelPoon(p, ThermalModel::TransportLeakage, 323.15, c, again) && again.Is == hot.Is, "path independence");
        const double expected = std::pow(323.15 / p.referenceTempK, 3.0) *
            std::exp(0.66 / (1.380649e-23 / 1.602176634e-19) * (1.0 / p.referenceTempK - 1.0 / 323.15));
        check(std::abs(hot.Is / p.gummelPoon.Is / expected - 1.0) < 1e-13, "transport ratio");
        const auto ev = evaluateGummelPoon(0.12, -5.5, hot);
        const double h = 1e-7;
        auto plus = evaluateGummelPoon(0.12 + h, -5.5, hot);
        auto minus = evaluateGummelPoon(0.12 - h, -5.5, hot);
        check(ev.valid && std::abs(ev.df[0][0] - (plus.f[0]-minus.f[0])/(2*h)) < 1e-6, "hot Jacobian");
        auto sentinel = hot;
        check(!thermalGummelPoon(p, ThermalModel::TransportLeakage, -1, c, sentinel) && sentinel.Is == hot.Is, "invalid rollback");
        auto bad = c; bad.transportExponent = std::numeric_limits<double>::quiet_NaN();
        check(!thermalGummelPoon(p, ThermalModel::TransportLeakage, p.referenceTempK, bad, sentinel), "invalid coefficient at reference");
    }
    return failures ? 1 : 0;
}
