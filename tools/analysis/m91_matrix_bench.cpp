#include "dsp/circuit/CircuitMatrices.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <iomanip>
#include <iostream>
using namespace rangemaster;
int main() {
 using Clock=std::chrono::steady_clock;
 volatile double sink=0;
 std::cout<<std::setprecision(17)<<"base_fs,os,passive,theta,median_matrix_prepare_us,min_us,max_us\n";
 for(double fs:{48000.,96000.})for(int os:{4,8,16})for(bool passive:{false,true})for(double theta:{.5,1.}) {
  CircuitParameters p;p.engine=EngineType::GummelPoonAC;p.bypassOhms=47;
  p.pickup.enabled=passive;p.pickup.volume=.6;p.pickup.tone=.5;
  std::array<double,50> times{};
  for(int i=-10;i<50;++i) {
   const auto start=Clock::now();const auto m=buildNodalDkMatrices(p,defaultTransistorProfile(),fs*os,theta);
   const double us=std::chrono::duration<double,std::micro>(Clock::now()-start).count();
   if(!m.valid)return 1;sink=sink+m.gC[0];if(i>=0)times[i]=us;
  }
  std::sort(times.begin(),times.end());
  std::cout<<fs<<","<<os<<","<<passive<<","<<theta<<","<<(times[24]+times[25])/2<<","<<times.front()<<","<<times.back()<<"\n";
 }
 return sink==0;
}
