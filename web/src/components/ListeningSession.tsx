import { M105_LISTENING_SESSIONS } from '../state/m105Candidates';
import { THERMAL_EXPERIMENTS } from '../state/m101Candidates';
import { JUNCTION_EXPERIMENTS } from '../state/m102Candidates';
import { STORAGE_EXPERIMENTS } from '../state/m103Candidates';
import { pickupListening } from '../state/pickups';
import { M8_CANDIDATES } from '../state/m8Candidates';
import { M81_PRESETS } from '../state/m81Candidates';
import React, { useState } from 'react';
import { DspSlotConfig, ENGINE_META, EngineKey, OversamplingFactor } from '../state/types';
import { NOMINAL_DEFAULT_CONFIG } from '../state/presets';
import { TRANSISTOR_CATALOG } from '../state/transistors';
import { DEFAULT_THERMAL } from '../state/thermal';

const base = (): DspSlotConfig => structuredClone({ ...NOMINAL_DEFAULT_CONFIG, engine: 'gp-ac', transistorId: 'oc44-02', oversampling: 8, rangeNf: 4.7, boost: 1 });
const CHARACTER_RATINGS = ['Clicks','Zipper noise','Smoothness','Responsiveness','Transient preservation','Unwanted timbre change','Harshness', 'Metallic character', 'Brightness', 'Dynamics', 'Natural saturation', 'Body', 'Clarity', 'Articulation', 'Compression', 'Pick response', 'Chords', 'Listening fatigue', 'Volume cleanup', 'Sustain', 'Pickup sensitivity', 'Musical usefulness'];
export const LISTENING_SESSIONS: Array<{ title: string; note: string; candidates: Array<{ name: string; config: DspSlotConfig }> }> = [
  { title: 'Distortion Character', note: 'Physical hypotheses A-E; no approved winner. Compare Direct, Cabinet and explicit Aux Amp + Cabinet using the same DI or live input, physical input voltage and RMS match. Use Blind Test for concealed identities.', candidates: M8_CANDIDATES },
  { title: '01 · Engine Selection', note: 'EM/GP nominal comparison. Engine E is an independent experimental comparison.',
    candidates: (['em-dc', 'em-ac', 'gp-dc', 'gp-ac', 'calibrated-oc44'] as EngineKey[]).map(engine => ({ name: ENGINE_META[engine].label, config: { ...base(), engine } })) },
  { title: '02 · Germanium Variation', note: 'GP-AC baseline. AC128 Ceb is absent from the cited datasheet and the nominal linear EB branch is omitted; Ccb is the cited common 100 pF, not an individual extraction.',
    candidates: TRANSISTOR_CATALOG.map(t => ({ name: t.label, config: { ...base(), transistorId: t.id } })) },
  { title: '03 · Range', note: 'Compare both Raw Level and calibrated RMS Match.',
    candidates: [2.2, 4.7, 10, 22, 47].map(rangeNf => ({ name: `${rangeNf} nF`, config: { ...base(), rangeNf } })) },
  { title: '04 · Input Dynamics', note: 'Exploratory V/FS, not universal pickup models. Listen for near-linear, compressed and saturated regions.',
    candidates: [0.05, 0.35, 1.5].map(inputVolts => ({ name: `${inputVolts} V/FS`, config: { ...base(), inputVolts } })) },
  { title: '05 · GP Physical Ablation', note: 'GP parameters held fixed; remove one mechanism at a time.',
    candidates: [{ name: 'Full GP', config: base() }, ...Object.keys(base().gpAblation).map(flag => ({ name: `Without ${flag}`, config: { ...base(), gpAblation: { ...base().gpAblation, [flag]: false } } }))] },
  { title: '06 · Oversampling', note: '73 sample laboratory alignment. Use guitar and extreme multitone/sine stimuli.',
    candidates: ([2, 4, 8, 16] as OversamplingFactor[]).map(oversampling => ({ name: `${oversampling}×`, config: { ...base(), oversampling } })) },
  { title: 'Pickup Loading & Guitar Cleanup', note: 'Experiments A-E: buffered/passive, physical volume versus equal digital attenuation (set Drive manually), pickup, cable and Character. Same excitation approximation and monitoring. Start Raw Level; repeat RMS Match and Blind Test. No musical winner selected.', candidates: pickupListening(base()) },
  { title: 'Continuous Character & Voicing', note: 'Exploratory, not approved. Character: compare 100/220/470 Ω to original. Bias: Sweet Bias. Range/Wide Drive: Midrange and Wide. Monitoring: explicitly compare linear reference and minimum-phase Balanced using the cabinet buttons; monitoring is not hidden in a DSP preset. Use Blind Test, ties and no audible difference.', candidates: [M81_PRESETS[0],M81_PRESETS[2],M81_PRESETS[3],M81_PRESETS[1],M81_PRESETS[4],M81_PRESETS[5], M81_PRESETS[6]] },
  { title: 'Dynamic Controls & Transition Quality', note: 'A: Character on sustained notes. B: Volume cleanup. C: Tone on chords. D: Range/pickup/transistor structural changes. E: original versus Research integrator policy. Set policy manually in Research; use identical input/monitoring. Policies are session-only, not A/B slot presets. Record clicks, zipper noise, responsiveness, attacks, naturalness and ties; no universal artifact-free claim.', candidates: [{name:'Original reference',config:base()},{name:'Same circuit for manual Research comparison',config:base()}] },
  ...THERMAL_EXPERIMENTS,
  ...JUNCTION_EXPERIMENTS,
  ...STORAGE_EXPERIMENTS,
  ...M105_LISTENING_SESSIONS,
  { title: 'Germanium Specimen & Parameter Exploration',
    note: 'Keep the source, input level and monitoring fixed. Compare raw level, RMS match and blind trials. Ties and no perceptible difference are valid observations.',
    candidates: [
      { name: 'OC44 #2 reference', config: base() },
      { name: 'OC44 #1', config: { ...base(), transistorId: 'oc44-01' } },
      { name: 'AC128 #1', config: { ...base(), transistorId: 'ac128-01' } },
      ...(['enableEarlyEffect', 'enableLeakageCurrents', 'enableHighCurrentRolloff', 'enableTerminalResistances'] as const)
        .map((key, i) => ({ name: ['Early disabled', 'Nonideal leakage disabled', 'Rolloff disabled', 'Ideal terminals'][i],
          config: { ...base(), gpAblation: { ...base().gpAblation, [key]: false } } })),
      { name: 'J3 explicit depletion hypothesis', config: { ...base(), junctions: { model: 3, anchor: 2,
        eb: { zeroBiasF: 410e-12, potentialV: .25, grading: 1/3, forwardCoefficient: .5 },
        cb: { zeroBiasF: 10.5e-12, potentialV: .25, grading: 1/3, forwardCoefficient: .5 } } } },
      { name: 'S3 additive storage hypothesis', config: { ...base(), storage: { modelVersion: 1,
        model: 3, hypothesis: 0, tfSeconds: 30e-9, trSeconds: 300e-9 } } },
      { name: 'T2 at 313.15 K', config: { ...base(), thermal: { ...DEFAULT_THERMAL, model: 2, temperatureK: 313.15 } } },
    ] },
];

export const ListeningSession: React.FC<{ context: Record<string, unknown>; onCompare: (a: DspSlotConfig, b: DspSlotConfig) => void }> = ({ onCompare, context }) => {
  const [open, setOpen] = useState(false), [session, setSession] = useState(0), [candidate, setCandidate] = useState(1);
  const [notes, setNotes] = useState(''), [preference, setPreference] = useState('tie');
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [storageError, setStorageError] = useState('');
  const [log, setLog] = useState<unknown[]>(() => { try { return JSON.parse(localStorage.getItem('derangemaster-listening-v1') || '[]'); } catch { return []; } });
  const current = LISTENING_SESSIONS[session];
  const showRatings = current.title.startsWith('M10.5') || ['Distortion Character','Pickup Loading & Guitar Cleanup','Dynamic Controls & Transition Quality'].includes(current.title) ||
    current.title.startsWith('Germanium Junction Dynamics') || current.title.startsWith('Germanium Carrier Storage & Recovery');
  const save = () => {
    const next = [...log, { session: current.title, candidates: [current.candidates[0], current.candidates[candidate]], preference, ...(showRatings ? { ratings } : {}), notes, timestamp: new Date().toISOString(), context: structuredClone(context) }];
    setLog(next);
    try { localStorage.setItem('derangemaster-listening-v1', JSON.stringify(next)); setStorageError(''); }
    catch { setStorageError('Local storage unavailable. Export session JSON to retain these results.'); }
  };
  return <section className="panel">
    <button className="btn" aria-expanded={open} onClick={() => setOpen(o=>!o)}>Listening Session {open ? '−' : '+'}</button>
    {open && <div className="listening-controls">
      {storageError && <p role="alert">{storageError}</p>}
      <p>Use one repeated guitar excerpt, unchanged monitoring and input voltage. Calibrate RMS Match after loading each pair. Save short notes; no winner is required.</p>
      <select aria-label="Listening session" value={session} onChange={e => { setSession(Number(e.target.value)); setCandidate(1); setRatings({}); }}>{LISTENING_SESSIONS.map((s, i) => <option key={s.title} value={i}>{s.title}</option>)}</select>
      <p>{current.note}</p>
      <select aria-label="Listening candidate" value={candidate} onChange={e => { setCandidate(Number(e.target.value)); setRatings({}); }}>{current.candidates.map((c, i) => <option key={c.name} value={i}>{c.name}</option>)}</select>
      <button className="btn" onClick={() => onCompare(current.candidates[0].config, current.candidates[candidate].config)}>Load baseline A / candidate B</button>
      <select aria-label="Listening preference" value={preference} onChange={e => setPreference(e.target.value)}><option value="tie">Tie</option><option value="no-difference">No perceptible difference</option><option value="A">Prefer baseline A</option><option value="B">Prefer candidate B</option><option value="undecided">Undecided / partial session</option></select>
      {showRatings && <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>{CHARACTER_RATINGS.map(name=><label key={name}>{name}<select aria-label={name} value={ratings[name] || ''} onChange={e=>setRatings({...ratings,[name]:e.target.value})}><option value="">Not assessed</option><option>A stronger</option><option>B stronger</option><option>No perceptible difference</option><option>Undecided</option></select></label>)}</div>}
      <textarea aria-label="Listening notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Clarity, dynamics, articulation, treble aggression, body, saturation, pick attack, chords, amplifier interaction…" />
      <button className="btn" onClick={save}>Save locally ({log.length})</button>
      <button className="btn" onClick={() => { const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 'M8-physical-extension-2', entries: log }, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'derangemaster-listening.json'; a.click(); URL.revokeObjectURL(url); }}>Export session JSON</button>
    </div>}
  </section>;
};
