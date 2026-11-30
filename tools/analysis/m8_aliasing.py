"""M8 exploratory alias audit. Harmonic residual is not claimed as pure aliasing.
Filter candidates are measured offline; production M7.1 filters are retained.
"""
import m8_distortion as audit
from pathlib import Path
import numpy as np,json,time
from scipy.signal import firwin,freqz
ROOT=audit.ROOT;OUT=audit.OUT;audit.EXE=ROOT/'build/m8/rangemaster-render.exe'
rows=[]
import subprocess,tempfile,soundfile as sf
from scipy.signal import resample_poly
references=[]
for freq in [500,3500,5000]:
 for os in [4,8,16]:
  y,fs,d,_=audit.render(.35,freq,os=os);rows.append(dict(frequency=freq,oversampling=os,elapsed_ms=d['elapsed_ms'],latency_samples=d['latency_samples'],**audit.metrics(y,fs,freq)))
filters=[]
for n in [63,95,127,191]:
 h=firwin(n,.5,window=('kaiser',8.6));w,response=freqz(h,worN=131072,fs=96000)
 stop=max(abs(response[w>=28000]));passband=abs(response[w<=20000]);x=np.random.default_rng(8).normal(size=480000)
 start=time.perf_counter();np.convolve(x,h);elapsed=time.perf_counter()-start
 filters.append(dict(taps=n,passband_ripple_db=float(20*np.log10(max(passband)/min(passband))),stopband_worst_db=float(20*np.log10(stop)),decimator_group_delay_base_samples=(n-1)/4,offline_numpy_convolution_ms=elapsed*1000,measurement='96kHz final halfband FIR frequency response; not installed or benchmarked in production DSP'))
# Effective 32x internal reference: 96 kHz base x 16, followed by a
# separate high-rejection offline resampler. Same analytic input volts.
for freq in [500,3500,5000]:
 with tempfile.TemporaryDirectory() as td:
  dst=Path(td)/'reference.wav'
  subprocess.run([str(audit.EXE),'--gen','sine','--freq',str(freq),'--duration','.75','--sample-rate','96000','--amp','1','--engine','gp-ac','--transistor','oc44-02','--oversampling','16','--input-volts','.35','--output',str(dst)],check=True,capture_output=True)
  raw,highfs=sf.read(dst);ref=resample_poly(raw,1,2,window=('kaiser',12.0));r=ref[24000:36000];R=np.fft.rfft(r);fgrid=np.fft.rfftfreq(len(r),1/48000)
  # Correct known filter delay in frequency domain, rather than rounding it.
  R*=np.exp(2j*np.pi*fgrid*(40.6875/2)/48000)
  for os,lat in [(4,37.75),(8,39.875),(16,40.6875)]:
   y,fs,d,_=audit.render(.35,freq,os=os);Y=np.fft.rfft(y[24000:36000]);Y*=np.exp(2j*np.pi*fgrid*lat/48000);band=fgrid<20000
   references.append(dict(freq_hz=freq,oversampling=os,reference_internal_rate=1536000,aligned_audible_difference_db=float(10*np.log10(max(1e-30,np.sum(abs(Y[band]-R[band])**2)/np.sum(abs(R[band])**2)))),interpretation='Includes antialias-filter magnitude/phase, integration-rate effects and aliasing; not an isolated alias-only metric'))
(OUT/'aliasing-exploration.json').write_text(json.dumps(dict(high_rate_reference=references,sine_rows=rows,filter_candidates=filters,decision='Retain M7.1 production filters; no demonstrated end-to-end listening benefit or native CPU qualification for longer candidates. Nonharmonic residual also contains leakage, transient and numerical components.'),indent=2));print('Alias exploration complete')
