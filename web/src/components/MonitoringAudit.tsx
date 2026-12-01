import { convolutionSelfTest } from '../audio/ConvolutionSelfTest';
import { useEffect, useState } from 'react';
import { RangemasterAudioEngine } from '../audio/AudioEngine';
import { DEFAULT_MONITORING, MonitoringSettings, StageLevel } from '../audio/MonitoringGraph';

export function MonitoringAudit({ engine, ready }: { engine: RangemasterAudioEngine | null; ready: boolean }) {
  const [selfTest, setSelfTest] = useState('Not tested');
  const [settings, setSettings] = useState<MonitoringSettings>(() => engine?.getMonitoringSettings() ?? { ...DEFAULT_MONITORING });
  const [levels, setLevels] = useState<Record<string, StageLevel>>({});
  const [status, setStatus] = useState<ReturnType<RangemasterAudioEngine['getCabinetStatus']> | null>(null);
  useEffect(() => { setSettings(engine?.getMonitoringSettings() ?? { ...DEFAULT_MONITORING }); }, [engine, ready]);
  useEffect(() => { if (!ready) return; const timer = setInterval(() => {
    setSettings(engine?.getMonitoringSettings() ?? { ...DEFAULT_MONITORING });
    setLevels(engine?.getStageLevels() || {}); setStatus(engine?.getCabinetStatus() || null);
  }, 150); return () => clearInterval(timer); }, [engine, ready]);
  function update(patch: Partial<MonitoringSettings>) { const next = { ...(engine?.getMonitoringSettings() ?? settings), ...patch }; engine?.setMonitoringSettings(next); setSettings(next); }
  return <section className="panel" aria-label="Monitoring audit">
    <h2 className="section-title">Monitoring qualification</h2>
    <button className="btn" onClick={()=>engine?.resetMonitoringMeters()}>Reset peak holds</button>
    <p>Overload windows are sampled observations, not distinct clipping events. Above 1 FS indicates destination risk; Aux Amp input outside ±1 is WaveShaper overload.</p>
    {(['open','balanced','dark'] as const).map(kind=><button key={kind} disabled={!ready} className="btn" onClick={()=>engine?.selectCabinet(kind)}>Synthetic {kind} minimum-phase</button>)}
    <button className="btn" disabled={!ready} onClick={async()=>{ const ctx=engine?.getContext();if(!ctx)return;setSelfTest('Testing...');try{setSelfTest(await convolutionSelfTest(ctx));}catch(e){setSelfTest(String(e));} }}>Convolution self-test</button><p role="status">{selfTest}</p>
    <p>Aux Amp: empirical asymmetric tanh, 2× browser oversampling. WaveShaper clamps inputs outside ±1. No hidden limiter.</p>
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
      {(['ampDrive', 'ampOutput', 'cabinetLevel'] as const).map((key, i) => <label key={key}>{['Amp Drive', 'Amp Output', 'Cabinet Level'][i]}
        <input aria-label={['Amp Drive', 'Amp Output', 'Cabinet Level'][i]} type="number" min="0" max="16" step="0.05" value={settings[key]} onChange={e => update({ [key]: Math.max(0, Math.min(16, Number(e.target.value))) })} />
      </label>)}
      <label><input type="checkbox" checked={settings.cabinetBypassed} onChange={e => update({ cabinetBypassed: e.target.checked })} />Cabinet bypass (On/Off)</label>
      <label><input type="checkbox" checked={settings.compensate} onChange={e => update({ compensate: e.target.checked })} />Static IR energy compensation (max 16×)</label>
    </div>
    <button disabled={!ready} className="btn" onClick={() => engine?.selectCabinet('synthetic')}>Synthetic reference cabinet</button>
    <button disabled={!ready} className="btn" onClick={() => engine?.selectCabinet('neutral')}>Remove IR / Neutral diagnostic</button>
    <p style={{ overflowWrap: 'anywhere' }}>{status?.name || 'Start audio to inspect IR'} · {status?.active ? 'Convolution ON' : 'Convolution bypassed'}</p>
    {status?.error && <p role="alert">IR load failed; previous IR retained: {status.error}</p>}
    {status?.channels && <p>{status.channels} ch · {status.sampleRate} Hz (decoded) · {((status.duration || 0) * 1000).toFixed(2)} ms · peak {status.peak?.toFixed(5)} · applied cabinet gain {((status.active ? settings.cabinetLevel * (settings.compensate ? status.compensationGain || 1 : 1) : 1)).toFixed(3)} · normalize=false</p>}
    <svg viewBox="0 0 500 90" width="500" style={{ maxWidth: '100%' }} role="img" aria-label="IR frequency response, 80 Hz to 10 kHz, minus 60 to plus 12 dB">
      <path d="M 0 15 H 500 M 0 90 H 500" stroke="#777" />
      <polyline fill="none" stroke="#E88132" strokeWidth="2" points={status?.response.map((p, i) => `${i * 500 / 7},${Math.max(0, Math.min(90, (12 - p.db) * 90 / 72))}`).join(' ')} />
    </svg>
    <p className="mono">{status?.response.map(p=>`${p.hz} Hz: ${p.db.toFixed(1)} dB`).join(' · ')}</p>
    <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>{Object.entries(levels).map(([name, v]) => <div key={name} style={{ color: v.over ? '#ff6050' : undefined }}>
      <strong>{name}</strong><br />{v.peak > 0 ? (20 * Math.log10(v.peak)).toFixed(1) : '−∞'} dBFS pk · RMS {v.rms.toFixed(4)} {v.over && 'OVER FS'} · Hold {(v.peakHold === undefined ? 'Not measured' : v.peakHold.toFixed(3))} FS · Windows {v.overloadWindows ?? 'Not measured'} {v.overloadLatched && 'OVERLOAD LATCHED'}
    </div>)}</div>
    <p>Meters report maximum channel peak/RMS in recent windows; they do not certify absence of brief overloads. Circuit Output + Match includes Output Trim and Level Match. Input Calibration remains V/FS; Circuit Output is controlled by Output Trim.</p>
  </section>;
}
