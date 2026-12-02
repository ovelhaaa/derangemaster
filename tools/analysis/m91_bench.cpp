#include "dsp/core/RangemasterEngine.h"
#include <chrono>
#include <iostream>
#include <iomanip>
#include <cmath>
using namespace rangemaster;
using Clock=std::chrono::steady_clock;
int main(int argc,char**argv){
 std::cout<<std::setprecision(17);
 if(argc>1 && std::string(argv[1])=="clock") {
  double minNs=1e30;auto previous=Clock::now();
  for(int i=0;i<100000;++i){auto now=Clock::now();double ns=std::chrono::duration<double,std::nano>(now-previous).count();if(ns>0)minNs=std::min(minNs,ns);previous=now;}
  std::cout<<"{\"observed_min_nonzero_clock_ns\":"<<minNs<<",\"nominal_clock_period_ns\":"<<1e9*Clock::period::num/Clock::period::den<<",\"engine_bytes\":"<<sizeof(RangemasterEngine)<<",\"circuit_bytes\":"<<sizeof(RangemasterCircuit)<<",\"state_bytes\":"<<sizeof(CircuitState)<<",\"matrices_bytes\":"<<sizeof(NodalDkMatrices)<<"}\n";return 0;
 }
 if(argc>1 && std::string(argv[1])=="soak") {
  bool automate=argc>2 && std::stoi(argv[2])!=0;
  ParameterState p;p.circuit.engine=EngineType::GummelPoonAC;p.circuit.bypassOhms=47;
  p.circuit.pickup.enabled=automate;p.circuit.pickup.volume=.6;p.circuit.pickup.tone=.5;
  p.oversampling=automate?OversamplingFactor::X8:OversamplingFactor::X4;
  RangemasterEngine e;if(!e.prepare(48000,128,p))return 2;
#ifndef M91_BASELINE
  if(!e.setResearchIntegration(1,20.833333333,1))return 3;
#endif
  constexpr int total=48000*600;unsigned updates=0,nonfinite=0;
  auto start=Clock::now();double peak=0;
  for(int i=0;i<total;++i) {
   if(automate && i%480==0) {
    const double phase=(i/480)%30; // 3 ohm/ms triangle, bounded 100 Hz work
    p.circuit.bypassOhms=std::min(470.,47+30*(phase<15?phase:30-phase));
    p.circuit.pickup.volume=.5+.2*std::sin(i*.000003);
    p.circuit.pickup.tone=.5+.3*std::sin(i*.000002);
    p.circuit.biasTrim=1+.02*std::sin(i*.000001);
    if(!e.setParameters(p))return 4;++updates;
   }
   double y=e.processSample(.3*(std::sin(i*.0288)+.2*std::sin(i*.0517)));
   if(!std::isfinite(y))++nonfinite;peak=std::max(peak,std::abs(y));
  }
  const auto& d=e.diagnostics();
  std::cout<<"{\"audio_seconds\":600,\"base_samples\":"<<total<<",\"sample_rate\":48000,\"oversampling\":"<<static_cast<int>(p.oversampling)<<",\"passive_and_automation\":"<<automate<<",\"physical_updates\":"<<updates<<",\"nonfinite_outputs\":"<<nonfinite<<",\"solver_failures\":"<<d.convergenceFailures<<",\"nonfinite_events\":"<<d.nonFiniteEvents<<",\"peak_fs\":"<<peak<<",\"render_wall_seconds\":"<<std::chrono::duration<double>(Clock::now()-start).count()<<",\"scope\":\"Offline ten-minute audio-duration processing, not ten-minute real-time browser or physical-dropout measurement\"}\n";
  return nonfinite || d.convergenceFailures || d.nonFiniteEvents ? 5 : 0;
 }
 if(argc>1 && std::string(argv[1])=="warmup") {
  std::cout<<"network,history_base_samples,output_rms_error_fs,output_peak_error_fs,max_cap_voltage_error_v,inductor_current_error_a\n";
  for(int network=0;network<7;++network){
   ParameterState p;p.circuit.engine=EngineType::GummelPoonAC;p.oversampling=OversamplingFactor::X4;
   p.circuit.pickup.enabled=network!=0;p.circuit.pickup.volume=.6;p.circuit.pickup.tone=.5;
   if(network==2){p.circuit.pickup.inductanceH=5;p.circuit.pickup.windingOhms=8000;p.circuit.pickup.parasiticF=150e-12;p.circuit.pickup.volumeOhms=500e3;p.circuit.pickup.toneOhms=500e3;p.circuit.pickup.toneF=22e-9;}
   if(network==3){p.circuit.pickup.inductanceH=4.5;p.circuit.pickup.windingOhms=8000;p.circuit.pickup.parasiticF=120e-12;p.circuit.pickup.volumeOhms=500e3;p.circuit.pickup.toneOhms=500e3;p.circuit.pickup.toneF=22e-9;}
   if(network==4){p.circuit.pickup.windingOhms=1000;p.circuit.pickup.inductanceH=8;}
   if(network==5)p.circuit.pickup.cableF=1000e-12;
   if(network==6){p.circuit.pickup.volume=.1;p.circuit.pickup.tone=0;}
   auto stimulus=[](int i){return .4*(std::sin(i*.0288)+.25*std::sin(i*.0517))*(.6+.4*std::sin(i*.0002));};
   RangemasterEngine reference;if(!reference.prepare(48000,128,p))return 2;
   constexpr int total=96000,window=128;double ref[window];
   for(int i=0;i<total;++i){double y=reference.processSample(stimulus(i));if(i>=total-window)ref[i-total+window]=y;}
   for(int history:{256,512,1024,2048,4096,8192,16384,32768}){
    RangemasterEngine candidate;if(!candidate.prepare(48000,128,p))return 3;double sum=0,peak=0;
    for(int i=total-history;i<total;++i){double y=candidate.processSample(stimulus(i));if(i>=total-window){double e=y-ref[i-total+window];sum+=e*e;peak=std::max(peak,std::abs(e));}}
    auto a=reference.circuit().state(),b=candidate.circuit().state();double cap=0,il=0;
    for(size_t k=0;k<a.numCaps;++k){double e=std::abs(a.vcLast[k]-b.vcLast[k]);if(static_cast<int>(k)==reference.circuit().matrices().inductorIndex)il=e;else cap=std::max(cap,e);}
    std::cout<<network<<","<<history<<","<<std::sqrt(sum/window)<<","<<peak<<","<<cap<<","<<il<<"\n";
   }
  }return 0;
 }
 std::cout<<"fs,os,passive,policy,ns_per_base_sample,us_per_128_block,config_prepare_us,physical_update_us,damping_samples,mean_iterations,nonlinear_evals,failures,engine_bytes,physical_calls,matrix_rebuilds,alternative_matrix_builds,integration_events\n";
 for(double fs:{48000.,96000.})for(auto os:{OversamplingFactor::X4,OversamplingFactor::X8,OversamplingFactor::X16})for(bool passive:{false,true})for(int policy=0;policy<5;++policy){
#ifdef M91_BASELINE
  if(policy!=0 && policy!=4)continue;
#endif
  ParameterState p;p.circuit.engine=EngineType::GummelPoonAC;p.circuit.bypassOhms=47;p.circuit.pickup.enabled=passive;p.circuit.pickup.volume=.6;p.circuit.pickup.tone=.5;p.oversampling=os;
  RangemasterEngine e;auto a=Clock::now();if(!e.prepare(fs,128,p))return 4;
#ifndef M91_BASELINE
  if(!e.setResearchIntegration(1,policy==1||policy==3?20.833333333:0,1))return 4;
#endif
  auto b=Clock::now();
  int count=static_cast<int>(fs*.2),interval=static_cast<int>(fs*.01),updates=0;double update=0;
  auto start=Clock::now();
  for(int i=0;i<count;++i){if(policy!=4 && i && i%interval==0){double target=((i/interval)/10)%2?47:470;p.circuit.bypassOhms=policy>=2?p.circuit.bypassOhms+std::clamp(target-p.circuit.bypassOhms,-30.,30.):target;auto t=Clock::now();if(!e.setParameters(p))return 5;update+=std::chrono::duration<double,std::micro>(Clock::now()-t).count();++updates;}e.processSample(.2*std::sin(i*.03));}
  double ns=std::chrono::duration<double,std::nano>(Clock::now()-start).count()/count;
  const auto& d=e.diagnostics();std::cout<<fs<<","<<static_cast<int>(os)<<","<<passive<<","<<policy<<","<<ns<<","<<ns*128/1000<<","<<std::chrono::duration<double,std::micro>(b-a).count()<<","<<(updates?update/updates:0)<<","<<
#ifdef M91_BASELINE
  0
#else
  e.circuit().dampingSamples()
#endif
  <<","<<d.meanIterations()<<","<<d.totalNonlinearEvals<<","<<d.convergenceFailures<<","<<sizeof(e)<<","<<updates<<","<<e.matrixRebuildCount()<<","<<
#ifdef M91_BASELINE
  0<<","<<0
#else
  e.circuit().alternativeMatrixBuilds()<<","<<e.circuit().integrationEvents()
#endif
  <<"\n";
 }
}
