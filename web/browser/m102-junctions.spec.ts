import { expect, test } from '@playwright/test';

test('Junction Physics Lab applies, monitors and restores a stored hypothesis', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Audio Engine' }).click();
  await expect(page.getByRole('button', { name: 'Suspend Audio' })).toBeVisible();
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByText('Junction Physics Lab', { exact: true }).click();
  await page.getByLabel('Junction Model').selectOption('3');
  await page.getByLabel('Parameter Anchoring').selectOption('1');
  await page.getByRole('button', { name: 'Apply junction model' }).click();
  await expect(page.getByText(/Nominal anchor · EB/)).toBeVisible();
  await expect(page.getByText(/Last accepted internal sample/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/EB differential C–V/)).toBeVisible();
  await page.getByRole('button', { name: 'Restore Constant Junctions' }).click();
  await expect(page.getByLabel('Junction Model')).toHaveValue('0');
  await expect(page.getByText(/Last accepted internal sample/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the offline worker reproduces v5 and distinguishes J0/J3', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore Vite serves the application modules.
    const { JUNCTION_CANDIDATES } = await import('/src/state/m102Candidates.ts');
    // @ts-ignore
    const { runOffline } = await import('/src/audio/OfflineWorkerClient.ts');
    const samples = Float32Array.from({ length: 24000 }, (_, n) => Math.sin(n * .111) * .8);
    const hash = async (slotConfig: unknown) => {
      const output = await runOffline('export', { samples, sampleRate: 48000, options: {
        mode: 'raw', target: 'A', slotConfig, levelMatched: false, matchGain: 1, includeMonitoring: false,
        monitorMode: 'direct', cabinetIrBuffer: null, monitorVolume: 1, inputLabel: 'M10.2 test tone',
      } });
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await output.wavBlob.arrayBuffer())));
    };
    const reference = JUNCTION_CANDIDATES[0].config, j3 = JUNCTION_CANDIDATES[3].config;
    return [await hash(reference), await hash(j3), await hash(JSON.parse(JSON.stringify(j3)))];
  });
  expect(result[0]).not.toEqual(result[1]);
  expect(result[1]).toEqual(result[2]);
});
