#include "dsp/circuit/RangemasterCircuit.h"
#include <iomanip>
#include <iostream>
using namespace rangemaster;
int main() {
    std::cout << "profile,temperature_k,scenario,valid,vc,ic,ise,isc,bf\n" << std::setprecision(17);
    for (auto id : {TransistorId::OC44_01, TransistorId::OC44_02, TransistorId::AC128_01}) {
        for (double temp : {283.15, 296.45, 313.15, 323.15}) {
            for (int scenario=0; scenario<11; ++scenario) {
                ThermalConfiguration t{}; t.model=ThermalModel::Extended; t.temperatureK=temp;
                const char* names[]{"central","transport_E_low","transport_E_high","transport_X_low","transport_X_high",
                    "beta_X_low","beta_X_high","ise_E_low","ise_E_high","isc_E_low","isc_E_high"};
                switch (scenario) {
                    case 1: t.coefficients.transportActivationEv=.55; break;
                    case 2: t.coefficients.transportActivationEv=.75; break;
                    case 3: t.coefficients.transportExponent=1; break;
                    case 4: t.coefficients.transportExponent=5; break;
                    case 5: t.coefficients.betaExponent=-3; break;
                    case 6: t.coefficients.betaExponent=3; break;
                    case 7: t.coefficients.emitterLeakageActivationEv=.33; break;
                    case 8: t.coefficients.emitterLeakageActivationEv=.85; break;
                    case 9: t.coefficients.collectorLeakageActivationEv=.33; break;
                    case 10: t.coefficients.collectorLeakageActivationEv=.85; break;
                }
                CircuitParameters p{}; p.engine=EngineType::GummelPoonAC; p.transistor=id;
                RangemasterCircuit c;
                const bool valid=c.prepare(192000,p) && c.setThermalConfiguration(t);
                std::cout << getTransistorProfile(id).id << ',' << temp << ',' << names[scenario] << ',' << valid;
                if (valid) {
                    const auto& op=c.dcOperatingPoint(); const auto& gp=c.effectiveGummelPoon();
                    std::cout << ',' << op.vc << ',' << op.ic << ',' << gp.Ise << ',' << gp.Isc << ',' << gp.betaF;
                } else std::cout << ",,,,,";
                std::cout << '\n';
            }
        }
    }
}
