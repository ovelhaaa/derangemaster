import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { DspSlotConfig, WorkletTelemetry } from '../src/state/types';

const modes = ['stationary', 'performance', 'structural', 'research', 'combined'] as const;
const profileNames = ['Classic', 'Physical', 'Extended'] as const;
const detailNames = ['off', 'summary', 'electrical', 'full'] as const;
const acceptance = { clockFactor: .98, p99BudgetFraction: .8, overrunRate: .001, numericalFailures: 0 };

for (const mode of modes) test(`M105 ${mode} AudioWorklet soak`, async ({ page }, info) => {
  const seconds = Number(process.env.M105_SOAK_SECONDS ?? 0);
  const profile = profileNames.find(p => p === process.env.M105_PROFILE) ?? 'Extended';
  const detail = detailNames.find(d => d === process.env.M105_TELEMETRY) ?? 'full';
  const os = process.env.M105_OS === '8' ? 8 : 4;
  const phases = process.env.M105_PHASES === '1';
  const policy = process.env.M105_POLICY === 'reference' ? 'reference' : 'exact';
  const transitionPolicy = process.env.M105_TRANSITION === 'budgeted' ? 'budgeted' : 'fixed';
  const failOnBudget = process.env.M105_REQUIRE_REALTIME === '1';
  test.skip(!seconds || (process.env.M105_MODE !== undefined && process.env.M105_MODE !== mode), 'Opt-in M105 soak');
  test.setTimeout((seconds + 60) * 1000);
  await page.goto('/');
  const evidence = await page.evaluate(async ({ seconds, mode, profile, detail, os, phases, policy, transitionPolicy }) => {
    // @ts-ignore Vite serves the qualification imports from source.
    const { RangemasterAudioEngine } = await import('/src/audio/AudioEngine.ts');
    // @ts-ignore
    const { NOMINAL_DEFAULT_CONFIG } = await import('/src/state/presets.ts');
    // @ts-ignore
    const { PICKUP_PROFILES } = await import('/src/state/pickups.ts');
    // @ts-ignore
    const { applyQualityProfile } = await import('/src/state/m105Candidates.ts');
    // @ts-ignore
    const { BUILD_INFO } = await import('/src/wasm/build-info.ts');
    // @ts-ignore
    const { profileFromCatalog } = await import('/src/state/customTransistor.ts');

    const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
    const errors: string[] = [], applyMs: number[] = [];
    const sweeps: { experiment: string; ms: number; valid: number; heap: number }[] = [];
    const sent = new Map<number, number>();
    let applied = 0, requested = 0;
    let latest: WorkletTelemetry | undefined;
    let failures = 0, nonfinite = 0, exhausted = 0;
    let worker: Worker | undefined;
    const engine = new RangemasterAudioEngine({
      onReady() {}, onContextState() {}, onPlaybackPos() {},
      onError(message: string) { errors.push(message); },
      onParamRejected(message: string) { errors.push(message); },
      onConfigApplied(_config: DspSlotConfig, _slot: 'A' | 'B', _kind: string, _restored?: boolean, id?: number) {
        if (id === undefined || !sent.has(id)) return;
        applied++;
        applyMs.push(performance.now() - sent.get(id)!);
        sent.delete(id);
      },
      onTelemetry(t: WorkletTelemetry) {
        latest = t;
        failures = Math.max(failures, t.diag.convergenceFailures);
        nonfinite = Math.max(nonfinite, t.diag.nonFiniteEvents);
        exhausted = Math.max(exhausted, t.diag.budgetExhaustionEvents);
      },
    });
    const worklet = await (await fetch('/worklet/rangemaster-processor.js')).arrayBuffer();
    const workletSha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', worklet)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    const previous: DspSlotConfig = applyQualityProfile({
      ...NOMINAL_DEFAULT_CONFIG, optimizationPolicy: policy, oversampling: os, rangeNf: 22,
      bypassOhms: 220, pickup: { ...PICKUP_PROFILES[0].config, volume: .6, tone: .6 },
    }, profile);
    try {
      await engine.init(previous);
      const ctx = engine.getContext()!;
      const rate: number = ctx.sampleRate;
      engine.setMonitorVolume(0);
      engine.setMonoBuffer(Float32Array.from({ length: Math.ceil(rate * 8) }, (_, i) => {
        const t = 2 * Math.PI * i / rate;
        return .25 * Math.sin(220 * t) + .07 * Math.sin(330 * t);
      }), 'M105 two-tone');
      engine.play();
      await wait(500);
      engine.setPerformanceInstrumentation(detail, phases);
      engine.setTransitionPolicy(transitionPolicy);
      engine.resetPerformanceMetrics();
      const M = engine.getOfflineWasm()!;
      const ptr = M._malloc(216);
      if (!ptr) throw Error('Catalog allocation failed');
      M._rangemaster_get_catalog_parameters(1, ptr);
      const values = Array.from(new Float64Array(M.HEAPF64.buffer, ptr + 8, 26));
      M._free(ptr);
      const variants = [1, .9].map(factor => profileFromCatalog('oc44-02',
        values.map((v, i) => i === 8 ? factor * v : v), `BetaF × ${factor}`));
      const experiments = ['transfer', 'ac', 'surface', 'pulse', 'pedal'];
      let workerBusy = false, experiment = '', sweepCount = 0;
      if (mode === 'research' || mode === 'combined') {
        worker = new Worker('/src/wasm/transistor-bench-worker.ts', { type: 'module' });
        worker.onmessage = ({ data }) => {
          workerBusy = false;
          if (data.error) errors.push(data.error);
          else sweeps.push({ experiment, ms: data.elapsedMs, heap: data.heapBytes,
            valid: data.series.reduce((n: number, s: { rows: number[][] }) => n + s.rows.filter(row => row[3]).length, 0) });
        };
        worker.onerror = event => { workerBusy = false; errors.push(event.message); };
      }
      const start = performance.now(), audioStart = ctx.currentTime;
      for (let step = 0; step < seconds; ++step) {
        const config = mode === 'structural' || mode === 'combined' ?
          { ...previous, customTransistor: variants[step % 2] } : mode === 'performance' ?
            { ...previous, boost: step % 2 ? .8 : .65, biasTrim: step % 2 ? 1.01 : 1,
              bypassOhms: step % 2 ? 220 : 250, pickup: { ...previous.pickup!, volume: step % 2 ? .5 : .6, tone: step % 2 ? .65 : .6 } } :
            previous;
        if (config !== previous) {
          const now = performance.now();
          const id = engine.setConfig(config, 'A');
          sent.set(id, now);
          requested++;
        }
        if (worker && !workerBusy && step % 2 === 0) {
          experiment = experiments[sweepCount % experiments.length];
          workerBusy = true;
          worker.postMessage({ version: 1, id: ++sweepCount,
            wasmUrl: new URL('/wasm/rangemaster_dsp.wasm', location.href).href,
            configs: [{ label: profile, config }], experiment, terminal: false, fixedVoltage: -4,
            reverseVoltage: 5, loadOhms: 10000, sampleRate: rate, rebias: false,
            pulse: [.34, 100, 1000, 5, 5e-6, 300e-9, 300e-9], pedalAmplitude: .05 });
        }
        await wait(1000);
      }
      const elapsed = (performance.now() - start) / 1000, audio = ctx.currentTime - audioStart;
      if (detail === 'off') {
        engine.setPerformanceInstrumentation('summary', phases);
        await wait(250);
      }
      return { mode, profile, detail, os, policy, transitionPolicy, phases, rate, elapsed, audio, actualFactor: audio / elapsed,
        browser: navigator.userAgent, wasmBuild: BUILD_INFO, workletSha256,
        applyMs, applied, requested, failures, nonfinite, exhausted, sweeps, errors, latest,
        scope: 'Muted output on a headless AudioContext. Deadline overruns estimate callback budget misses.' };
    } finally {
      worker?.terminate();
      engine.dispose();
    }
  }, { seconds, mode, profile, detail, os, phases, policy, transitionPolicy });
  const t = evidence.latest;
  const criteria = {
    duration: evidence.elapsed >= seconds,
    audioClock: evidence.actualFactor >= acceptance.clockFactor,
    p99: Boolean(t?.wholeRunP99Us !== undefined && t.wholeRunP99Us + 100 <= t.quantumBudgetUs * acceptance.p99BudgetFraction),
    overruns: Boolean(t?.callbackCount && t.deadlineOverruns / t.callbackCount <= acceptance.overrunRate),
    numerical: evidence.failures === 0 && evidence.nonfinite === 0 && evidence.exhausted === 0,
    applied: evidence.applied === evidence.requested,
  };
  const qualified = Object.values(criteria).every(Boolean);
  mkdirSync('../artifacts/m105', { recursive: true });
  const suffix = (phases ? 'phases' : 'plain') + (transitionPolicy === 'budgeted' ? '-budgeted' : '');
  writeFileSync(`../artifacts/m105/browser-${info.project.name}-${mode}-${profile}-${os}x-${policy}-${detail}-${suffix}-${seconds}s.json`,
    JSON.stringify({ ...evidence, acceptance, criteria, qualified }, null, 2) + '\n');
  expect(evidence.errors).toEqual([]);
  expect(t?.callbackCount).toBeGreaterThan(0);
  if (failOnBudget) expect(qualified).toBe(true);
});
