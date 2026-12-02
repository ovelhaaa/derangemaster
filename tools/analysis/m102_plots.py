"""Render laboratory figures from the retained M10.2 measurements."""
import json
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'artifacts/m102'
OUT = ROOT / 'web/public/research/m102'
OUT.mkdir(parents=True, exist_ok=True)
ORANGE, COAL = '#bd4c12', '#202020'
plt.rcParams.update({'axes.spines.top': False, 'axes.spines.right': False, 'font.size': 9,
                     'figure.facecolor': '#f8f4ec', 'axes.facecolor': '#f8f4ec'})

trace = np.genfromtxt(DATA / 'circuit-1-j3-native.csv.gz', names=True, delimiter=',')
base = np.genfromtxt(DATA / 'circuit-0-j0-native.csv.gz', names=True, delimiter=',')
characterization = json.loads((DATA / 'characterization.json').read_text())
fig, axes = plt.subplots(2, 2, figsize=(9.6, 5), layout='constrained')
window = (trace['t'] >= .0005) & (trace['t'] <= .0035)
axes[0,0].plot(trace['veb'][window], 1e12*trace['qeb'][window], color=ORANGE)
axes[0,0].set(title='Emitter-base charge trajectory · J3', xlabel='Veb (V)', ylabel='Qeb (pC)')
ms = 1e3*trace['t']
axes[0,1].plot(ms, 1e6*trace['ib'], color=COAL, label='Conductive B')
axes[0,1].plot(ms, 1e6*(trace['ieb']+trace['icb']), color=ORANGE, label='Displacement B')
axes[0,1].set(title='Base-current decomposition · J3', xlabel='Time (ms)', ylabel='Current (µA)', xlim=(0, 5))
axes[0,1].legend(frameon=False)
axes[1,0].plot(ms, 1e3*(trace['out']-base['out']), color=ORANGE)
axes[1,0].set(title='J3 − J0 · matched burst fixture', xlabel='Time (ms)', ylabel='Output difference (mV)')
for source, label, color in [(0,'Legacy',COAL), (1,'Single Coil',ORANGE), (2,'Humbucker','#276865')]:
    rows = [row for row in characterization['small_signal'] if row['source'] == source]
    axes[1,1].semilogx([row['frequency'] for row in rows],
        [row['models'][1]['gain_db']-row['models'][0]['gain_db'] for row in rows],
        marker='.', color=color, label=label)
axes[1,1].set(title='J3 − J0 · small-signal gain', xlabel='Frequency (Hz)', ylabel='Gain difference (dB)')
axes[1,1].legend(frameon=False)
for ax in axes.flat:
    ax.grid(alpha=.22)
fig.savefig(OUT / 'circuit-diagnostics.png', dpi=130)

fig, axes = plt.subplots(1, 2, figsize=(9.6, 3), layout='constrained')
for harmonic, label, color in [(0,'J0',COAL), (1,'J1','#276865'), (2,'J2','#62548f'), (3,'J3',ORANGE)]:
    row = next(row for row in characterization['harmonics'] if row['frequency'] == 1000 and row['amp_v'] == .35)
    values = row['models'][harmonic]['harmonics_dbfs']
    axes[0].plot(np.arange(1, len(values)+1), values, '.-', color=color, label=label)
axes[0].set(title='Harmonics · 1 kHz, 350 mV', xlabel='Harmonic order', ylabel='Level (dBFS at 9 V reference)')
axes[0].legend(frameon=False)
for i, suffix in enumerate(['ceb_pf', 'ccb_pf']):
    for j, law in enumerate([0, 1]):
        rows = characterization['dynamics'][:3]
        values = [row['models'][law][suffix] for row in rows]
        low, high = np.array(values).T
        midpoint = (low+high)*.5
        axes[1].errorbar(np.arange(len(rows))+(i*2+j-1.5)*.09, midpoint,
            yerr=(high-low)*.5, marker='.', ls='none', capsize=2,
            color=[COAL, ORANGE, '#62548f', '#276865'][i*2+j],
            label=f'{"EB" if i == 0 else "CB"} · J{3*law}')
axes[1].set(title='Differential C · modeled operating cases', ylabel='Capacitance (pF)', yscale='log',
            xticks=[0, 1, 2], xticklabels=['10 °C\nLegacy', '23.3 °C\nSingle Coil', '40 °C\nHumbucker'])
axes[1].legend(frameon=False, ncols=2)
for ax in axes:
    ax.grid(alpha=.22)
fig.savefig(OUT / 'harmonics-and-temperature.png', dpi=130)
