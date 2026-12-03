#include "dsp/core/RangemasterEngine.h"
#include <cmath>
#include <fstream>
#include <iostream>
#include <string_view>
#include <cstdlib>
using namespace rangemaster;
int main(int argc,char** argv) {
 if(argc<2)return 1;
 std::ofstream out(argv[1],std::ios::binary);
 unsigned cases=0;
 for(int transistor=0;transistor<8;++transistor)
 for(bool passive:{false,true})
 for(double range:{4.7e-9,22e-9})
 for(double character:{0.,47.,220.,470.})
 for(auto os:{OversamplingFactor::X4,OversamplingFactor::X8,OversamplingFactor::X16})
 for(double fs:{48000.,96000.}) {
  ParameterState p;p.circuit.engine=EngineType::GummelPoonAC;
  p.circuit.transistor=static_cast<TransistorId>(transistor);
  p.circuit.pickup.enabled=passive;p.circuit.pickup.volume=.6;p.circuit.pickup.tone=.5;
  p.circuit.C1=range;p.circuit.bypassOhms=character;p.oversampling=os;
#ifndef M91_BASELINE
#ifndef M102_BASELINE
  if (argc > 3) {
   const auto& caps=getTransistorProfile(p.circuit.transistor).capacitances;
   p.circuit.junctions={static_cast<JunctionModel>(std::atoi(argv[3])), JunctionAnchor::ZeroBias,
                       {caps.Ceb},{caps.Ccb}};
  }
#endif
#ifndef M103_BASELINE
  if (argc > 4) p.circuit.storage.model=static_cast<StorageModel>(std::atoi(argv[4]));
#endif
#endif
  RangemasterEngine engine;if(!engine.prepare(fs,128,p))return 2;
#ifndef M91_BASELINE
  if (argc > 2 && std::string_view(argv[2]) != "nominal") {
   const std::string_view mode(argv[2]);
   if (mode == "enabled") {
    if (!engine.setResearchIntegration(1,20.833333333,1)) return 3;
   } else {
    if (mode != "T1" && mode != "T2" && mode != "T3" &&
        mode != "T2-warm" && mode != "T3-cold" && mode != "T2-rebias") return 5;
    ThermalConfiguration thermal{};
    thermal.model = static_cast<ThermalModel>(mode[1] - '0');
    thermal.temperatureK = getTransistorProfile(p.circuit.transistor).referenceTempK;
    if (mode == "T2-warm" || mode == "T2-rebias") thermal.temperatureK = 313.15;
    if (mode == "T3-cold") thermal.temperatureK = 283.15;
    if (mode == "T2-rebias") {
     if (transistor != 1) continue;
     const double target = engine.circuit().dcOperatingPoint().vc;
     const auto root = engine.circuit().findThermalR2(thermal, target, 1000, 1e7);
     if (root.status != RebiasStatus::Success) return 7;
     p.circuit.R2 = root.effectiveR2;
     if (!engine.setParameters(p, thermal, &target)) return 8;
    } else if (!engine.setThermalConfiguration(thermal)) return 6;
   }
  }
#endif
  for(int i=0;i<512;++i) {
   double y=engine.processSample(.4*(std::sin(i*.057)+.2*std::sin(i*.139)));
   if(!std::isfinite(y))return 4;
   out.write(reinterpret_cast<const char*>(&y),sizeof(y));
  }
  ++cases;
 }
 std::cout<<cases<<" fixed-control cases, 512 base samples each\n";
 return !out;
}
