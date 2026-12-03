import { applyQualityProfile, QUALITY_PROFILES, QUALITY_PROFILE_VERSION, selectedQualityProfile } from '../state/m105Candidates';
import type { DspSlotConfig, OversamplingFactor, WorkletTelemetry } from '../state/types';

const transitionLabels: Record<string, string> = {
  REQUEST_PENDING: 'Requested',
  PREPARE_CANDIDATE: 'Pending · preparation',
  WARMUP: 'Pending · replay',
  CROSSFADE: 'Pending · crossfade',
  COMMIT: 'Pending · confirmation',
  IDLE: 'Applied',
  REJECTED: 'Rejected',
};

export function DspPerformanceMonitor({ requested, applied, telemetry, onChange }: {
  requested: DspSlotConfig;
  applied: DspSlotConfig;
  telemetry: WorkletTelemetry | null;
  onChange: (config: Partial<DspSlotConfig>) => void;
}) {
  const ms = (value?: number) => value === undefined ? '—' : `${(value / 1000).toFixed(2)} ms`;
  const budget = telemetry?.quantumBudgetUs;
  const p99 = telemetry?.processP99Us;
  const diag = telemetry?.diag;
  const margin = budget && p99 !== undefined ? budget - p99 : undefined;
  return <section className="panel" aria-label="DSP Performance Monitor">
    <h2 className="section-title">DSP Performance Monitor</h2>
    <div className="listening-controls">
      <label>Physical Quality Profile · v{QUALITY_PROFILE_VERSION}
        <select aria-label="Physical Quality Profile" value={selectedQualityProfile(requested)} onChange={e => {
          const key = e.target.value as keyof typeof QUALITY_PROFILES;
          if (key in QUALITY_PROFILES) onChange(applyQualityProfile(requested, key));
        }}>
          <option value="Custom" disabled>Custom</option>
          {Object.entries(QUALITY_PROFILES).map(([name, m]) =>
            <option key={name} value={name}>{name} · T{m.thermal}/J{m.junction}/S{m.storage}</option>)}
        </select>
      </label>
      <label>Oversampling
        <select aria-label="Research oversampling" value={requested.oversampling}
          onChange={e => onChange({ oversampling: Number(e.target.value) as OversamplingFactor })}>
          {[1, 2, 4, 8, 16].map(factor => <option key={factor} value={factor}>{factor}×</option>)}
        </select>
      </label>
      <label>Optimization Policy
        <select value={requested.optimizationPolicy ?? 'exact'}
          onChange={e => onChange({ optimizationPolicy: e.target.value === 'reference' ? 'reference' : 'exact' })}>
          <option value="reference">Reference</option><option value="exact">Exact</option>
        </select>
      </label>
    </div>
    <p>{telemetry ? 'Active' : 'Configured'} · {applied.engine.toUpperCase()} · T{applied.thermal?.model ?? 0}/J{applied.junctions?.model ?? 0}/S{applied.storage?.model ?? 0}
      {' · '}{applied.oversampling}× · {applied.optimizationPolicy ?? 'exact'}{telemetry ? ` · ${telemetry.internalSampleRate / 1000} kHz internal` : ''}</p>
    {telemetry && <>
      <p>Block mean {ms(telemetry.processTimeMeanUs)} · P95 {ms(telemetry.processP95Us)} · P99 {ms(p99)}
        {' · '}Estimated P99 margin {ms(margin)} · Deadline overruns {telemetry.deadlineOverruns}</p>
      <p>Transition {transitionLabels[telemetry.transitionState ?? ''] ?? '—'} · Solver iterations {diag?.meanIterations?.toFixed(2) ?? '—'}
        {' · '}Convergence failures {diag?.convergenceFailures ?? 0} · Nonfinite events {diag?.nonFiniteEvents ?? 0}</p>
      {margin !== undefined && margin < .2 * (budget ?? 0) && <small>Limited measured worklet headroom at this configuration.</small>}
    </>}
  </section>;
}
