#include "dsp/circuit/RangemasterCircuit.h"
#include "abi/rangemaster_c_api.h"
#include <cmath>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <fstream>
using namespace rangemaster;
void require(bool b,const char* s){if(!b){std::cerr<<s<<"\n";std::exit(1);}}
int main(int argc,char**argv){
 if(argc>1){
  auto h=rangemaster_create();RangemasterSourceConfigC cfg{};
  cfg.extensionVersion=3;cfg.structSize=216;cfg.physical.extensionVersion=2;cfg.physical.base.abiVersion=1;cfg.physical.base.structSize=104;
  require(rangemaster_get_source_config(h,&cfg)==1,"trace get");cfg.physical.base.engine=3;cfg.physical.base.oversampling=8;cfg.passiveEnabled=1;cfg.volume=.6;cfg.tone=.5;
  require(rangemaster_apply_source_config(h,&cfg)==1&&rangemaster_prepare(h,48000,128)==1,"trace prepare");
  std::ofstream file(argv[1],std::ios::binary);double x[128],y[128];
  for(int b=0;b<60;b++){
   if(b%3==0){cfg.volume=.35+.005*b;cfg.tone=.4+.004*b;require(rangemaster_apply_source_config(h,&cfg)==1,"trace update");}
   for(int i=0;i<128;i++)x[i]=.5*std::sin((b*128+i)*.057);
   rangemaster_process_f64(h,x,y,128);file.write(reinterpret_cast<char*>(y),sizeof(y));
  }
  rangemaster_destroy(h);return 0;
 }

 CircuitParameters p; p.engine=EngineType::GummelPoonAC;
 RangemasterCircuit legacy;require(legacy.prepare(384000,p),"legacy");
 const auto op=legacy.dcOperatingPoint();p.pickup.enabled=true;
 for(double vol:{0.,.1,.2,.4,.6,.8,1.})for(double tone:{0.,.4,1.})for(double cable:{0.,150e-12,300e-12,470e-12,680e-12,1000e-12}){
  p.pickup.volume=vol;p.pickup.tone=tone;p.pickup.cableF=cable;
  RangemasterCircuit c;require(c.prepare(384000,p),"prepare passive endpoints");
  require(std::abs(c.dcOperatingPoint().vc-op.vc)<1e-6,"DC isolation");
  require(c.matrices().inductorIndex>=0,"L state");
  for(int i=0;i<3000;i++){NodeProbe pr;double y=c.processSampleWithProbe(.3*std::sin(i*.03),pr);require(std::isfinite(y)&&pr.converged,"passive convergence");
   require(std::isfinite(pr.inductorCurrentAmps),"L current");if(vol==0)require(std::abs(pr.inputTerminalVolts)<1e-10,"exact grounded wiper");}
 }
 p.pickup.volume=.6;p.pickup.tone=.5;p.pickup.cableF=470e-12;
 RangemasterCircuit c;require(c.prepare(384000,p),"automation setup");for(int i=0;i<2000;i++)c.processSampleVolts(.1*std::sin(i*.04));
 for(double v:{.61,.65,.7,.4}){auto before=c.state();p.pickup.volume=v;require(c.updateParameters(p),"interior reanchor");for(size_t k=0;k<c.state().numCaps;k++)require(c.state().vcLast[k]==before.vcLast[k],"reactive continuity");c.processSampleVolts(.1);}
 for(double vol:{0.,.6,1.})for(double tone:{0.,.4,1.}){
  p.pickup.volume=vol;p.pickup.tone=tone;require(c.prepare(384000,p),"endpoint automation setup");
  for(int i=0;i<1000;i++)c.processSampleVolts(.1*std::sin(i*.04));
  p.pickup.tone=tone==0?0:.7;require(c.updateParameters(p),"tone automation at volume endpoint");
  if(vol>0&&vol<1){p.pickup.volume=.65;require(c.updateParameters(p),"volume automation at tone endpoint");}
 }
 auto before=c.parameters();p.pickup.inductanceH=std::numeric_limits<double>::quiet_NaN();require(!c.updateParameters(p)&&c.parameters()==before,"rollback");
 p=before;p.engine=EngineType::PublishedCalibratedOC44;require(!c.updateParameters(p),"Holmes rejects modified source");
 auto h=rangemaster_create();require(rangemaster_prepare(h,48000,128)==1,"ABI prepare");
 RangemasterSourceConfigC cfg{};cfg.extensionVersion=3;cfg.structSize=216;cfg.physical.extensionVersion=2;cfg.physical.base.abiVersion=1;cfg.physical.base.structSize=104;
 require(rangemaster_get_source_config(h,&cfg)==1,"v3 get");cfg.physical.base.engine=3;cfg.passiveEnabled=1;
 require(rangemaster_apply_source_config(h,&cfg)==1,"v3 apply");
 double input[128]{}, output[128]{}, dynamic[18]{};
 for(int i=0;i<128;i++)input[i]=.2*std::sin(i*.04);
 rangemaster_process_f64(h,input,output,128);
 require(rangemaster_get_dynamic_state(h,dynamic,18)==5,"legacy telemetry count fits five exported pairs with nine reactive states");
 require(rangemaster_get_dynamic_state(h,dynamic,17)==0,"legacy short payload rejected");
 auto fewerCaps=cfg;fewerCaps.physical.base.engine=0;fewerCaps.physical.emitterBypassEnabled=0;fewerCaps.cableF=0;
 require(rangemaster_apply_source_config(h,&fewerCaps)==1,"four capacitor source fixture");
 rangemaster_process_f64(h,input,output,128);
 require(rangemaster_get_dynamic_state(h,dynamic,18)==4,"inductor excluded from legacy capacitor telemetry");
 require(dynamic[12]==0 && dynamic[17]==0,"unused legacy pair zeroed");
 require(rangemaster_apply_source_config(h,&cfg)==1,"restore nine reactive states");cfg.inductanceH=-1;require(rangemaster_apply_source_config(h,&cfg)!=1,"v3 invalid");require(rangemaster_get_source_config(h,&cfg)==1&&cfg.inductanceH==2.2,"v3 rollback");
 require(rangemaster_apply_physical_config(h,&cfg.physical)==1,"v2 import");require(rangemaster_get_source_config(h,&cfg)==1&&cfg.passiveEnabled==0,"v2 selects legacy");rangemaster_destroy(h);
 for(auto engine:{EngineType::EbersMollDC,EngineType::EbersMollAC,EngineType::GummelPoonDC,EngineType::GummelPoonAC}){
  for(int k=0;k<16;k++){
   CircuitParameters q;q.engine=engine;q.pickup.enabled=true;
   q.pickup.inductanceH=k&1?.1:15;q.pickup.parasiticF=k&2?10e-12:2e-9;
   q.pickup.windingOhms=k&4?100:50000;q.pickup.volumeOhms=q.pickup.toneOhms=k&8?10000:2e6;
   q.pickup.cableF=k&2?0:2e-9;q.pickup.volume=(k%4)/3.;q.pickup.tone=(k%3)/2.;
   RangemasterCircuit stress;require(stress.prepare(k&1?48000:1536000,q),"stress prepare");
   for(int i=0;i<2048;i++){double y=stress.processSampleVolts(i<512?0:i==512?2:std::sin(i*.61));require(std::isfinite(y),"stress finite");}
   require(stress.diagnostics().nonFiniteEvents==0,"stress no nonfinite state");
  }
 }
 // Inactive profile edits cannot disturb a buffered source.
 CircuitParameters q;q.engine=EngineType::GummelPoonAC;RangemasterCircuit a,b;require(a.prepare(384000,q)&&b.prepare(384000,q),"inactive prepare");
 for(int i=0;i<1000;i++){double u=.2*std::sin(i*.04);require(a.processSampleVolts(u)==b.processSampleVolts(u),"inactive before");}
 auto rebuilds=a.matrixRebuildCount();q.pickup.inductanceH=7;require(a.updateParameters(q)&&a.matrixRebuildCount()==rebuilds,"inactive no rebuild");
 for(int i=0;i<1000;i++){double u=.2*std::sin(i*.04);require(a.processSampleVolts(u)==b.processSampleVolts(u),"inactive bitwise");}
 std::cout<<"M9 DC/endpoints/continuity/rollback and 64 sparse extreme cases passed\n";
}
