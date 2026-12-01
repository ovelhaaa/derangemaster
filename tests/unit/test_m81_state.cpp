#include "dsp/circuit/RangemasterCircuit.h"
#include "abi/rangemaster_c_api.h"
#include <fstream>
#include <cmath>
#include <iostream>
#include <limits>
using namespace rangemaster;
#define CHECK(x) do { if (!(x)) { std::cerr << #x << " line " << __LINE__ << '\n'; return 1; } } while (0)
int main(int argc, char** argv) {
  double maxConstraint=0, maxJump=0;
  // Engine E fixes both supply and emitter branch. Accepted API values for
  // those fields must not turn an ignored resistance edit into a transient.
  for (double supply : {3., 9., 12.}) {
    CircuitParameters p{}; p.engine=EngineType::PublishedCalibratedOC44;
    p.Vcc=supply; p.bypassOhms=47;
    RangemasterCircuit changed, reference;
    CHECK(changed.prepare(48000,p)); CHECK(reference.prepare(48000,p));
    for (int i=0;i<8192;++i) {
      const double input=.35*std::sin(i*.057);
      CHECK(changed.processSampleVolts(input)==reference.processSampleVolts(input));
    }
    p.bypassOhms=100; CHECK(changed.updateParameters(p));
    double maxDifference=0;
    for (int i=8192;i<16384;++i) {
      const double input=.35*std::sin(i*.057);
      const double actual=changed.processSampleVolts(input);
      const double expected=reference.processSampleVolts(input);
      CHECK(std::isfinite(actual)); CHECK(std::isfinite(expected));
      maxDifference=std::max(maxDifference,std::abs(actual-expected));
    }
    std::cout << "calibrated_supply=" << supply << " max_difference_V=" << maxDifference << '\n';
    CHECK(maxDifference==0.);
  }
  for (int engine : {1,3}) for (double amp : {0.,.01,.35,1.5}) {
    CircuitParameters p{}; p.engine=static_cast<EngineType>(engine); p.bypassOhms=47;
    RangemasterCircuit c; CHECK(c.prepare(384000,p));
    for (int i=0;i<8192;++i) CHECK(std::isfinite(c.processSampleVolts(amp*std::sin(i*.013))));
    for (double r : {10.,22.,33.,47.,68.,100.,150.,220.,330.,470.,680.,1000.,1500.,2200.,47.}) {
      const auto before=c.state(); p.bypassOhms=r; CHECK(c.updateParameters(p)); const auto after=c.state();
      const auto& m=c.matrices();
      // D_C consumes incoming history (gC*vC - iC). Stored x is outgoing
      // history (gC*vC + iC), ready for the next integration sample.
      std::array<double, CircuitState::kMaxCaps> incoming{};
      for (std::size_t k=0;k<m.numCaps;++k)
        incoming[k]=m.gC[k]*after.vcLast[k]-after.icLast[k];
      for (std::size_t i=0;i<m.numCaps;++i) {
        CHECK(after.vcLast[i]==before.vcLast[i]);
        CHECK(m.cVals[i]*after.vcLast[i]==m.cVals[i]*before.vcLast[i]);
        double v=m.E_C[i][0]*after.lastInputVolts+m.E_C[i][1]*p.Vcc;
        for (std::size_t k=0;k<m.numCaps;++k) v+=m.D_C[i][k]*incoming[k];
        for (int j=0;j<2;++j) v+=m.F_C[i][j]*after.fPrev[j];
        maxConstraint=std::max(maxConstraint,std::abs(v-after.vcLast[i]));
        CHECK(std::abs(v-after.vcLast[i])<1e-7);
        CHECK(std::abs(after.x[i]-m.gC[i]*after.vcLast[i]-after.icLast[i])<1e-12);
      }
      double emitter=m.E_P[1][0]*after.lastInputVolts+m.E_P[1][1]*p.Vcc;
      for (std::size_t k=0;k<m.numCaps;++k) emitter+=m.D_P[1][k]*incoming[k];
      for (int j=0;j<2;++j) emitter+=m.F_P[1][j]*after.fPrev[j];
      CHECK(std::abs(after.icLast[1]-(emitter-after.vcLast[1])/r)<1e-9);
      const double y=c.processSampleVolts(after.lastInputVolts);
      maxJump=std::max(maxJump,std::abs(y-before.lastOutputVolts)); CHECK(std::isfinite(y));
      for (int i=0;i<256;++i) CHECK(std::isfinite(c.processSampleVolts(amp*std::sin(i*.013))));
    }
    const auto old=c.state(); auto invalid=p; invalid.bypassOhms=std::numeric_limits<double>::quiet_NaN();
    CHECK(!c.updateParameters(invalid)); CHECK(c.state().x==old.x);
    CHECK(c.diagnostics().nonFiniteEvents==0); CHECK(c.diagnostics().convergenceFailures==0);
    p.bypassOhms=0; CHECK(c.updateParameters(p)); p.bypassOhms=47; CHECK(c.updateParameters(p));
  }
  std::cout << "max_cap_constraint_V=" << maxConstraint << " max_first_sample_delta_V=" << maxJump << '\n';
  if(argc==2) {
    auto* h=rangemaster_create();RangemasterPhysicalConfigC cfg{};cfg.extensionVersion=2;cfg.base.abiVersion=1;cfg.base.structSize=104;
    CHECK(rangemaster_get_physical_config(h,&cfg)==1);cfg.base.engine=3;cfg.base.oversampling=8;cfg.bypassOhms=47;
    CHECK(rangemaster_apply_physical_config(h,&cfg)==1);CHECK(rangemaster_prepare(h,48000,128)==1);
    std::ofstream out(argv[1],std::ios::binary);
    for(int b=0;b<60;++b){
      if(b%3==0){cfg.bypassOhms=47+13*b;CHECK(rangemaster_apply_physical_config(h,&cfg)==1);}
      double x[128],y[128];for(int i=0;i<128;++i)x[i]=.5*std::sin((b*128+i)*.057);
      rangemaster_process_f64(h,x,y,128);out.write(reinterpret_cast<const char*>(y),sizeof(y));
    }
    rangemaster_destroy(h);CHECK(out.good());
  }
}

