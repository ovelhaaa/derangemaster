#include "dsp/core/RangemasterEngine.h"
#include <cmath>
#include <fstream>
#include <iostream>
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
  RangemasterEngine engine;if(!engine.prepare(fs,128,p))return 2;
#ifndef M91_BASELINE
  if(argc>2&&!engine.setResearchIntegration(1,20.833333333,1))return 3;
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
