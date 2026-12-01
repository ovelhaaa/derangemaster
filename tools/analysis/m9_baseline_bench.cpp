#include "dsp/core/RangemasterEngine.h"
#include <iostream>
#include <chrono>
#include <cmath>
using namespace rangemaster;
int main(){std::cout<<"fs,os,repeat,ns_per_sample\n";for(double fs:{48000.,96000.})for(auto os:{OversamplingFactor::X1,OversamplingFactor::X2,OversamplingFactor::X4,OversamplingFactor::X8,OversamplingFactor::X16})for(int rep=0;rep<5;rep++){ParameterState p;p.circuit.engine=EngineType::GummelPoonAC;p.oversampling=os;RangemasterEngine e;if(!e.prepare(fs,128,p))return 1;for(int i=0;i<1000;i++)e.processSample(.2*std::sin(i*.04));auto a=std::chrono::steady_clock::now();for(int i=0;i<48000;i++)e.processSample(.2*std::sin(i*.04));auto b=std::chrono::steady_clock::now();std::cout<<fs<<","<<static_cast<int>(os)<<","<<rep<<","<<std::chrono::duration<double,std::nano>(b-a).count()/48000<<"\n";}}
