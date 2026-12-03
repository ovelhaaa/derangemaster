#pragma once

#include "dsp/components/TransistorProfiles.h"

namespace rangemaster {

// Experimental, externally imposed junction temperature. Coefficients are
// hypotheses, not characteristics measured for any catalog specimen.
enum class ThermalModel { Reference, VoltageOnly, TransportLeakage, Extended };

struct ThermalCoefficients {
    double transportActivationEv{0.66};
    double transportExponent{3.0};
    double emitterLeakageActivationEv{0.66};
    double emitterLeakageExponent{3.0};
    double collectorLeakageActivationEv{0.66};
    double collectorLeakageExponent{3.0};
    double betaExponent{0.0};
    bool operator==(const ThermalCoefficients&) const noexcept = default;
};

struct ThermalConfiguration {
    ThermalModel model{ThermalModel::Reference};
    double temperatureK{296.45};
    ThermalCoefficients coefficients{};
    bool operator==(const ThermalConfiguration&) const noexcept = default;
};

// Returns false without modifying out on invalid or unrepresentable inputs.
// Always pass the nominal profile, never a previously transformed profile.
bool thermalGummelPoon(const TransistorProfile& nominal, ThermalModel model,
                       double temperatureK, const ThermalCoefficients& coefficients,
                       GummelPoonParams& out) noexcept;

} // namespace rangemaster
