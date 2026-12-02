"""Independent DC GP reference for catalog/bias extremes; not transient qualification."""
import argparse,csv,io,json,subprocess
from pathlib import Path
import numpy as np
from m91_validate import default_probe
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts/m91';NET=ROOT/'tests/spice/m91/dc'
ap=argparse.ArgumentParser();ap.add_argument('--ngspice',required=True);ap.add_argument('--probe',default=default_probe());args=ap.parse_args()
NET.mkdir(parents=True,exist_ok=True);work=ROOT/'build/m91-dc';work.mkdir(exist_ok=True)
rows=[];models={};logs=[]
for transistor in [0,1,4]:
 model={k:float(v)for k,v in next(csv.DictReader(io.StringIO(subprocess.check_output([args.probe,'m91-model',str(transistor)],text=True)))).items()}
 models[str(transistor)]=model
 g=model
 gp=f'''.func If(v) {{{g['Is']}*(exp(v/({g['Nf']}*{g['Vt']}))-1)}}
.func Ir(v) {{{g['Is']}*(exp(v/({g['Nr']}*{g['Vt']}))-1)}}
.func Ibe(v) {{If(v)/{g['betaF']}+{g['Ise']}*(exp(v/({g['Ne']}*{g['Vt']}))-1)}}
.func Ibc(v) {{Ir(v)/{g['betaR']}+{g['Isc']}*(exp(v/({g['Nc']}*{g['Vt']}))-1)}}
.func Icc(a,b) {{(1-a/{g['Var']}-b/{g['Vaf']})*2/(1+sqrt(1+4*(If(a)/{g['Ikf']}+Ir(b)/{g['Ikr']})))*(If(a)-Ir(b))}}
Btransport ei ci I={{Icc(v(ei,bi),v(ci,bi))}}
Bemitter ei bi I={{Ibe(v(ei,bi))}}
Bcollector ci bi I={{Ibc(v(ci,bi))}}
'''
 for name,a,b in [('Rb','base','bi'),('Re','emit','ei'),('Rc','coll','ci')]:
  gp+=f'{name} {a} {b} {g[name]}\n' if g[name]>0 else f'V{name} {a} {b} 0\n'
 if g['Ceb']>0:gp+=f"Ceb ei bi {g['Ceb']}\n"
 if g['Ccb']>0:gp+=f"Ccb ci bi {g['Ccb']}\n"
 cases=[(r,s,c,1.)for r in [0,47,220,470]for s in [0,1]for c in [4.7e-9,22e-9]]+[(47,0,4.7e-9,b)for b in [.8,1.2]]
 for resistance,passive,cap,bias in cases:
  tag=f't{transistor}-r{resistance}-p{passive}-c{cap}-b{bias}'
  base=(ROOT/'tests/spice/m9/passive-guitar-rangemaster-gp.cir').read_text()
  if not passive:base=base[:base.index('Rp src')]+'Rin src input 1000\n'+base[base.index('Vcc rail'):]
  base=base[:base.index('.func')].replace('SIN(0 .1 500)','0').replace('C1 input base 4.7n',f'C1 input base {cap}').replace('R2 base 0 68k',f'R2 base 0 {68000*bias}')
  base=base.replace('Rbypass emit bypass 47',f'Rbypass emit bypass {resistance}' if resistance else 'Vbypass emit bypass 0')
  net=base+gp+'''.options reltol=1e-9 abstol=1e-13 vntol=1e-10
.control
set wr_singlescale
set wr_vecnames
set numdgt=17
op
wrdata dc.dat v(base) v(emit) v(coll) v(ei,bi) v(ci,bi)
quit
.endc
.end
'''
  path=NET/(tag+'.cir');path.write_text(net)
  run=subprocess.run([args.ngspice,'-b',str(path)],cwd=work,capture_output=True,text=True,timeout=60);run.check_returncode();logs.append(tag+'\n'+run.stdout+run.stderr)
  reference=np.atleast_2d(np.loadtxt(work/'dc.dat',skiprows=1))[0,1:]
  native=np.genfromtxt(io.StringIO(subprocess.check_output([args.probe,'m91-op',str(transistor),str(resistance),str(passive),str(cap),str(bias)],text=True)),delimiter=',',names=True)
  actual=np.array([float(native[k])for k in ['vb','ve','vc','veb','vcb']]);error=actual-reference
  rows.append(dict(case=tag,transistor=transistor,bypass_ohms=resistance,passive=passive,range_f=cap,bias_trim=bias,native_volts=actual.tolist(),spice_volts=reference.tolist(),error_volts=error.tolist()))
  print(tag,float(max(abs(error))),flush=True)
(OUT/'dc-model-catalog.json').write_text(json.dumps(models,indent=2))
(OUT/'dc-bias-spice.log').write_text('\n'.join(logs))
(OUT/'dc-bias-validation.json').write_text(json.dumps(dict(scope='Independent behavioral GP DC operating points only; coefficient catalog exported from native profiles, no native equations/Jacobians/DK recurrence used in reference. Exact zero resistances represented by ideal zero-volt constraints. Does not qualify AC128 missing junction capacitances or switching transients.',columns=['vb','ve','vc','veb','vcb'],results=rows),indent=2))
assert all(max(abs(np.array(r['error_volts'])))<1e-4 for r in rows)
