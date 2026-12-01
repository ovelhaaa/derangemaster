"""Full passive-source + behavioral GP independent transient fixture."""
import ast,sys,json,subprocess,io
from pathlib import Path
import numpy as np
from m9_validate import find_probe
root=Path(__file__).resolve().parents[2];out=root/'artifacts/m9';net=root/'tests/spice/m9';dt=1/384000
module=ast.parse((root/'tools/analysis/m9_transition.py').read_text());gp=next(ast.literal_eval(n.value)for n in module.body if isinstance(n,ast.Assign)and any(isinstance(t,ast.Name)and t.id=='gp'for t in n.targets))
a=(10**(2*(.6-1))-.01)/.99
text=f"""M9 passive guitar coupled to behavioral GP-AC
Vexc src 0 SIN(0 .1 500)
Rp src coil 5800
Lp coil hot 2.2
Cp hot 0 100p
Rupper hot input {(1-a)*250000:.17g}
Rlower input 0 {a*250000:.17g}
Rtone hot tc 125k
Ctone tc 0 47n
Ccable input 0 470p
Vcc rail 0 -9
C1 input base 4.7n
R1 base rail 470k
R2 base 0 68k
R3 emit 0 3.9k
Rbypass emit bypass 47
C2 bypass 0 47u
Rpot coll rail 10k
C3 coll output 10n
R4 output 0 1meg
"""+gp+f""".options savecurrents reltol=1e-8 abstol=1e-13 vntol=1e-9
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
tran {dt:.17g} .02 0 {dt/8:.17g}
wrdata coupled.dat v(output) v(input) @c1[i] i(Lp)
quit
.endc
.end
"""
path=net/'passive-guitar-rangemaster-gp.cir';path.write_text(text)
work=out/'spice-tmp';spice=str(Path(sys.argv[1]).resolve());
if '--reuse' not in sys.argv:
 r=subprocess.run([spice,'-b',str(path)],cwd=work,capture_output=True,text=True);(out/'coupled-spice.log').write_text(r.stdout+r.stderr);assert r.returncode==0
n=np.genfromtxt(io.StringIO(subprocess.check_output([str(find_probe()),'passive','.6','47','470e-12','4.7e-9','.1','500','0','.5'],text=True)),delimiter=',',names=True);n=n[n['t']<=.02]
s=np.loadtxt(work/'coupled.dat',skiprows=1);ref=np.column_stack([np.interp(n['t'],s[:,0],s[:,i])for i in [1,2,3,4]]);actual=np.column_stack([n['out'],n['terminal'],n['input_current'],n['il']]);err=np.max(abs(actual-ref),axis=0)
result=dict(max_output_error_v=float(err[0]),max_terminal_error_v=float(err[1]),max_pedal_current_error_a=float(err[2]),max_inductor_current_error_a=float(err[3]),scope='One SC profile, volume .6 log, tone .5, cable470pF, GP-AC OC44-02 bypass47 ohm, 0.1V single500Hz, 384kHz versus adaptive SPICE. Behavioral GP currents independent of DK/native derivatives; safe-exp limiting not exercised. Not a universal SPICE BJT equivalence.')
(out/'coupled-spice.json').write_text(json.dumps(result,indent=2));import gzip
with gzip.open(out/'coupled-spice-comparison.csv.gz','wt')as f:np.savetxt(f,np.column_stack([n['t'],actual,ref]),delimiter=',',header='time,native_out,native_terminal,native_input_current,native_il,spice_out,spice_terminal,spice_input_current,spice_il')
print(result);assert err[0]<.02 and err[1]<.002 and max(err[2:])<1e-6
