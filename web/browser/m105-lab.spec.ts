import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('physical profiles keep oversampling and policy independent in exported presets', async ({ page }) => {
  test.setTimeout(45000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Audio Engine' }).click();
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const panel = page.getByRole('region', { name: 'DSP Performance Monitor' });
  await panel.getByLabel('Research oversampling').selectOption('2');
  await panel.getByLabel('Optimization Policy').selectOption('reference');
  await panel.getByLabel('Physical Quality Profile', { exact: true }).selectOption('Extended');
  await expect(panel.getByText(/T2\/J3\/S3.*2×.*reference/)).toBeVisible({ timeout: 15000 });
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save JSON' }).click();
  const preset = JSON.parse(readFileSync((await (await saved).path())!, 'utf8'));
  expect(preset.version).toBe('M10.5');
  expect(preset.qualityProfiles).toMatchObject({ version: 1, slotA: 'Extended' });
  expect(preset.slotA).toMatchObject({ oversampling: 2, optimizationPolicy: 'reference',
    thermal: { model: 2 }, junctions: { model: 3 }, storage: { model: 3 } });
  await panel.getByLabel('Physical Quality Profile', { exact: true }).selectOption('Classic');
  await expect(panel.getByText(/T0\/J0\/S0.*2×.*reference/)).toBeVisible({ timeout: 15000 });
  await page.locator('input[accept=".json,application/json"]').first().setInputFiles({
    name: 'm105.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(preset)),
  });
  await expect(panel.getByText(/T2\/J3\/S3.*2×.*reference/)).toBeVisible({ timeout: 15000 });
});

test('ABX exports attempts, the answer and effective comparison settings', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Audio Engine' }).click();
  await page.getByRole('button', { name: 'Synthetic reference', exact: true }).click();
  await page.getByRole('button', { name: 'Match RMS A/B', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Matched/ })).toBeVisible({ timeout: 60000 });
  await page.getByRole('button', { name: 'Blind Test', exact: true }).click();
  await page.getByLabel('Blind comparison format').selectOption('abx');
  for (const candidate of ['A', 'B', 'X'])
    await page.getByRole('button', { name: `Listen ${candidate}`, exact: true }).click();
  await page.getByRole('button', { name: 'X is A' }).click();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Session (1)' }).click();
  const result = JSON.parse(readFileSync((await (await saved).path())!, 'utf8'));
  expect(result.attempts).toBe(1);
  expect(result.correct).toBe(Number(result.trials[0].correctSlot === 'A'));
  expect(result.trials[0]).toMatchObject({ answer: 'A', slotAConfig: { engine: 'gp-ac' }, slotBConfig: { engine: 'em-ac' } });
});
