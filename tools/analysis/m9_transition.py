"""Independent time-varying resistor reference, SPICE integrates full MNA, not DK."""
import sys,json,subprocess,io
from pathlib import Path
import numpy as np
from m9_validate import find_probe
root=Path(__file__).resolve().parents[2];out=root/'artifacts/m9';net=root/'tests/spice/m9';dt=1/384000
# GP charge factor and leakage implemented as behavioral terminal currents. No native derivatives or DK matrices are used.
gp=""".func If(v) {2.245e-6*(exp(v/(1.067*.0255))-1)}
.func Ir(v) {2.245e-6*(exp(v/(1.080*.0255))-1)}
.func Ibe(v) {If(v)/283.5+94.06e-9*(exp(v/(1.548*.0255))-1)}
.func Ibc(v) {Ir(v)/24.10+344.3e-9*(exp(v/(1.494*.0255))-1)}
.func Icc(a,b) {(1-a/12.40-b/6.863)*2/(1+sqrt(1+4*(If(a)/.05793+Ir(b)/1.012)))*(If(a)-Ir(b))}
Btransport ei ci I={Icc(v(ei,bi),v(ci,bi))}
Bemitter ei bi I={Ibe(v(ei,bi))}
Bcollector ci bi I={Ibc(v(ci,bi))}
Rb base bi 23.60
Re emit ei .6049
Rc coll ci 22.63u
Ceb ei bi 410p
Ccb ci bi 10.5p
"""
text=f"""M9 independent time-varying Character
Vexc src 0 SIN(0 .1 500)
Vcc rail 0 -9
Rin src input 1000
C1 input base 4.7n
R1 base rail 470k
R2 base 0 68k
R3 emit 0 3.9k
Bres emit bypass I={{v(emit,bypass)/(time<{.01-dt:.17g}?47:470)}}
C2 bypass 0 47u
Rpot coll rail 10k
C3 coll output 10n
R4 output 0 1meg
"""+gp+f""".options savecurrents reltol=1e-8 abstol=1e-13 vntol=1e-9
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
tran {dt:.17g} .04 0 {dt/8:.17g}
wrdata transition.dat v(output) v(bypass) @c2[i]
quit
.endc
.end
"""
path=net/'rangemaster-variable-character.cir';path.write_text(text)
spice=str(Path(sys.argv[1]).resolve());work=out/'spice-tmp';
if '--reuse' not in sys.argv:
 r=subprocess.run([spice,'-b',str(path)],cwd=work,capture_output=True,text=True);(out/'transition-spice.log').write_text(r.stdout+r.stderr);assert r.returncode==0,r.stderr
n=np.genfromtxt(io.StringIO(subprocess.check_output([str(find_probe()),'transition'],text=True)),delimiter=',',names=True)
s=np.loadtxt(work/'transition.dat',skiprows=1);ref=np.column_stack([np.interp(n['t'],s[:,0],s[:,i])for i in [1,2,3]]);actual=np.column_stack([n['out'],n['vc2'],n['ic2']]);err=abs(actual-ref)
result=dict(max_output_error_v=float(max(err[:,0])),max_cap_voltage_error_v=float(max(err[:,1])),max_cap_current_error_a=float(max(err[:,2])),scope='GP behavioral terminal currents, native constant junction caps, explicit terminal resistances; time-varying 47 to 470 ohm resistor. SPICE adaptive MNA independent of DK companion history. Safe-exp limiting not exercised at 0.1 V excitation.')
(out/'transition-validation.json').write_text(json.dumps(result,indent=2));np.savetxt(out/'transition-comparison.csv',np.column_stack([n['t'],actual,ref]),delimiter=',',header='time,native_out,native_vc2,native_ic2,spice_out,spice_vc2,spice_ic2');print(result)
# Resolve the fast junction-cap transient explicitly; report rather than conceal ringing.
away=np.abs(n['t']-.01)>.0003
result['max_output_error_away_from_switch_v']=float(max(err[away,0]))
result['scope']+=' Abrupt switching excites trapezoidal ringing; not qualified click-free.'
policies=[]
for policy in ['instant','increments','adaptive','slew']:
 q=np.genfromtxt(io.StringIO(subprocess.check_output([str(find_probe()),'transition',policy],text=True)),delimiter=',',names=True)
 policies.append(dict(policy=policy,max_adjacent_output_step_v=float(max(abs(np.diff(q['out'][3800:]))))))
result['policies']=policies
(out/'transition-validation.json').write_text(json.dumps(result,indent=2))
assert result['max_cap_voltage_error_v']<.002
assert result['max_output_error_away_from_switch_v']<.01
