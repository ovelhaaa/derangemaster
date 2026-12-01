import { test, expect } from '@playwright/test';

test('IR analysis remains cached across status reads and monitoring changes', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore Vite qualification imports
    const { RangemasterAudioEngine } = await import('/src/audio/AudioEngine.ts');
    // @ts-ignore
    const { encodeFloat32Wav } = await import('/src/audio/OfflineExport.ts');
    const engine = new RangemasterAudioEngine({ onReady(){}, onTelemetry(){}, onError(){}, onParamRejected(){}, onContextState(){}, onPlaybackPos(){} });
    await engine.init();
    try {
      const ctx = engine.getContext()!, samples = new Float32Array(ctx.sampleRate * 2); samples[0] = .5;
      await engine.loadCabinetIrFile(new File([encodeFloat32Wav(samples, ctx.sampleRate)], 'long-reference.wav'));
      const first = engine.getCabinetStatus(), buffer = engine.getCabinetIrBuffer()!;
      buffer.getChannelData = () => { throw new Error('Installed IR was rescanned'); };
      for (let i=0; i<1000; i++) engine.getCabinetStatus();
      engine.setMonitoringSettings({ ...engine.getMonitoringSettings(), compensate: true, cabinetLevel: .5 });
      engine.setMonitorMode('ir');
      const active = engine.getCabinetStatus();
      try { await engine.loadCabinetIrFile(new File(['invalid'], 'invalid.wav')); } catch { /* retain installed IR */ }
      const failed = engine.getCabinetStatus();
      engine.selectCabinet('neutral'); const neutral = engine.getCabinetStatus();
      return { cached: active.response === first.response, retained: failed.response === first.response,
        error: failed.error, active: active.active, duration: first.duration, peak: first.peak, neutralPeak: neutral.peak, refreshed: neutral.response !== first.response };
    } finally { engine.dispose(); }
  });
  expect(result.cached).toBe(true); expect(result.retained).toBe(true); expect(result.error).toBeTruthy();
  expect(result.active).toBe(true); expect(result.duration).toBe(2); expect(result.peak).toBe(.5);
  expect(result.neutralPeak).toBe(1); expect(result.refreshed).toBe(true);
});

test('absent IR passes audio while preserving the optional Aux Amp', async ({page}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore
    const { applyMonitoringOffline } = await import('/src/audio/OfflineExport.ts');
    const x = new Float32Array(4096).fill(.2);
    const direct = await applyMonitoringOffline(x,48000,'ir',null,.5);
    const amp = await applyMonitoringOffline(x,48000,'aux-amp-ir',null,.5);
    return { direct: direct[2048], amp: amp[2048] };
  });
  expect(result.direct).toBeCloseTo(.1,6); expect(result.amp).toBeGreaterThan(.14); expect(result.amp).toBeLessThan(.17);
});

test('monitor settings survive blind-panel remounts; ratings stay with their comparison', async ({page}) => {
  await page.goto('/'); await page.getByRole('button',{name:/Start Audio Engine/i}).click();
  await expect(page.getByRole('button',{name:'Synthetic reference cabinet',exact:true})).toBeEnabled();
  await page.getByLabel('Amp Output',{exact:true}).fill('0.35');
  await page.getByLabel('Cabinet bypass (On/Off)',{exact:true}).check();
  await page.getByRole('button',{name:'Synthetic reference',exact:true}).click();
  await page.getByRole('button',{name:'Match RMS A/B',exact:true}).click();
  await expect(page.getByRole('button',{name:/^Matched/})).toBeVisible({timeout:60000});
  await page.getByRole('button',{name:'Blind Test',exact:true}).click();
  await expect(page.getByRole('button',{name:'No Preference / Tie',exact:true})).toBeEnabled({timeout:15000});
  await page.getByRole('button',{name:'No Preference / Tie',exact:true}).click();
  // Leave the blind panel using its existing toggle.
  await page.getByRole('button',{name:'Blind Test',exact:true}).click();
  await expect(page.getByLabel('Amp Output',{exact:true})).toHaveValue('0.35');
  await expect(page.getByLabel('Cabinet bypass (On/Off)',{exact:true})).toBeChecked();
  await page.getByLabel('Amp Drive',{exact:true}).fill('0.6');
  await expect(page.getByLabel('Amp Output',{exact:true})).toHaveValue('0.35');
  await expect(page.getByLabel('Cabinet bypass (On/Off)',{exact:true})).toBeChecked();
  await page.getByRole('button',{name:/Listening Session/}).click();
  await page.getByLabel('Harshness',{exact:true}).selectOption('A stronger');
  await page.getByRole('button',{name:/Save locally/}).click();
  await expect(page.getByLabel('Harshness',{exact:true})).toHaveValue('A stronger');
  await page.getByLabel('Listening candidate',{exact:true}).selectOption('2');
  await expect(page.getByLabel('Harshness',{exact:true})).toHaveValue('');
  await page.getByLabel('Harshness',{exact:true}).selectOption('B stronger');
  await page.getByLabel('Listening session',{exact:true}).selectOption('1');
  await page.getByRole('button',{name:/Save locally/}).click();
  const entries = await page.evaluate(() => JSON.parse(localStorage.getItem('derangemaster-listening-v1')!));
  expect(entries[0].ratings.Harshness).toBe('A stronger'); expect(entries[1]).not.toHaveProperty('ratings');
});
import fs from 'node:fs';

test('WAV manifest uses the monitoring state captured before asynchronous rendering', async ({page}) => {
  await page.goto('/'); await page.getByRole('button',{name:/Start Audio Engine/i}).click();
  await expect(page.getByRole('button',{name:'Synthetic reference cabinet',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Synthetic reference cabinet',exact:true}).click();
  await page.locator('select:has(option[value="aux-amp-ir"])').selectOption('ir');
  await page.getByLabel('Amp Output',{exact:true}).fill('0.35');
  await page.getByRole('button',{name:'Export WAV',exact:true}).click();
  await page.getByLabel('Export mode',{exact:true}).selectOption('latency-compensated');
  await page.getByLabel(/Include active Monitoring Chain/).check();
  const download = page.waitForEvent('download', { predicate: item => item.suggestedFilename().endsWith('.manifest.json') });
  await page.getByRole('button',{name:'Download Float32 WAV + Manifest',exact:true}).click();
  await page.getByLabel('Amp Output',{exact:true}).fill('0.8', {force:true});
  await page.getByRole('button',{name:'Remove IR / Neutral diagnostic',exact:true}).click({force:true});
  const file = await download;
  const manifest = JSON.parse(fs.readFileSync((await file.path())!, 'utf8'));
  expect(manifest.monitoring_chain.settings.ampOutput).toBe(.35);
  expect(manifest.monitoring_chain.ir.name).toContain('Synthetic guitar speaker FIR');
  expect(manifest.monitoring_chain.cabinet_status.name).toBe(manifest.monitoring_chain.ir.name);
  expect(manifest.monitoring_chain.mode).toBe('ir');
});

test('published calibrated engine locks its fixed emitter branch controls', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Research',exact:true}).click();
  await page.getByRole('button',{name:'Advanced & GP Ablation',exact:true}).click();
  const engine = page.locator('select:has(option[value="calibrated-oc44"])');
  await engine.selectOption('calibrated-oc44');
  await expect(page.getByLabel('Emitter capacitor',{exact:true})).toBeDisabled();
  await expect(page.getByLabel('Bypass resistor',{exact:true})).toBeDisabled();
  await expect(page.getByLabel('Emitter bypass branch connected',{exact:true})).toBeDisabled();
  await expect(page.getByText(/published calibrated netlist fixes/)).toBeVisible();
  await engine.selectOption('gp-ac');
  await expect(page.getByLabel('Emitter capacitor',{exact:true})).toBeEnabled();
  await expect(page.getByLabel('Bypass resistor',{exact:true})).toBeEnabled();
});

test('capture rejects missing right-channel frames and stops its recorder on cleanup', async ({page}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-ignore Vite qualification imports
    const { createLiveAudioCapture } = await import('/src/audio/LiveAudioCapture.ts');
    const Original = AudioWorkletNode;
    let stops = 0, closes = 0;
    (window as any).AudioWorkletNode = class extends Original {
      constructor(ctx: AudioContext, name: string, options: AudioWorkletNodeOptions) {
        super(ctx, name, options);
        const setHandler = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage')!.set!;
        Object.defineProperty(this.port, 'onmessage', { set(handler) {
          setHandler.call(this, (event: MessageEvent) => handler({ data: { ...event.data, channels: [event.data.channels[0], []] } }));
        } });
        const post = this.port.postMessage.bind(this.port), close = this.port.close.bind(this.port);
        this.port.postMessage = (data: any) => { if (data.type === 'stop') stops++; post(data); };
        this.port.close = () => { closes++; close(); };
      }
    };
    const ctx = new AudioContext({sampleRate:48000}); await ctx.resume();
    const output = ctx.createGain();
    let capture: any, error = '';
    try {
      capture = await createLiveAudioCapture(ctx, output, 2);
      try { await capture.captureImpulse(output); } catch(e) { error = String(e); }
    } finally { capture?.dispose(); await ctx.close(); (window as any).AudioWorkletNode = Original; }
    return {error, stops, closes};
  });
  expect(result.error).toContain('Audio capture missing frames');
  expect(result.error).toContain('firstMissingByChannel=-1,0');
  expect(result.stops).toBe(1); expect(result.closes).toBe(1);
});
