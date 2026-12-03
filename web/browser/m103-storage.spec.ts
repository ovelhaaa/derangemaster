import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

test('Carrier Storage Lab configures the worklet and renders a WASM burst', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Audio Engine' }).click();
  await expect(page.getByRole('button', { name: 'Suspend Audio' })).toBeVisible();
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const lab = page.getByRole('region', { name: 'Carrier Storage Lab' });
  await lab.getByLabel('Storage Model').selectOption('3');
  await lab.getByLabel('Forward Transit Time').fill('30');
  await lab.getByLabel('Reverse Transit Time').fill('0');
  await lab.getByLabel('Parameter Hypothesis').selectOption('1');
  await lab.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(lab.getByText('Newton Jacobian condition (2-norm)')).toBeVisible({ timeout: 20000 });
  await lab.getByRole('button', { name: 'Simulate 350 mV burst' }).click();
  await expect(lab.getByRole('img', { name: 'Forward charge (pC)', exact: true })).toBeVisible();
  await expect(lab.getByText(/Both junctions were forward biased at/)).toBeVisible();
  await page.getByRole('button', { name: 'Slot B', exact: true }).click();
  await expect(lab.getByLabel('Storage Model')).toHaveValue('0');
  await page.getByRole('button', { name: 'Slot A', exact: true }).click();
  await expect(lab.getByText('Newton Jacobian condition (2-norm)')).toBeVisible({ timeout: 20000 });
  await expect(lab.getByLabel('Storage Model')).toHaveValue('3');
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save JSON' }).click();
  const preset = JSON.parse(readFileSync((await (await saved).path())!, 'utf8'));
  expect(preset.version).toBe('M10.3');
  expect(preset.slotA.storage).toEqual({ modelVersion: 1, model: 3, hypothesis: 1, tfSeconds: 30e-9, trSeconds: 0 });
  await lab.getByRole('button', { name: 'Restore No Diffusion' }).click();
  await expect(lab.getByLabel('Storage Model')).toHaveValue('0');
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'storage.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(preset)),
  });
  await expect(lab.getByText('Newton Jacobian condition (2-norm)')).toBeVisible({ timeout: 20000 });
  await expect(lab.getByLabel('Storage Model')).toHaveValue('3');
  expect(errors).toEqual([]);
});

test('served WASM preserves zero transit time and rolls back invalid v6', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore Vite serves these modules from source.
    const { applyFullConfigToHandle, instantiateRangemasterWasm, verifyWasmBytes } = await import('/src/wasm/rangemasterWasm.ts');
    // @ts-ignore
    const { STORAGE_CANDIDATES } = await import('/src/state/m103Candidates.ts');
    const bytes = await (await fetch('/wasm/rangemaster_dsp.wasm')).arrayBuffer();
    await verifyWasmBytes(bytes);
    const M = await instantiateRangemasterWasm(bytes);
    const config = STORAGE_CANDIDATES[3].config;
    const ptr = M._malloc(1024);
    const out = M._malloc(1024);
    const probe = M._malloc(19 * 8);
    const data = new Float64Array(M.HEAPF64.buffer, ptr, 128);
    const q = () => Array.from(new Float64Array(M.HEAPF64.buffer, probe, 19));
    const render = (storage: typeof config.storage, tryInvalid: boolean) => {
      const h = M._rangemaster_create();
      const applied = applyFullConfigToHandle(M, h, { ...config, storage });
      if (!applied.ok || M._rangemaster_prepare(h, 48000, 128) !== 1) throw Error('Preparation failed');
      let rejected = false, exact = false;
      const renderBlock = (block: number) => {
        for (let i = 0; i < 128; ++i) data[i] = Math.sin((block * 128 + i) * .11) * .9;
        M._rangemaster_process_f64(h, ptr, out, 128);
      };
      for (let n = 0; n < 24; ++n) renderBlock(n);
      if (tryInvalid) {
        M._rangemaster_get_storage_probe(h, probe, 19);
        const before = q();
        rejected = !applyFullConfigToHandle(M, h, { ...config, storage: { ...storage, trSeconds: 1 } }).ok;
        M._rangemaster_get_storage_probe(h, probe, 19);
        exact = before.every((v, i) => v === q()[i]);
      }
      const samples = [];
      for (let n = 24; n < 32; ++n) {
        renderBlock(n);
        samples.push(...new Float64Array(M.HEAPF64.buffer, out, 128));
      }
      M._rangemaster_destroy(h);
      return { rejected, exact, samples };
    };
    const reference = render(undefined, false);
    const zero = render({ ...config.storage, tfSeconds: 0, trSeconds: 0 }, false);
    const enabled = render(config.storage, false);
    const after = render(config.storage, true);
    const match = (a: number[], b: number[]) => a.every((v, i) => v === b[i]);
    return { zeroIdentity: match(reference.samples, zero.samples), differs: !match(reference.samples, enabled.samples),
      rollback: after.rejected && after.exact && match(enabled.samples, after.samples) };
  });
  expect(result).toEqual({ zeroIdentity: true, differs: true, rollback: true });
});

test('served WASM qualifies the requested rate and oversampling matrix', async ({ page }, info) => {
  await page.goto('/');
  const rows = await page.evaluate(async () => {
    // @ts-ignore
    const wasm = await import('/src/wasm/rangemasterWasm.ts');
    // @ts-ignore
    const { STORAGE_CANDIDATES } = await import('/src/state/m103Candidates.ts');
    const binary = await (await fetch('/wasm/rangemaster_dsp.wasm')).arrayBuffer();
    await wasm.verifyWasmBytes(binary);
    const M = await wasm.instantiateRangemasterWasm(binary);
    const input = M._malloc(1024), output = M._malloc(1024), telemetry = M._malloc(256);
    const buffer = new Float64Array(M.HEAPF64.buffer, input, 128);
    const values = new Float64Array(M.HEAPF64.buffer, output, 128);
    const probe = new Float64Array(M.HEAPF64.buffer, telemetry, 19);
    const results = [];
    try {
      for (const junction of [0, 3]) for (const storage of [0, 1, 2, 3])
      for (const rate of [48000, 96000]) for (const os of [4, 8, 16]) {
        const config = { ...STORAGE_CANDIDATES[junction ? 4 : 3].config, oversampling: os, inputVolts: .75,
          storage: { ...STORAGE_CANDIDATES[3].config.storage, model: storage } };
        const handle = M._rangemaster_create();
        try {
          M._rangemaster_set_solver_profile(handle, 0);
          const applied = wasm.applyFullConfigToHandle(M, handle, config);
          if (!applied.ok || M._rangemaster_prepare(handle, rate, 128) !== 1) throw Error(String(applied.error));
          let peak = 0, condition = 0, durationMs = 0;
          for (let block = 0; block < 48; ++block) {
            for (let i = 0; i < buffer.length; ++i) {
              const n = (block*128+i)*48000/rate;
              buffer[i] = .7*Math.sin(.054*n)+.25*Math.sin(.177*n);
            }
            const start = performance.now();
            M._rangemaster_process_f64(handle, input, output, 128);
            durationMs += performance.now()-start;
            peak = Math.max(peak, ...values.map(Math.abs));
            M._rangemaster_get_storage_probe(handle, telemetry, 19);
            condition = Math.max(condition, probe[18]);
          }
          M._rangemaster_get_diagnostics(handle, telemetry);
          const diagnostics = wasm.readDiagnosticsFromPtr(M, telemetry);
          results.push({ junction, storage, rate, os, peak, condition, heap_bytes: M.HEAPU8.byteLength,
            us_per_block: durationMs*1000/48, diagnostics });
        } finally { M._rangemaster_destroy(handle); }
      }
    } finally { [input, output, telemetry].forEach(ptr => M._free(ptr)); }
    return results;
  });
  expect(rows).toHaveLength(48);
  expect(rows.every(row => Number.isFinite(row.condition) && row.peak > 0 &&
    row.diagnostics.convergenceFailures === 0 && row.diagnostics.nonFiniteEvents === 0)).toBeTruthy();
  mkdirSync('../artifacts/m103', { recursive: true });
  writeFileSync(`../artifacts/m103/browser-${info.project.name}.json`, JSON.stringify(rows, null, 2) + '\n');
});
