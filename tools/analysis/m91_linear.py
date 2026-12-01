"""Independent exact matrix-exponential fixtures: no native DK equations reused."""
import json
from pathlib import Path
import numpy as np
from scipy.linalg import expm

OUT = Path(__file__).resolve().parents[2] / 'artifacts/m91'
OUT.mkdir(exist_ok=True)
fs = 384000.
h = 1/fs
rows = []


def system(name, changed):
    r = 470 if changed else 47
    if name == 'RC':
        return np.array([[-1/(r*1e-9)]]), np.array([1/(r*1e-9)]), np.array([1e-9])
    if name == 'RL':
        return np.array([[-r/.01]]), np.array([1/.01]), np.array([.01])
    if name == 'multiple-time-constants':
        return np.diag([-1/(r*1e-9), -1/(r*47e-6)]), np.array([1/(r*1e-9), 1/(r*47e-6)]), np.array([1e-9,47e-6])
    resistance = (100000 if name == 'RLC-low-Q' else 5800) + r
    return np.array([[0, 1/470e-12], [-1/2.2, -resistance/2.2]]), np.array([0,1/2.2]), np.array([470e-12,2.2])


for name in ['RC','RL','RLC-low-Q','RLC-high-Q','multiple-time-constants']:
    for phase in [0, np.pi/2, np.pi, 3*np.pi/2]:
        for frequency in [500, 12000]:
            for length, theta in [(0,.5),(1,1),(2,1),(4,1),(8,1),(16,1),(8,.55)]:
                a,b,energy = system(name,False)
                size=len(b)
                x=np.zeros(size); ref=x.copy()
                exact=[]; recurrences=[]
                for changed in [False,True]:
                    a,b,_=system(name,changed)
                    # Augmented continuous sine/cos oscillator; exact forcing integral.
                    aug=np.zeros((size+2,size+2));aug[:size,:size]=a;aug[:size,size]=b
                    omega=2*np.pi*frequency
                    aug[size,size+1]=omega;aug[size+1,size]=-omega
                    exact.append(expm(aug*h))
                    modes=[]
                    for t in [.5,theta]:
                        inv=np.linalg.inv(np.eye(size)-h*t*a)
                        modes.append((inv@(np.eye(size)+h*(1-t)*a),inv@(h*b),t))
                    recurrences.append(modes)
                err=[]; energies=[]; reference_energies=[]; near=[]
                for n in range(1536):
                    changed=n>=768
                    event=changed and n-768<length
                    mat,forcing,t=recurrences[int(changed)][int(event)]
                    u0=np.sin(2*np.pi*frequency*n*h+phase)
                    u1=np.sin(2*np.pi*frequency*(n+1)*h+phase)
                    ref=(exact[int(changed)]@np.r_[ref,u0,np.cos(2*np.pi*frequency*n*h+phase)])[:size]
                    x=mat@x+forcing*((1-t)*u0+t*u1)
                    if changed:
                        err.append(x-ref)
                        energies.append(.5*np.sum(energy*(x*x-ref*ref)))
                        reference_energies.append(.5*np.sum(energy*ref*ref))
                        if n<800:near.append(x-ref)
                err=np.array(err)
                rows.append(dict(fixture=name,phase=float(phase),frequency=frequency,length=length,theta=theta,max_state_error=np.max(abs(err),axis=0).tolist(),rms_state_error=np.sqrt(np.mean(err*err,axis=0)).tolist(),event_max_state_error=np.max(np.abs(near),axis=0).tolist(),max_stored_energy_error_j=float(max(abs(np.array(energies)))),max_reference_stored_energy_j=float(max(reference_energies)),relative_storage_energy_error=float(max(abs(np.array(energies)))/max(1e-30,max(reference_energies)))))
(OUT/'linear-fixtures.json').write_text(json.dumps(dict(reference='Exact matrix exponential with continuous sine forcing; R changes at an aligned step boundary. State units RC volts, RL amperes, RLC volts/amperes. Energy weights are physical storage values. No transistor or native matrices.',fs=fs,results=rows),indent=2))
print(len(rows),'independent linear fixtures')
