import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('bench worker, profile editor, DSP confirmation, and self-contained presets', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Audio Engine' }).click();
  await expect(page.getByRole('button', { name: 'Suspend Audio' })).toBeVisible();
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const bench = page.getByRole('region', { name: 'Virtual Germanium Transistor Bench' });
  await bench.getByRole('button', { name: 'Curve Tracer', exact: true }).click();
  await expect(bench.locator('canvas')).toBeVisible();
  await expect(bench.getByRole('button', { name: 'Export curve CSV' })).toBeEnabled();
  await bench.getByRole('button', { name: 'Run sweep' }).click();
  await bench.getByRole('button', { name: 'Cancel sweep' }).click();
  await expect(bench.getByText('Sweep cancelled')).toBeVisible();
  await bench.getByRole('button', { name: 'Run sweep' }).click();
  await expect(bench.getByRole('button', { name: 'Export curve CSV' })).toBeEnabled();
  const curveDownload = page.waitForEvent('download');
  await bench.getByRole('button', { name: 'Export curve CSV' }).click();
  const curve = readFileSync((await (await curveDownload).path())!, 'utf8');
  expect(curve.split('\n').filter(line => line.endsWith(',1')).length).toBeGreaterThan(700);

  await bench.getByRole('button', { name: 'Clone to Custom Profile' }).click();
  await bench.getByLabel('Profile name').fill('Lower Gain Experiment');
  await bench.getByLabel('GP BetaF (1)', { exact: true }).fill('150');
  await bench.getByLabel('Ise (nA)', { exact: true }).fill('80');
  await bench.getByRole('button', { name: 'Save profile' }).click();
  await expect(bench.getByText('Profile saved locally')).toBeVisible();
  await bench.getByRole('button', { name: 'Use in Rangemaster · A' }).click();
  await expect(bench.getByText('DSP confirmed · slot A')).toBeVisible({ timeout: 20000 });
  const profileDownload = page.waitForEvent('download');
  await bench.getByRole('button', { name: 'Export profile' }).click();
  const profile = JSON.parse(readFileSync((await (await profileDownload).path())!, 'utf8'));
  expect(profile.parameters[8]).toBe(150);
  expect(profile.parameterProvenance[8].classification).toBe('User-defined');
  await bench.getByLabel('Vaf (V)', { exact: true }).fill('0');
  await expect(bench.getByRole('button', { name: 'Use in Rangemaster · A' })).toBeDisabled();
  await bench.getByLabel('Vaf (V)', { exact: true }).fill('6.863');
  await expect(bench.getByRole('button', { name: 'Use in Rangemaster · A' })).toBeEnabled();

  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save JSON' }).click();
  const preset = JSON.parse(readFileSync((await (await saved).path())!, 'utf8'));
  expect(preset.version).toBe('M10.4');
  expect(preset.slotA.customTransistor.parameters[8]).toBe(150);
  await page.getByRole('button', { name: 'Slot B', exact: true }).click();
  await page.getByRole('button', { name: 'Slot A', exact: true }).click();

  await bench.getByRole('button', { name: 'Measurements', exact: true }).click();
  await bench.getByLabel('Import measured CSV or JSON').setInputFiles({
    name: 'measurement.csv', mimeType: 'text/csv',
    buffer: Buffer.from('{"schemaVersion":1,"experiment":"transfer","metric":"Ic","xUnit":"V","yUnit":"µA","conditions":"Intrinsic Vcb=-4 V at T0"}\nx,y\n0.1,80\n0.13,200'),
  });
  await expect(bench.getByText('Intrinsic Vcb=-4 V at T0')).toBeVisible();
  await expect(bench.getByRole('button', { name: 'Export original' })).toBeEnabled();
  await page.locator('input[accept=".json,application/json"]').first().setInputFiles({
    name: 'preset.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(preset)),
  });
  await expect(page.getByText(/confirmed DSP slot A/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(bench.getByLabel('Specimen').locator('option').filter({ hasText: 'Lower Gain Experiment' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('WASM clone preserves render exactly and rejects invalid profile atomically', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore Vite serves these modules from source.
    const { applyFullConfigToHandle, instantiateRangemasterWasm } = await import('/src/wasm/rangemasterWasm.ts');
    // @ts-ignore Vite serves these modules from source.
    const { NOMINAL_DEFAULT_CONFIG } = await import('/src/state/presets.ts');
    // @ts-ignore Vite serves these modules from source.
    const { profileFromCatalog } = await import('/src/state/customTransistor.ts');
    const bytes = await (await fetch('/wasm/rangemaster_dsp.wasm')).arrayBuffer();
    const M = await instantiateRangemasterWasm(bytes);
    const stock = M._rangemaster_create(), clone = M._rangemaster_create();
    const ptr = M._malloc(3072);
    try {
      M._rangemaster_get_catalog_parameters(1, ptr);
      const values = Array.from(new Float64Array(M.HEAPF64.buffer, ptr + 8, 26));
      const p = profileFromCatalog('oc44-02', values);
      const c = { ...NOMINAL_DEFAULT_CONFIG, customTransistor: p };
      const applied = applyFullConfigToHandle(M, stock, NOMINAL_DEFAULT_CONFIG).ok &&
        applyFullConfigToHandle(M, clone, c).ok &&
        M._rangemaster_prepare(stock, 48000, 128) === 1 && M._rangemaster_prepare(clone, 48000, 128) === 1;
      const data = new Float64Array(M.HEAPF64.buffer, ptr, 384);
      for (let i = 0; i < 128; i++) data[i] = .2 * Math.sin(i * .11);
      function difference() {
        M._rangemaster_process_f64(stock, ptr, ptr + 1024, 128);
        M._rangemaster_process_f64(clone, ptr, ptr + 2048, 128);
        return Math.max(...data.slice(128, 256).map((x, i) => Math.abs(x - data[256 + i])));
      }
      const identical = difference() === 0;
      const invalid = { ...p, parameters: [...values] };
      invalid.parameters[13] = 0;
      const rejected = !applyFullConfigToHandle(M, clone, { ...c, customTransistor: invalid }).ok;
      const rollback = difference() === 0;
      const os = [stock, clone].every(h => M._rangemaster_set_oversampling(h, 4) === 1);
      return { applied, identical, rejected, rollback, oversampling: os && difference() === 0 };
    } finally {
      M._rangemaster_destroy(stock); M._rangemaster_destroy(clone); M._free(ptr);
    }
  });
  expect(result).toEqual({ applied: true, identical: true, rejected: true, rollback: true, oversampling: true });
});

test('pulse and circuit comparison return valid WASM data', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const bench = page.getByRole('region', { name: 'Virtual Germanium Transistor Bench' });
  async function exportRows() {
    await expect(bench.getByRole('button', { name: 'Export curve CSV' })).toBeEnabled({ timeout: 30000 });
    const exported = page.waitForEvent('download');
    await bench.getByRole('button', { name: 'Export curve CSV' }).click();
    return readFileSync((await (await exported).path())!, 'utf8').split('\n');
  }
  await bench.getByRole('button', { name: 'Pulse & Recovery', exact: true }).click();
  const pulse = await exportRows();
  expect(pulse.filter(line => line.endsWith(',1')).length).toBe(4 * 4096);
  expect(pulse.some(line => line.includes('S3 · recovery') && !line.includes('unresolved'))).toBe(true);
  await bench.getByRole('button', { name: 'Compare', exact: true }).click();
  await bench.getByRole('combobox', { name: 'Experiment', exact: true }).selectOption('pedal');
  const response = await exportRows();
  expect(response.filter(line => line.endsWith(',1')).length).toBeGreaterThan(16);
});

test('AC Delta exports finite differences between specimens at different bias points', async ({ page }) => {
  test.setTimeout(30000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const bench = page.getByRole('region', { name: 'Virtual Germanium Transistor Bench' });
  await bench.getByLabel('Specimen').selectOption('oc44-02');
  await bench.getByRole('button', { name: 'Compare', exact: true }).click();
  await bench.getByRole('combobox', { name: 'Experiment', exact: true }).selectOption('ac');
  await bench.getByRole('checkbox', { name: 'OC44 #1', exact: true }).check();
  const readDownload = async (label: string) => {
    const pending = page.waitForEvent('download');
    await expect(bench.getByRole('button', { name: label })).toBeEnabled({ timeout: 10000 });
    await bench.getByRole('button', { name: label }).click();
    return readFileSync((await (await pending).path())!, 'utf8');
  };
  const sweep = JSON.parse(await readDownload('Export sweep JSON'));
  expect(sweep.series).toHaveLength(2);
  const [reference, comparison] = sweep.series;
  expect(reference.displayLabel.split('Veb = ')[1]).not.toBe(comparison.displayLabel.split('Veb = ')[1]);
  expect(reference.specimenId).not.toBe(comparison.specimenId);
  expect(reference.seriesId).not.toBe(comparison.seriesId);
  expect(reference.conditionId).toBe(comparison.conditionId);

  const value = (row: number[]) => Math.hypot(row[30], row[31]);
  for (const mode of ['signed', 'absolute', 'relative']) {
    await bench.getByLabel('Delta').selectOption(mode);
    const rows = (await readDownload('Export curve CSV')).trim().split(/\r?\n/).slice(1);
    expect(rows).toHaveLength(201);
    let nonzero = 0;
    rows.forEach((row, i) => {
      const [, x, y, valid] = row.split(',');
      expect(valid).toBe('1');
      expect(Number(x)).toBe(reference.rows[i][0]);
      const ref = value(reference.rows[i]);
      const diff = value(comparison.rows[i]) - ref;
      const expected = mode === 'signed' ? diff : mode === 'absolute' ? Math.abs(diff) : 100 * diff / Math.abs(ref);
      expect(Number.isFinite(Number(y))).toBe(true);
      expect(Number(y)).toBeCloseTo(expected, 9);
      nonzero += Number(y) !== 0 ? 1 : 0;
    });
    expect(nonzero).toBeGreaterThan(0);
  }
});

test('AC128 capacitance absence, known zero and a positive custom value survive export', async ({ page }) => {
  test.setTimeout(45000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Audio Engine' }).click();
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const bench = page.getByRole('region', { name: 'Virtual Germanium Transistor Bench' });
  await bench.getByLabel('Specimen').selectOption('ac128-01');
  await bench.getByRole('button', { name: 'Clone to Custom Profile' }).click();
  const capacitance = bench.getByLabel('Ceb (pF)', { exact: true });
  const exportProfile = async () => {
    const pending = page.waitForEvent('download');
    await bench.getByRole('button', { name: 'Export profile' }).click();
    return JSON.parse(readFileSync((await (await pending).path())!, 'utf8'));
  };
  const absent = await exportProfile();
  expect(absent.parameters[24]).toBeNull();
  expect(absent.parameterProvenance[24].classification).toBe('Unknown');
  await capacitance.fill('0');
  const zero = await exportProfile();
  expect(zero.parameters[24]).toBe(0);
  expect(zero.parameterProvenance[24].classification).toBe('User-defined');
  await capacitance.fill('95');
  await bench.getByRole('button', { name: 'Compare', exact: true }).click();
  await bench.getByLabel('Depletion').selectOption('3');
  await expect(bench.getByRole('button', { name: 'Load selected in A' })).toBeEnabled({ timeout: 10000 });
  await bench.getByRole('button', { name: 'Load selected in A' }).click();
  await expect(bench.getByText('DSP confirmed · slot A')).toBeVisible({ timeout: 15000 });
  const comparison = page.getByRole('region', { name: 'A/B Comparison Controls' });
  await comparison.getByRole('button', { name: 'Info', exact: true }).click();
  await expect(comparison.getByText(/Ceb = 95 pF/)).toBeVisible();
  const saved = await exportProfile();
  expect(saved.parameters[24]).toBeCloseTo(95e-12, 20);
  expect(saved.hypotheses.junctions.model).toBe(3);
  expect(saved.hypotheses.junctions.eb.zeroBiasF).toBeCloseTo(95e-12, 20);
  await bench.getByRole('button', { name: 'Parameters', exact: true }).click();
  await bench.getByLabel('Import profile').setInputFiles({
    name: 'ac128-custom.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)),
  });
  await expect(capacitance).toHaveValue('95');
  await bench.getByRole('button', { name: 'Save profile' }).click();
  await expect(bench.getByText('Profile saved locally')).toBeVisible();
  await bench.getByRole('button', { name: 'Delete profile' }).click();
  await bench.getByRole('button', { name: 'Restore last deleted' }).click();
  const restored = await exportProfile();
  expect(restored).toEqual(saved);
});
