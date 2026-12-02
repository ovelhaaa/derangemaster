#include "dsp/components/ThermalModels.h"

#include <cmath>
#include <limits>

namespace rangemaster {
namespace {
constexpr double kOverQ = 1.380649e-23 / 1.602176634e-19; // eV/K

bool scaled(double reference, double logRatio, double& result) noexcept {
    if (!std::isfinite(reference) || reference < 0.0 || !std::isfinite(logRatio)) return false;
    if (reference == 0.0) { result = 0.0; return true; }
    const double logValue = std::log(reference) + logRatio;
    if (logValue > std::log(std::numeric_limits<double>::max()) ||
        logValue < std::log(std::numeric_limits<double>::min())) return false;
    result = std::exp(logValue);
    return std::isfinite(result) && result > 0.0;
}
}

bool thermalGummelPoon(const TransistorProfile& nominal, ThermalModel model,
                       double temperatureK, const ThermalCoefficients& c,
                       GummelPoonParams& out) noexcept {
    const double ref = nominal.referenceTempK;
    if (!nominal.hasGummelPoon || !std::isfinite(ref) || ref <= 0.0 ||
        !std::isfinite(temperatureK) || temperatureK <= 0.0 ||
        model < ThermalModel::Reference || model > ThermalModel::Extended) return false;
    if (model >= ThermalModel::TransportLeakage &&
        (!std::isfinite(c.transportActivationEv) || c.transportActivationEv < 0.0 ||
         !std::isfinite(c.emitterLeakageActivationEv) || c.emitterLeakageActivationEv < 0.0 ||
         !std::isfinite(c.collectorLeakageActivationEv) || c.collectorLeakageActivationEv < 0.0 ||
         !std::isfinite(c.transportExponent) || !std::isfinite(c.emitterLeakageExponent) ||
         !std::isfinite(c.collectorLeakageExponent) ||
         (model == ThermalModel::Extended && !std::isfinite(c.betaExponent)))) return false;
    auto p = nominal.gummelPoon;
    if (model == ThermalModel::Reference || temperatureK == ref) { out = p; return true; }
    p.Vt *= temperatureK / ref;
    if (!std::isfinite(p.Vt) || p.Vt <= 0.0) return false;
    if (model >= ThermalModel::TransportLeakage) {
        const double lr = std::log(temperatureK / ref);
        const double activation = (1.0 / ref - 1.0 / temperatureK) / kOverQ;
        auto logScale = [&](double eg, double xti) { return xti * lr + eg * activation; };
        if (p.Ne <= 0.0 || p.Nc <= 0.0 ||
            !std::isfinite(p.Ne) || !std::isfinite(p.Nc)) return false;
        // Explicit sensitivity hypothesis: separate leakage activation energies,
        // with emission coefficients scaling their log-temperature response.
        if (!scaled(p.Is, logScale(c.transportActivationEv, c.transportExponent), p.Is) ||
            !scaled(p.Ise, logScale(c.emitterLeakageActivationEv, c.emitterLeakageExponent) / p.Ne, p.Ise) ||
            !scaled(p.Isc, logScale(c.collectorLeakageActivationEv, c.collectorLeakageExponent) / p.Nc, p.Isc)) return false;
        if (model == ThermalModel::Extended) {
            if (!std::isfinite(c.betaExponent) ||
                !scaled(p.betaF, c.betaExponent * lr, p.betaF) ||
                !scaled(p.betaR, c.betaExponent * lr, p.betaR)) return false;
        }
    }
    out = p;
    return true;
}
} // namespace rangemaster
