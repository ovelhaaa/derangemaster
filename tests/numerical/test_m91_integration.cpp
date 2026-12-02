#include "dsp/circuit/RangemasterCircuit.h"
#include "abi/rangemaster_c_api.h"
#include <fstream>
#include <cmath>
#include <cstdlib>
#include <iostream>
#include <limits>
using namespace rangemaster;
void check(bool x) { if(!x) { std::cerr<<"M91 check failed\n";std::exit(1); } }
int main(int argc,char** argv) {
 if(argc>1) {
  auto h=rangemaster_create();RangemasterSourceConfigC c{};
  c.extensionVersion=3;c.structSize=216;c.physical.extensionVersion=2;c.physical.base.abiVersion=1;c.physical.base.structSize=104;
  check(rangemaster_get_source_config(h,&c)==1);c.physical.base.engine=3;c.physical.base.oversampling=8;
  c.passiveEnabled=1;c.volume=.6;c.tone=.5;c.physical.bypassOhms=47;
  check(rangemaster_apply_source_config(h,&c)==1);check(rangemaster_prepare(h,48000,128)==1);
  check(rangemaster_set_research_integration(h,1,20.833333333,argc>2?.55:1)==1);
  check(rangemaster_set_research_integration(h,2,10,1)==0);
  std::ofstream file(argv[1],std::ios::binary);double x[128],y[128],state[18];
  for(int b=0;b<80;++b) {
   if(b>=20 && b%3==0){c.physical.bypassOhms=47+30*((b-20)%15);check(rangemaster_apply_source_config(h,&c)==1);}
   if(b==35){auto invalid=c;invalid.physical.bypassOhms=std::numeric_limits<double>::quiet_NaN();check(rangemaster_apply_source_config(h,&invalid)<0);}
   for(int i=0;i<128;++i)x[i]=.4*std::sin((b*128+i)*.057);
   rangemaster_process_f64(h,x,y,128);file.write(reinterpret_cast<char*>(y),sizeof(y));
   check(rangemaster_get_dynamic_state(h,state,18)==5);file.write(reinterpret_cast<char*>(state),sizeof(state));
   double storage[27];check(rangemaster_get_research_storage_state(h,1,storage,27)==9);file.write(reinterpret_cast<char*>(storage),sizeof(storage));
   check(rangemaster_get_research_storage_state(h,2,storage,27)==0);check(rangemaster_get_research_storage_state(h,1,storage,26)==0);
   double source[3];check(rangemaster_get_source_probe(h,source,3)==1);file.write(reinterpret_cast<char*>(source),sizeof(source));
   double damping=rangemaster_get_research_damping_samples(h);file.write(reinterpret_cast<char*>(&damping),sizeof(damping));
  }
  rangemaster_destroy(h);return 0;
 }

 for(bool passive:{false,true})for(double theta:{1.,.55})for(unsigned length:{1u,2u,4u,8u,16u}) {
  CircuitParameters p;p.engine=EngineType::GummelPoonAC;p.bypassOhms=47;
  p.pickup.enabled=passive;p.pickup.volume=.6;p.pickup.tone=.5;
  RangemasterCircuit original,event;check(original.prepare(384000,p));check(event.prepare(384000,p));
  check(event.setEventIntegration(length,theta));
  for(int n=0;n<4000;++n) {
   double u=.1*std::sin(n*.02);check(original.processSampleVolts(u)==event.processSampleVolts(u));
  }
  auto before=event.state();p.bypassOhms=470;check(event.updateParameters(p));
  for(size_t k=0;k<before.numCaps;++k)check(before.vcLast[k]==event.state().vcLast[k]);
  const auto remaining=event.eventSamplesRemaining();
  auto invalidDuring=p;invalidDuring.bypassOhms=-1;
  check(!event.updateParameters(invalidDuring));check(event.eventSamplesRemaining()==remaining);
  auto hold=event.state();event.processSampleVolts(std::numeric_limits<double>::quiet_NaN());
  check(event.state().x==hold.x);check(event.eventSamplesRemaining()==remaining);
  auto rebuilds=event.matrixRebuildCount();
  for(int n=0;n<2000;++n)check(std::isfinite(event.processSampleVolts(.1*std::sin(n*.02))));
  check(event.dampingSamples()==length);check(event.eventSamplesRemaining()==0);
  check(event.matrixRebuildCount()==rebuilds);
  auto saved=event.state();auto invalid=p;invalid.bypassOhms=std::numeric_limits<double>::quiet_NaN();
  check(!event.updateParameters(invalid));check(event.state().x==saved.x);
  check(!event.setEventIntegration(4097));check(!event.setEventIntegration(4,.4));
  // Restart while damping is active; newer event supersedes remaining duration.
  p.bypassOhms=68;check(event.updateParameters(p));event.processSampleVolts(.03);
  p.bypassOhms=220;check(event.updateParameters(p));
  for(unsigned n=0;n<length+1;++n)check(std::isfinite(event.processSampleVolts(.02)));
  for(int control=0;control<2;++control) {
   auto physicalBefore=event.state();
   if(control==0)p.biasTrim=1.02;else p.boost=.7;
   check(event.updateParameters(p));
   for(size_t k=0;k<physicalBefore.numCaps;++k)check(event.state().vcLast[k]==physicalBefore.vcLast[k]);
   for(unsigned n=0;n<length+2;++n)check(std::isfinite(event.processSampleVolts(.01)));
  }
  check(event.resetToDcOperatingPoint());check(event.eventSamplesRemaining()==0);
 }
 std::cout<<"M91 state continuity, fixed-control identity, bounded restart and rollback passed\n";
}
