import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

test('M104 passive J3/S3 playback with parallel bench and custom profile changes', async ({ page }, info) => {
  const seconds = Number(process.env.M104_SOAK_SECONDS ?? 0);
  const withSweeps = process.env.M104_SOAK_CONTROL !== '1';
  test.skip(seconds <= 0, 'Set M104_SOAK_SECONDS for a real-time worklet run');
  test.setTimeout((seconds + 50) * 1000);
  await page.goto('/');
  const result = await page.evaluate(async ({ seconds, withSweeps }) => {
    // @ts-ignore Vite qualification import.
    const { RangemasterAudioEngine } = await import('/src/audio/AudioEngine.ts');
    // @ts-ignore
    const { NOMINAL_DEFAULT_CONFIG } = await import('/src/state/presets.ts');
    // @ts-ignore
    const { DEFAULT_PICKUP } = await import('/src/state/pickups.ts');
    // @ts-ignore
    const { profileFromCatalog } = await import('/src/state/customTransistor.ts');
    const errors: string[] = [];
    const records: Array<{ os: number; mean: number; max: number; overruns: number; failures: number; nonfinite: number; rms: number }> = [];
    const sweeps: Array<{ ms: number; heap: number }> = [];
    const applicationLatencies: number[] = [];
    let requested = 0, applied = 0, pendingAt = 0, id = 0;
    let worker: Worker | undefined;
    const e = new RangemasterAudioEngine({
      onReady() {}, onContextState() {}, onPlaybackPos() {},
      onError(x: string) { errors.push(x); }, onParamRejected(x: string) { errors.push(x); },
      onConfigApplied() {
        applied++;
        if (pendingAt) { applicationLatencies.push(performance.now() - pendingAt); pendingAt = 0; }
      },
      onTelemetry(t: import('../src/state/types').WorkletTelemetry) {
        records.push({ os: t.internalSampleRate / t.sampleRate, mean: t.processTimeMeanUs,
          max: t.processTimeMaxUs, overruns: t.deadlineOverruns, failures: t.diag.convergenceFailures,
          nonfinite: t.diag.nonFiniteEvents, rms: t.circuitRms ?? 0 });
      },
    });
    const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
    const c = { ...NOMINAL_DEFAULT_CONFIG, oversampling: 4, pickup: { ...DEFAULT_PICKUP, enabled: true, volume: .6 },
      junctions: { model: 3, anchor: 2, eb: { zeroBiasF: 410e-12, potentialV: .25, grading: 1/3, forwardCoefficient: .5 },
        cb: { zeroBiasF: 10.5e-12, potentialV: .25, grading: 1/3, forwardCoefficient: .5 } },
      storage: { modelVersion: 1, model: 3, hypothesis: 0, tfSeconds: 30e-9, trSeconds: 300e-9 },
    };
    try {
      await e.init(c);
      const ctx = e.getContext()!;
      const rate = ctx.sampleRate;
      e.setMonitorVolume(0);
      e.setMonoBuffer(Float32Array.from({ length: Math.ceil(rate * (seconds + 8)) },
        (_, i) => .25 * Math.sin(2 * Math.PI * 220 * i / rate) + .07 * Math.sin(2 * Math.PI * 330 * i / rate)), 'M104 two-tone');
      e.play();
      await wait(400);
      const M = e.getOfflineWasm()!;
      const ptr = M._malloc(216);
      M._rangemaster_get_catalog_parameters(1, ptr);
      const values = Array.from(new Float64Array(M.HEAPF64.buffer, ptr + 8, 26));
      M._free(ptr);
      const profile = profileFromCatalog('oc44-02', values, 'M104 benchmark');
      if (withSweeps) {
        worker = new Worker('/src/wasm/transistor-bench-worker.ts', { type: 'module' });
        worker.onmessage = ({ data }) => {
          if (data.error) errors.push(data.error);
          else sweeps.push({ ms: data.elapsedMs, heap: data.heapBytes });
        };
        worker.onerror = ev => errors.push(ev.message || 'Bench worker failed');
      }
      const start = performance.now(), audioStart = ctx.currentTime;
      for (let i = 0; i < seconds; i++) {
        const p = { ...profile, parameters: profile.parameters.map((v: number, index: number) => index === 8 ? v * (i % 2 ? .9 : 1) : v) };
        const config = { ...c, oversampling: i < seconds / 2 ? 4 : 8, customTransistor: p };
        pendingAt = performance.now();
        requested++;
        e.setConfig(config, 'A');
        worker?.postMessage({ version: 1, id: ++id, wasmUrl: new URL('/wasm/rangemaster_dsp.wasm', location.href).href,
          configs: [{ label: p.name, config }], experiment: 'surface',
          terminal: true, fixedVoltage: -4, reverseVoltage: 5, loadOhms: 10000, sampleRate: rate, rebias: false, pulse: [] });
        await wait(1000);
      }
      const active = records.filter(t => t.rms > 1e-6);
      const byOs = [4, 8].map(os => {
        const rows = active.filter(t => t.os === os);
        return { os, telemetryFrames: rows.length, maxCumulativeMeanUs: Math.max(0, ...rows.map(t => t.mean)),
          maxCallbackUs: Math.max(0, ...rows.map(t => t.max)), maxReportedOverruns: Math.max(0, ...rows.map(t => t.overruns)),
          maxFailures: Math.max(0, ...rows.map(t => t.failures)), maxNonfinite: Math.max(0, ...rows.map(t => t.nonfinite)) };
      });
      return { rate, elapsedMs: performance.now() - start, audioSeconds: ctx.currentTime - audioStart,
        requested, applied, applicationLatencies, sweeps, byOs, errors, scope: 'AudioWorklet telemetry with muted monitoring; no physical dropout measurement.' };
    } finally {
      worker?.terminate();
      e.dispose();
    }
  }, { seconds, withSweeps });
  mkdirSync('../artifacts/m104', { recursive: true });
  writeFileSync(`../artifacts/m104/soak-${info.project.name}${withSweeps ? '' : '-control'}.json`, JSON.stringify(result, null, 2) + '\n');
  expect(result.errors).toEqual([]);
  expect(result.audioSeconds).toBeGreaterThan(seconds * .8);
  if (withSweeps) expect(result.sweeps.length).toBeGreaterThan(seconds * .8);
  expect(result.byOs.every(t => t.telemetryFrames > 0 && !t.maxFailures && !t.maxNonfinite)).toBe(true);
});
