import { expect, test } from '@playwright/test';
import fs from 'node:fs';

test('thermal configuration through the browser Worklet and offline Worker', async ({ page }, info) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore Vite serves these same modules to the application
    const { RangemasterAudioEngine } = await import('/src/audio/AudioEngine.ts');
    // @ts-ignore
    const { prepareThermalRebias } = await import('/src/wasm/rangemasterWasm.ts');
    // @ts-ignore
    const { THERMAL_CANDIDATES, THERMAL_EXPERIMENTS } = await import('/src/state/m101Candidates.ts');
    // @ts-ignore
    const { runOffline } = await import('/src/audio/OfflineWorkerClient.ts');
    const events: any[] = [], rejects: string[] = [], errors: string[] = [], telemetry: any[] = [];
    const engine = new RangemasterAudioEngine({
      onReady() {},
      onTelemetry(t: any) {
        const { scopeInput, scopeOutput, ...values } = t;
        telemetry.push(values);
      },
      onConfigApplied(c: any, s: string, k: string) { events.push({ c, s, k, at: performance.now() }); },
      onParamRejected(reason: string) { rejects.push(reason); },
      onError(error: string) { errors.push(error); },
      onContextState() {}, onPlaybackPos() {},
    });
    const waitFor = async (check: () => boolean) => {
      for (let i = 0; i < 240; ++i) {
        if (check()) return;
        await new Promise(r => setTimeout(r, 50));
      }
      throw Error('Timed out waiting for DSP acknowledgement: '+JSON.stringify({ events, rejects, errors }));
    };
    const base = THERMAL_CANDIDATES[0].config;
    const cold = THERMAL_CANDIDATES[1].config;
    const warm = THERMAL_CANDIDATES[2].config;
    const candidate = THERMAL_CANDIDATES[3].config;
    const changed: any[] = [];
    const apply = async (operation: string, config: any, slot = 'A') => {
      const before = events.length, start = performance.now();
      engine.setConfig(config, slot);
      await waitFor(() => events.length > before);
      const event = events.at(-1);
      const confirmation_ms = event.at - start;
      const startTelemetry = telemetry.length;
      await waitFor(() => telemetry.length > startTelemetry);
      changed.push({ operation, event, confirmation_ms, state: telemetry.at(-1).thermalState });
    };
    const render = async (samples: Float32Array, rate: number, cfg: any) => {
      const exported = await runOffline('export', { samples, sampleRate: rate, options: {
        mode: 'raw', target: 'A', levelMatched: false, matchGain: 1, includeMonitoring: false, monitorMode: 'direct',
        cabinetIrBuffer: null, monitorVolume: .75, inputLabel: 'deterministic qualification tone', slotConfig: cfg,
      } }) as { wavBlob: Blob; manifestJson: string };
      const hash = await crypto.subtle.digest('SHA-256', await exported.wavBlob.arrayBuffer());
      return { manifest: JSON.parse(exported.manifestJson), sha256: Array.from(new Uint8Array(hash)) };
    };
    try {
      await engine.init(base);
      const rate = engine.getContext()!.sampleRate;
      const samples = Float32Array.from({ length: Math.round(rate*.75) }, (_, i) => .9*Math.sin(i*2*Math.PI*500/rate));
      engine.setMonoBuffer(samples, 'thermal qualification tone');
      engine.setMonitorVolume(0);
      engine.play();
      await apply('T1', { ...cold, thermal: { ...cold.thermal, model: 1 } });
      await apply('T2', warm);
      const started = performance.now();
      const resolved = prepareThermalRebias(engine.getOfflineWasm(), warm, warm.thermal, rate);
      const search_ms = performance.now() - started;
      await apply('Rebias', { ...warm, thermal: resolved });
      await apply('A/B cold', cold, 'B');
      await apply('Stored rebias', candidate);
      await apply('Range and oversampling', { ...candidate, rangeNf: 22, oversampling: 8 });
      await apply('Character and pickup', {
        ...candidate, pickup: THERMAL_CANDIDATES[5].config.pickup, bypassOhms: 220,
      });
      const priorRejections = rejects.length;
      engine.setConfig({ ...candidate, thermal: { ...candidate.thermal,
        bias: { ...candidate.thermal.bias, effectiveR2: 35000 } } }, 'A');
      await waitFor(() => rejects.length > priorRejections);
      const afterReject = telemetry.length;
      await waitFor(() => telemetry.length > afterReject);
      const rollback = telemetry.at(-1).thermalState;
      await apply('Restore reference', base);
      const recipe = JSON.parse(JSON.stringify(candidate));
      const [first, second, matchedBias] = await Promise.all([
        render(samples, rate, candidate), render(samples, rate, recipe),
        render(samples, rate, THERMAL_EXPERIMENTS[3].candidates[1].config),
      ]);
      return { changed, rejects, errors, search_ms, rollback, offline: first.manifest,
        matched_bias: matchedBias.manifest.thermal_effective,
        same_render: first.sha256.every((v, i) => v === second.sha256[i]),
        user_agent: navigator.userAgent, rate, callback_deadline_overruns: telemetry.at(-1)?.deadlineOverruns,
        max_callback_us: Math.max(...telemetry.map(t => t.processTimeMaxUs)) };
    } finally {
      engine.dispose();
    }
  });
  fs.writeFileSync(`../artifacts/m101/browser-${info.project.name}.json`, JSON.stringify(result, null, 2)+'\n');
  expect(result.errors).toEqual([]);
  expect(result.rejects).toHaveLength(1);
  expect(result.same_render).toBe(true);
  expect(Math.abs(result.rollback.residualVc)).toBeLessThanOrEqual(1e-6);
  expect(Math.abs(result.matched_bias.residualVc)).toBeLessThanOrEqual(1e-6);
  expect(result.changed.find(c => c.operation === 'Rebias').state.rebiased).toBe(true);
  expect(result.changed.at(-1).state.rebiased).toBe(false);
  expect(result.changed.at(-1).state.appliedK).toBeCloseTo(296.45, 6);
});

test('thermal lab controls are available in Research', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Germanium Thermal Lab' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Start Audio Engine' }).click();
  await expect(page.getByRole('heading', { name: 'Germanium Thermal Lab' })).toBeVisible();
  await page.getByLabel('Thermal Model').selectOption('2');
  await page.getByLabel('Junction Temperature (°C)', { exact: true }).fill('40');
  await page.getByRole('button', { name: 'Apply Thermal Configuration' }).click();
  await expect(page.getByText('40.00 °C', { exact: true }).first()).toBeVisible();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save JSON' }).click();
  const download = await saved;
  const preset = JSON.parse(fs.readFileSync((await download.path())!, 'utf8'));
  expect(preset.version).toBe('M10.1');
  expect(preset.slotA.thermal.temperatureK).toBeCloseTo(313.15, 6);
  await page.getByRole('button', { name: 'Restore Reference', exact: true }).click();
  await expect(page.getByLabel('Thermal Model')).toHaveValue('0');
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'thermal.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(preset)),
  });
  await expect(page.getByLabel('Thermal Model')).toHaveValue('2');
  await expect(page.getByText('40.00 °C', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: /Listening Session/ }).click();
  await page.getByLabel('Listening session').selectOption({ label: 'Germanium Temperature & Bias' });
  await page.getByLabel('Listening candidate').selectOption({ label: 'OC44 #2 · 40 °C Rebiased' });
  await page.getByRole('button', { name: 'Load baseline A / candidate B' }).click();
  await page.getByRole('button', { name: 'Slot B', exact: true }).click();
  await expect(page.getByText('Target Vc', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel('Thermal application status')).toHaveText('Applied');
  await page.getByText('Simulated Thermal Curves', { exact: true }).click();
  await page.getByLabel('Thermal plot').selectOption({ label: 'Thermal Leakage Curves' });
  await expect(page.getByRole('figure').filter({ hasText: 'emitter open' })).toBeVisible();
});
