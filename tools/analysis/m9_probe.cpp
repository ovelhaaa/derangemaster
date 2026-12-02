#include "dsp/circuit/RangemasterCircuit.h"
#include "dsp/core/RangemasterEngine.h"
#include <iostream>
#include <iomanip>
#include <fstream>
#include <cmath>
#include <chrono>
using namespace rangemaster;
int main(int argc,char**argv){
 std::cout<<std::setprecision(17);
 if(argc>1 && std::string(argv[1])=="linear") {
  // linear load fs volume tone cable stimulus
  PassivePickup g;g.enabled=true;g.volume=std::stod(argv[4]);g.tone=std::stod(argv[5]);g.cableF=std::stod(argv[6]);
  double fs=std::stod(argv[3]);auto m=buildPassivePickupTestMatrices(g,std::stod(argv[2]),fs);if(!m.valid)return 2;
  std::array<double,9>x{};std::string kind=argv[7];
  std::cout<<"t,vin,wiper,il,hot,vtone\n";
  for(int n=0;n<static_cast<int>(fs*.03);n++) {
   double u=kind=="step"?(n>0?.1:0):kind=="impulse"?(n==1?.1:0):.1*std::sin(2*3.141592653589793*1000*n/fs);
   auto read=[&](const double*d,const double*e){double y=e[0]*u;for(size_t j=0;j<m.numCaps;j++)y+=d[j]*x[j];return y;};
   double w=read(m.D_P[6],m.E_P[6]),il=read(m.D_P[8],m.E_P[8]),hot=read(m.D_C[0],m.E_C[0]),tone=read(m.D_C[1],m.E_C[1]);
   std::array<double,9> next{};for(size_t i=0;i<m.numCaps;i++){next[i]=m.B[i][0]*u;for(size_t j=0;j<m.numCaps;j++)next[i]+=m.A[i][j]*x[j];}x=next;
   std::cout<<n/fs<<","<<u<<","<<w<<","<<il<<","<<hot<<","<<tone<<"\n";
  } return 0;
 }
 if(argc>1 && std::string(argv[1])=="bench") {
  std::cout<<"fs,os,passive,ns_per_sample,rebuild_us,mean_iterations,evals,regularizations,backtracking,recovery,failures,circuit_bytes,state_bytes\n";
  for(double fs:{48000.,96000.})for(auto os:{OversamplingFactor::X1,OversamplingFactor::X2,OversamplingFactor::X4,OversamplingFactor::X8,OversamplingFactor::X16})for(bool passive:{false,true}){
   ParameterState p;p.circuit.engine=EngineType::GummelPoonAC;p.circuit.pickup.enabled=passive;p.circuit.pickup.volume=.8;p.circuit.pickup.tone=.7;p.oversampling=os;
   RangemasterEngine e;auto a=std::chrono::steady_clock::now();if(!e.prepare(fs,128,p))return 3;auto b=std::chrono::steady_clock::now();
   for(int i=0;i<48000;i++)e.processSample(.2*std::sin(i*.04));auto c=std::chrono::steady_clock::now();const auto&d=e.diagnostics();
   std::cout<<fs<<","<<static_cast<int>(os)<<","<<passive<<","<<std::chrono::duration<double,std::nano>(c-b).count()/48000<<","<<std::chrono::duration<double,std::micro>(b-a).count()<<","<<d.meanIterations()<<","<<d.totalNonlinearEvals<<","<<d.regularizations<<","<<d.backtrackEvents<<","<<d.recoveryEvents<<","<<d.convergenceFailures<<","<<sizeof(RangemasterCircuit)<<","<<sizeof(CircuitState)<<"\n";
  }return 0;
 }
 if(argc>1 && std::string(argv[1])=="m91-model") {
  const auto& t=getTransistorProfile(static_cast<TransistorId>(std::stoi(argv[2])));const auto& p=t.gummelPoon;
  std::cout<<"Is,betaF,betaR,Nf,Nr,Vt,Vaf,Var,Ikf,Ikr,Ise,Isc,Ne,Nc,Rb,Re,Rc,Ceb,Ccb\n";
  std::cout<<p.Is<<","<<p.betaF<<","<<p.betaR<<","<<p.Nf<<","<<p.Nr<<","<<p.Vt<<","<<p.Vaf<<","<<p.Var<<","<<p.Ikf<<","<<p.Ikr<<","<<p.Ise<<","<<p.Isc<<","<<p.Ne<<","<<p.Nc<<","<<p.Rb<<","<<p.Re<<","<<p.Rc<<","<<t.capacitances.Ceb<<","<<t.capacitances.Ccb<<"\n";return 0;
 }
 if(argc>1 && std::string(argv[1])=="m91-op") {
  CircuitParameters p;p.engine=EngineType::GummelPoonAC;p.transistor=static_cast<TransistorId>(std::stoi(argv[2]));p.bypassOhms=std::stod(argv[3]);p.pickup.enabled=std::stoi(argv[4])!=0;p.pickup.volume=.6;p.pickup.tone=.5;p.C1=std::stod(argv[5]);p.biasTrim=std::stod(argv[6]);
  RangemasterCircuit c;if(!c.prepare(384000,p))return 3;const auto& d=c.dcOperatingPoint();
  std::cout<<"vb,ve,vc,veb,vcb\n"<<d.vb<<","<<d.ve<<","<<d.vc<<","<<d.veb<<","<<d.vcb<<"\n";return 0;
 }
 if(argc>1 && std::string(argv[1])=="m91-audio") {
  std::string stimulus=argv[2];int policy=std::stoi(argv[3]);
  ParameterState p;p.circuit.engine=EngineType::GummelPoonAC;p.circuit.bypassOhms=47;p.oversampling=OversamplingFactor::X8;p.inputVolts=1;p.outputRefVolts=9;
  RangemasterEngine e;if(!e.prepare(48000,128,p)||!e.setResearchIntegration(1,policy%2?20.833333333:0,1))return 3;
  std::cout<<"t,out,r\n";double r=47;
  for(int n=0;n<96000;++n){double t=n/48000.,target=t<.25?47:470;
   if(stimulus=="slow")target=47+423*std::clamp((t-.25)/1.5,0.,1.);
   if(stimulus=="fast")target=47+423*std::clamp((t-.25)/.05,0.,1.);
   if(stimulus=="periodic")target=47+423*(.5+.5*std::sin(2*3.141592653589793*3*t));
   if(n%480==0){double next=policy>=2?r+std::clamp(target-r,-30.,30.):target;if(next!=r){r=next;p.circuit.bypassOhms=r;if(!e.setParameters(p))return 4;}}
   double u=.12*std::sin(2*3.141592653589793*220*t);
   if(stimulus=="chords")u=.07*(std::sin(2*3.141592653589793*220*t)+std::sin(2*3.141592653589793*277.18*t)+std::sin(2*3.141592653589793*329.63*t));
   if(stimulus=="silence")u=0;
   if(stimulus=="di")u=.25*std::exp(-4*std::fmod(t,.35))*(std::sin(2*3.141592653589793*110*t)+.3*std::sin(2*3.141592653589793*330*t));
   std::cout<<t<<","<<e.processSample(u)<<","<<r<<"\n";
  }return 0;
 }
 if(argc>1 && std::string(argv[1])=="m91") {
  // samples theta fs passive amplitude trajectory stimulus
  unsigned length=std::stoul(argv[2]);double theta=std::stod(argv[3]),fs=std::stod(argv[4]);
  CircuitParameters p;p.engine=EngineType::GummelPoonAC;p.bypassOhms=47;
  p.pickup.enabled=std::stoi(argv[5])!=0;p.pickup.volume=.6;p.pickup.tone=.5;
  double amp=std::stod(argv[6]);std::string trajectory=argv[7],stimulus=argv[8];
  if(argc>9)p.gpAblation.enableJunctionCaps=std::stoi(argv[9])!=0;
  RangemasterCircuit c;if(!c.prepare(fs,p)||!c.setEventIntegration(length,theta))return 3;
  std::cout<<"t,out,vc2,ic2,il,vl,r,be,residual,iterations,converged\n";
  for(int n=0;n<static_cast<int>(fs*.04);++n) {
   if(n>=static_cast<int>(fs*.01)) {
    double r=470;
    if(trajectory=="slew")r=std::min(470.,47.+30*(1+static_cast<int>((n-fs*.01)/(fs*.001))));
    if(trajectory=="fixed")r=47;
    if(r!=p.bypassOhms){p.bypassOhms=r;if(!c.updateParameters(p))return 4;}
   }
   double t=n/fs,u=amp*std::sin(2*3.141592653589793*500*t);
   if(stimulus=="silence")u=0;
   if(stimulus=="multitone")u+=amp*.25*std::sin(2*3.141592653589793*713*t);
   if(stimulus=="impulse")u=n==static_cast<int>(fs*.009)?amp:0;
   if(stimulus=="burst" && (t<.008 || t>.014))u=0;
   NodeProbe pr;bool be=c.eventSamplesRemaining()>0;double y=c.processSampleWithProbe(u,pr);
   int k=c.matrices().inductorIndex;
   std::cout<<t<<","<<y<<","<<c.state().vcLast[1]<<","<<c.state().icLast[1]<<","<<(k<0?0:c.state().vcLast[k])<<","<<(k<0?0:c.state().icLast[k])<<","<<p.bypassOhms<<","<<be<<","<<pr.residual<<","<<pr.iterations<<","<<pr.converged<<"\n";
  }return 0;
 }
 if(argc>1 && std::string(argv[1])=="transition") {
  CircuitParameters p;p.engine=EngineType::GummelPoonAC;p.bypassOhms=47;RangemasterCircuit c;if(!c.prepare(384000,p))return 3;
  std::cout<<"t,out,vc2,ic2\n";
  std::string policy=argc>2?argv[2]:"instant";
  for(int n=0;n<15360;n++){if(n>=3840){
   double r=470;
   if(policy=="increments") r=47+423*std::min(1.,(1+(n-3840)/768)/16.);
   if(policy=="adaptive") r=47+423*std::min(1.,(1+(n-3840)/1920)/4.);
   if(policy=="slew") r=std::min(470.,47.+30*(1+(n-3840)/384));
   if(r!=p.bypassOhms){p.bypassOhms=r;if(!c.updateParameters(p))return 4;}
  }double y=c.processSampleVolts(.1*std::sin(2*3.141592653589793*500*n/384000));std::cout<<n/384000.<<","<<y<<","<<c.state().vcLast[1]<<","<<c.state().icLast[1]<<"\n";}return 0;
 }
 CircuitParameters p;p.engine=EngineType::GummelPoonAC;
 std::string mode=argc>1?argv[1]:"legacy";
 bool feedforward=mode=="feedforward"; bool passive=mode=="passive";p.pickup.enabled=passive;
 if(argc>2)p.pickup.volume=std::stod(argv[2]);if(argc>3)p.bypassOhms=std::stod(argv[3]);if(argc>4)p.pickup.cableF=std::stod(argv[4]);if(argc>5)p.C1=std::stod(argv[5]);
 if(argc>9)p.pickup.tone=std::stod(argv[9]);
 if(feedforward)p.Rin=0;
 auto linear=buildPassivePickupTestMatrices(p.pickup,1e6,384000);std::array<double,9> lx{};
 RangemasterCircuit c;if(!c.prepare(384000,p))return 3;
 std::cout<<"t,vin,out,terminal,input_current,il,vc1,ic1,veb,vcb\n";
 double amp=argc>6?std::stod(argv[6]):.35; double freq=argc>7?std::stod(argv[7]):500; double second=argc>8?std::stod(argv[8]):.25;
 for(int n=0;n<76800;n++){
  double u=amp*(std::sin(2*3.141592653589793*freq*n/384000)+second*std::sin(2*3.141592653589793*(freq+213)*n/384000));NodeProbe pr;
  if(mode=="attenuated")u*=applyPotTaper(p.pickup.volume,p.pickup.volumeTaper);
  if(feedforward){double w=linear.E_P[6][0]*u;for(size_t j=0;j<linear.numCaps;j++)w+=linear.D_P[6][j]*lx[j];std::array<double,9>nx{};for(size_t i=0;i<linear.numCaps;i++){nx[i]=linear.B[i][0]*u;for(size_t j=0;j<linear.numCaps;j++)nx[i]+=linear.A[i][j]*lx[j];}lx=nx;u=w;}
  double y=c.processSampleWithProbe(u,pr);
  std::cout<<n/384000.<<","<<u<<","<<y<<","<<pr.inputTerminalVolts<<","<<pr.inputCurrentAmps<<","<<pr.inductorCurrentAmps<<","<<c.state().vcLast[0]<<","<<c.state().icLast[0]<<","<<pr.veb<<","<<pr.vcb<<"\n";
 }
}
