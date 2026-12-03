import React, { useEffect, useState } from 'react';
import { BlindSessionEntry, DspSlotConfig, SlotId } from '../state/types';

interface BlindComparisonPanelProps {
  busy: boolean;
  levelMethod: string;
  open: boolean;
  slotA: DspSlotConfig;
  slotB: DspSlotConfig;
  dryActive: boolean;
  onSelectActualSlot: (slot: SlotId) => void;
  onToggleDry: () => void;
  onLockChange: (locked: boolean) => void;
}

export const BlindComparisonPanel: React.FC<BlindComparisonPanelProps> = ({
  busy,
  levelMethod,
  open,
  slotA,
  slotB,
  dryActive,
  onSelectActualSlot,
  onToggleDry,
  onLockChange,
}) => {
  const [trial, setTrial] = useState(1);
  const [xIsA, setXIsA] = useState(() => Math.random() >= 0.5);
  const [activeBlind, setActiveBlind] = useState<'X' | 'Y'>('X');
  const [revealed, setRevealed] = useState(false);
  const [notes, setNotes] = useState('');
  const [log, setLog] = useState<BlindSessionEntry[]>([]);
  const [mode, setMode] = useState<'blind' | 'abx'>('blind');
  const [abxOrder, setAbxOrder] = useState<Array<SlotId | 'X'>>(['X']);
  const [abxLog, setAbxLog] = useState<Array<{
    trial: number; answer: SlotId; correctSlot: SlotId; correct: boolean;
    slotAConfig: DspSlotConfig; slotBConfig: DspSlotConfig; order: Array<SlotId | 'X'>;
    levelMethod: string; notes: string; timestampIso: string;
  }>>([]);
  const lastAbx = abxLog.at(-1);

  useEffect(() => { if (open) { onSelectActualSlot(xIsA ? 'A' : 'B'); setOrder(['X']); } }, [open]);
  useEffect(() => { onLockChange(open && !revealed); }, [open, revealed, onLockChange]);
  const [order, setOrder] = useState<Array<'X' | 'Y'>>([]);
  if (!open) return null;

  const chooseBlind = (choice: 'X' | 'Y') => {
    setActiveBlind(choice);
    setOrder(prev => [...prev, choice]);
    const target: SlotId = choice === 'X' ? (xIsA ? 'A' : 'B') : (xIsA ? 'B' : 'A');
    onSelectActualSlot(target);
    onLockChange(true);
  };

  const recordDecision = (pref: 'X' | 'Y' | 'tie') => {
    const entry: BlindSessionEntry = {
      trial,
      preferred: pref,
      revealedX: xIsA ? 'A' : 'B',
      revealedY: xIsA ? 'B' : 'A',
      slotAConfig: structuredClone(slotA),
      slotBConfig: structuredClone(slotB),
      presentationOrder: order,
      levelMethod,
      notes,
      timestampIso: new Date().toISOString(),
    };
    setLog((prev) => [...prev, entry]);
    setRevealed(true);
    onLockChange(false);
  };

  const listenAbx = (label: SlotId | 'X') => {
    setAbxOrder(previous => [...previous, label]);
    onSelectActualSlot(label === 'X' ? (xIsA ? 'A' : 'B') : label);
    onLockChange(true);
  };

  const answerAbx = (answer: SlotId) => {
    const correctSlot = xIsA ? 'A' : 'B';
    setAbxLog(previous => [...previous, {
      trial, answer, correctSlot, correct: answer === correctSlot, order: abxOrder,
      slotAConfig: structuredClone(slotA), slotBConfig: structuredClone(slotB),
      levelMethod, notes, timestampIso: new Date().toISOString(),
    }]);
    setRevealed(true);
    onLockChange(false);
  };

  const nextTrial = () => {
    const nextXIsA = Math.random() >= 0.5;
    setXIsA(nextXIsA);
    setTrial((t) => t + 1);
    setRevealed(false);
    setNotes(''); setOrder(['X']); setAbxOrder(['X']);
    setActiveBlind('X');
    onSelectActualSlot(nextXIsA ? 'A' : 'B');
    onLockChange(true);
  };

  const exportResults = () => {
    const result = mode === 'abx' ? {
      session: 'DERangeMaster ABX', attempts: abxLog.length, correct: abxLog.filter(entry => entry.correct).length, trials: abxLog,
    } : { session: 'DERangeMaster Blind A/B', trials: log };
    const blob = new Blob([JSON.stringify(result, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `derangemaster_blind_session_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="panel-dark" style={{ border: '1px solid #E88132', marginTop: '10px' }}>
      <div className="section-header">
        <span className="section-title" style={{ color: '#E88132' }}>
          {mode === 'abx' ? 'ABX' : 'Blind A/B'} Listening Trial #{trial}
        </span>
        <div style={{ display: 'flex', gap: '6px' }}>
          <select aria-label="Blind comparison format" value={mode} onChange={e => {
            setMode(e.target.value === 'abx' ? 'abx' : 'blind');
            nextTrial();
          }}>
            <option value="blind">Blind A/B</option>
            <option value="abx">ABX</option>
          </select>
          <button className="btn btn-sm" onClick={exportResults} disabled={(mode === 'abx' ? abxLog.length : log.length) === 0 || !revealed}>
            Export Session ({mode === 'abx' ? abxLog.length : log.length})
          </button>
          <button className="btn btn-sm" onClick={nextTrial}>
            New Randomized Trial
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
        {mode === 'abx' ? (['A', 'B', 'X'] as const).map(label =>
          <button key={label} className={`btn ${!dryActive && abxOrder.at(-1) === label ? 'btn-active' : ''}`}
            disabled={busy} onClick={() => listenAbx(label)}>Listen {label}</button>) : <>
        <button
          className={`btn ${!dryActive && activeBlind === 'X' ? 'btn-active' : ''}`}
          onClick={() => chooseBlind('X')}
        >
          Listen Candidate X
        </button>
        <button
          className={`btn ${!dryActive && activeBlind === 'Y' ? 'btn-active' : ''}`}
          onClick={() => chooseBlind('Y')}
        >
          Listen Candidate Y
        </button></>}
        <button className={`btn ${dryActive ? 'btn-active' : ''}`} onClick={onToggleDry}>
          Dry Reference
        </button>
        <input
          type="text"
          placeholder="Listening notes (attack, compression, brightness)..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          style={{ flex: 1, minWidth: '220px' }}
        />
      </div>

      {!revealed ? (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          {busy && <span role="status">Preparing candidate…</span>}
          {mode === 'abx' ? <>
            <button className="btn btn-sm" disabled={busy || dryActive} onClick={() => answerAbx('A')}>X is A</button>
            <button className="btn btn-sm" disabled={busy || dryActive} onClick={() => answerAbx('B')}>X is B</button>
          </> : <>
          <span style={{ color: '#92948E', fontSize: '12px' }}>Lock decision &amp; reveal</span>
          <button className="btn btn-accent btn-sm" disabled={busy || dryActive} onClick={() => recordDecision('X')}>Prefer X</button>
          <button className="btn btn-accent btn-sm" disabled={busy || dryActive} onClick={() => recordDecision('Y')}>Prefer Y</button>
          <button className="btn btn-sm" disabled={busy || dryActive} onClick={() => recordDecision('tie')}>No Preference / Tie</button>
          </>}
        </div>
      ) : mode === 'abx' && lastAbx ? (
        <p>Trial result · X was {lastAbx.correctSlot} · {lastAbx.correct ? 'Correct' : 'Incorrect'}
          {' · '}{abxLog.filter(entry => entry.correct).length} correct in {abxLog.length} attempts</p>
      ) : (
        <div className="notice-bar mono" style={{ color: '#E9E7DF' }}>
          Revealed: <strong>X = Slot {xIsA ? 'A' : 'B'}</strong> ({(xIsA ? slotA : slotB).engine} / {(xIsA ? slotA : slotB).transistorId}) &nbsp;|&nbsp;{' '}
          <strong>Y = Slot {xIsA ? 'B' : 'A'}</strong> ({(xIsA ? slotB : slotA).engine} / {(xIsA ? slotB : slotA).transistorId})
        </div>
      )}
    </div>
  );
};
