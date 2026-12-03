#include "dsp/circuit/RangemasterCircuit.h"
#include <iomanip>
#include <iostream>
using namespace rangemaster;
int main() {
    const double temperatures[]{273.15,278.15,283.15,288.15,293.15,296.45,298.15,303.15,308.15,313.15,318.15,323.15,333.15};
    std::cout << "profile,temperature_k,model,valid,vb,ve,vc,veb,vcb,vec,ib,ic,ie,power_w,r2_ohm,vt,is,ise,isc,bf,br\n" << std::setprecision(17);
    for (int i=0; i<static_cast<int>(TransistorId::Count); ++i) {
        const auto id = static_cast<TransistorId>(i);
        for (double temperature : temperatures) {
            CircuitParameters p{}; p.engine=EngineType::GummelPoonAC; p.transistor=id;
            RangemasterCircuit circuit;
            bool ok=circuit.prepare(192000,p);
            ThermalConfiguration config{}; config.model=ThermalModel::TransportLeakage; config.temperatureK=temperature;
            ok=ok && circuit.setThermalConfiguration(config);
            if (!ok) {
                std::cout << getTransistorProfile(id).id << ',' << temperature << ",T2,0,,,,,,,,,,,,,,,,\n";
                continue;
            }
            const auto& d=circuit.dcOperatingPoint(); const auto& gp=circuit.effectiveGummelPoon();
            std::cout << getTransistorProfile(id).id << ',' << temperature << ",T2," << ok << ','
                      << d.vb << ',' << d.ve << ',' << d.vc << ',' << d.veb << ',' << d.vcb << ',' << d.vec << ','
                      << d.ib << ',' << d.ic << ',' << d.ie << ',' << d.powerWatts << ',' << p.effectiveR2() << ','
                      << gp.Vt << ',' << gp.Is << ',' << gp.Ise << ',' << gp.Isc << ',' << gp.betaF << ',' << gp.betaR << '\n';
        }
    }
}
