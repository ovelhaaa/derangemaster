"""Independent ngspice + analytic source qualification. Never substitutes SPICE BJT for GP."""
import argparse,io,json,subprocess,csv
from pathlib import Path
import numpy as np
from scipy.interpolate import interp1d
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'artifacts/m9'; OUT.mkdir(parents=True,exist_ok=True)
NET=ROOT/'tests/spice/m9'; NET.mkdir(parents=True,exist_ok=True)
def find_probe():
 for name in ['build/m8/m9-probe.exe','build/m8/m9-probe','build/m9-probe.exe','build/m9-probe','build-rel/m9-probe','build/Release/m9-probe.exe']:
  if (ROOT/name).is_file():return ROOT/name
 raise FileNotFoundError('Build the m9-probe CMake target first')
def run(exe,*args):return subprocess.check_output([str(exe),*map(str,args)],cwd=ROOT,text=True)
def native(exe,*args):return np.genfromtxt(io.StringIO(run(exe,*args)),delimiter=',',names=True)
def reference(f,load,volume,tone,cable):
 s=2j*np.pi*np.asarray(f);a=(10**(2*(volume-1))-.01)/.99 if volume>0 else 0
 ru=(1-a)*250e3;rd=a*250e3
 ztone=tone*250e3+1/(s*47e-9);zw=1/(1/load+s*cable+(1/rd if rd>0 else 1e300))
 yh=s*100e-12+1/ztone+1/(ru+zw)
 h=1/(1+(5800+s*2.2)*yh)*zw/(ru+zw)
 return h

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--ngspice',required=True);ap.add_argument('--probe',default=None);args=ap.parse_args()
 spice=Path(args.ngspice).resolve();exe=Path(args.probe).resolve() if args.probe else find_probe();version=run(spice,'--version');(OUT/'ngspice-version.txt').write_text(version)
 rows=[];fs=384000;dt=1/fs
 for load in [10000,22000,47000,100000,250000,500000,1000000]:
  for volume,tone,cable in [(1,1,0),(.6,.5,470e-12),(.2,0,1000e-12)]:
   a=(10**(2*(volume-1))-.01)/.99;ru=(1-a)*250e3;rd=a*250e3
   name=f'load-{load}-v{volume}-t{tone}-c{cable*1e12:g}'
   # No artificial leakage resistors. Exact endpoint wires are zero-volt sources.
   net=f"M9 passive pickup independent reference {name}\nVexc src 0 AC 1 PWL(0 0 {dt:.17g} .1)\nRp src coil 5800\nLp coil hot 2.2\nCp hot 0 100p\n"
   net+=(f'Rupper hot wiper {ru:.17g}\n' if ru>0 else 'Vupper hot wiper 0\n')+f'Rlower wiper 0 {rd:.17g}\n'
   net+=(f'Rtone hot tc {tone*250e3:.17g}\n' if tone>0 else 'Vtone hot tc 0\n')+'Ctone tc 0 47n\n'
   if cable:net+=f'Ccable wiper 0 {cable:.17g}\n'
   net+=f'Rload wiper 0 {load}\n.control\nset wr_singlescale\nset wr_vecnames\nset numdgt=17\nac dec 40 20 20000\nwrdata ac.dat v(wiper)\ntran {dt:.17g} .03 0 {dt/8:.17g}\nwrdata tran.dat v(wiper) i(Lp) v(hot) v(tc)\nquit\n.endc\n.end\n'
   path=NET/(name+'.cir');path.write_text(net)
   work=OUT/'spice-tmp';work.mkdir(exist_ok=True)
   log=subprocess.run([str(spice),'-b',str(path)],cwd=work,capture_output=True,text=True)
   (OUT/(name+'.log')).write_text(log.stdout+log.stderr)
   if log.returncode:raise RuntimeError(log.stderr)
   ac=np.loadtxt(work/'ac.dat',skiprows=1);h=ac[:,1]+1j*ac[:,2];href=reference(ac[:,0],load,volume,tone,cable)
   n=native(exe,'linear',load,fs,volume,tone,cable,'step');tr=np.loadtxt(work/'tran.dat',skiprows=1)
   interp=np.column_stack([np.interp(n['t'],tr[:,0],tr[:,i]) for i in range(1,5)])
   outputs=np.column_stack([n['wiper'],n['il'],n['hot'],n['vtone']]);errors=np.max(abs(outputs-interp),axis=0)
   np.savetxt(OUT/(name+'-ac.csv'),np.column_stack([ac[:,0],h.real,h.imag,href.real,href.imag]),delimiter=',',header='hz,spice_re,spice_im,analytic_re,analytic_im')
   if load==47000:
    np.savetxt(OUT/(name+'-step.csv'),np.column_stack([n['t'],outputs,interp]),delimiter=',',header='time,native_wiper,native_il,native_hot,native_tone,spice_wiper,spice_il,spice_hot,spice_tone')
   avg=lambda a:.5*(a[1:]+a[:-1])
   va,ha,ta,ia,ua=map(avg,[n['wiper'],n['hot'],n['vtone'],n['il'],n['vin']])
   power=5800*ia**2+va**2/load+va**2/rd
   if ru>0:power+=(ha-va)**2/ru
   if tone>0:power+=(ha-ta)**2/(tone*250e3)
   supplied=np.sum(ua*ia)*dt;dissipated=np.sum(power)*dt
   energy=.5*2.2*n['il']**2+.5*100e-12*n['hot']**2+.5*47e-9*n['vtone']**2+.5*cable*n['wiper']**2
   rows.append(dict(load_ohms=load,volume=volume,tone=tone,cable_pf=cable*1e12,max_ac_complex_error=float(max(abs(h-href))),max_step_errors=errors.tolist(),peak_energy_j=float(max(energy)),energy_balance_error_j=float(supplied-dissipated-energy[-1]+energy[0]),resonance_hz=float(ac[np.argmax(abs(h)),0])))
   assert abs(supplied-dissipated-energy[-1]+energy[0])<1e-12,(name,'passive energy')
   assert max(abs(h-href))<1e-9,(name,'AC mismatch')
   assert max(errors[[0,2,3]])<.002,(name,errors)
   assert errors[1]<2e-7,(name,errors)
 (OUT/'spice-validation.json').write_text(json.dumps(dict(version=version,cases=rows,scope='21 linear source configurations; SPICE adaptive transient versus native trapezoidal; GP transistor is excluded, not equated.'),indent=2))
 print('SPICE cases',len(rows),'max AC',max(r['max_ac_complex_error'] for r in rows),'max step V',max(max(r['max_step_errors'][i] for i in [0,2,3]) for r in rows))
if __name__=='__main__':main()
