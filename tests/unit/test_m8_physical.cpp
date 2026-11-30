#include "dsp/core/RangemasterEngine.h"
#include "abi/rangemaster_c_api.h"
#include <cmath>
#include <iostream>
#include <limits>
using namespace rangemaster;
#define CHECK(x) do { if (!(x)) { std::cerr << "failed: " << #x << " at " << __LINE__ << '\n'; return 1; } } while (0)
int main() {
  ParameterState p{}; p.circuit.engine=EngineType::GummelPoonAC; p.oversampling=OversamplingFactor::X8;
  RangemasterEngine baseline; CHECK(baseline.prepare(48000,128,p)); const auto dc=baseline.circuit().dcOperatingPoint();
  for (double cap: {.1,.47,1.,2.2,4.7,10.,22.,47.,100.}) for(double r: {0.,47.,100.,220.,470.,1000.,2200.}) {
    auto v=p; v.circuit.C2=cap*1e-6; v.circuit.bypassOhms=r;
    RangemasterEngine e; CHECK(e.prepare(48000,128,v)); CHECK(std::abs(e.circuit().dcOperatingPoint().vc-dc.vc)<1e-6);
    CHECK(e.circuit().matrices().numCaps==5);
    for(int i=0;i<2400;i++) CHECK(std::isfinite(e.processSample(.7*std::sin(i*.173))));
    CHECK(e.diagnostics().nonFiniteEvents==0); CHECK(e.diagnostics().convergenceFailures==0);
    CHECK(e.setParameters(p));
  }
  for(int engine=0;engine<5;engine++) for(std::size_t tx=0;tx<transistorProfileCount();tx++) {
    auto all=p;all.circuit.engine=static_cast<EngineType>(engine);all.circuit.transistor=static_cast<TransistorId>(tx);all.circuit.bypassOhms=220;
    RangemasterEngine check;CHECK(check.prepare(48000,128,all));
    all.circuit.emitterBypassEnabled=false;CHECK(check.setParameters(all));
    for(int i=0;i<256;i++)CHECK(std::isfinite(check.processSample(.7*std::sin(i*.173))));
  }
  auto open=p; open.circuit.emitterBypassEnabled=false;
  RangemasterEngine e; CHECK(e.prepare(48000,128,open)); CHECK(e.circuit().matrices().numCaps==4);
  CHECK(std::abs(e.circuit().dcOperatingPoint().vc-dc.vc)<1e-6);
  CHECK(e.setParameters(p)); CHECK(e.circuit().matrices().numCaps==5);
  auto h=rangemaster_create(); RangemasterPhysicalConfigC c{}; c.base.abiVersion=1;c.base.structSize=104;
  CHECK(rangemaster_get_config(h,&c.base)==1); c.emitterCapUf=4.7;c.bypassOhms=220;c.emitterBypassEnabled=1;c.extensionVersion=2;
  CHECK(rangemaster_apply_physical_config(h,&c)==1);CHECK(rangemaster_prepare(h,48000,128)==1);
  c.bypassOhms=std::numeric_limits<double>::quiet_NaN();CHECK(rangemaster_apply_physical_config(h,&c)==-118);
  double x[128]{},y[128]{};rangemaster_process_f64(h,x,y,128);for(auto v:y) CHECK(std::isfinite(v));
  CHECK(rangemaster_get_physical_config(h,&c)==1);CHECK(c.bypassOhms==220);CHECK(std::abs(c.emitterCapUf-4.7)<1e-12);
  double before[18]{}, after[18]{};
  CHECK(rangemaster_get_dynamic_state(h,before,18)==5);
  c.emitterBypassEnabled=0;CHECK(rangemaster_apply_physical_config(h,&c)==1);
  CHECK(rangemaster_reset(h)==1);CHECK(rangemaster_get_dynamic_state(h,after,18)==5);
  for(int i=0;i<18;i++)CHECK(before[i]==after[i]);
  float xf[128]{},yf[128]{};rangemaster_process_f32(h,xf,yf,128);
  CHECK(rangemaster_get_dynamic_state(h,after,18)==4);
  CHECK(rangemaster_apply_config(h,&c.base)==1);CHECK(rangemaster_get_physical_config(h,&c)==1);CHECK(c.bypassOhms==0);CHECK(std::abs(c.emitterCapUf-47)<1e-12);
  rangemaster_destroy(h);
  std::cout << "M8 physical topology, DC invariance and atomic rejection passed\n";
}
