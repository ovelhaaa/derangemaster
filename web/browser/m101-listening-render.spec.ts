import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

for (const milestone of ['m101', 'm102', 'm103', 'm105'] as const) {
test(`render the ${milestone} listening pack using the laboratory WASM`, async ({ page }, info) => {
  const flag = `${milestone.toUpperCase()}_RENDER_PACK`;
  test.skip(process.env[flag] !== '1' || info.project.name !== 'chromium',
    `Set ${flag}=1 to regenerate the pack in Chromium`);
  const root = path.resolve(`../build/${milestone}-listening`);
  fs.mkdirSync(root, { recursive: true });
  await page.goto('/');
  const index = await page.evaluate(async (milestone) => {
    // @ts-ignore Vite serves these modules from source.
    const { THERMAL_CANDIDATES } = await import('/src/state/m101Candidates.ts');
    // @ts-ignore Vite serves these modules from source.
    const { JUNCTION_CANDIDATES } = await import('/src/state/m102Candidates.ts');
    // @ts-ignore
    const { STORAGE_CANDIDATES } = await import('/src/state/m103Candidates.ts');
    // @ts-ignore
    const { M105_PACK_CANDIDATES } = await import('/src/state/m105Candidates.ts');
    return { m105: M105_PACK_CANDIDATES, m101: THERMAL_CANDIDATES, m102: JUNCTION_CANDIDATES, m103: STORAGE_CANDIDATES }[milestone]
      .map(({ name, config }: any) => ({ name, config }));
  }, milestone);
  const entries: any[] = [];
  const settings: Record<string, any> = {};
  for (const [id, preset] of index.entries()) {
    const group = milestone === 'm105' ? preset.config.pickup?.enabled ? 'passive-excitation' : 'legacy-di' : 'default';
    settings.targets ??= {};
    const rendered = await page.evaluate(async ({ id, preset, targets, milestone, group }) => {
      // @ts-ignore
      const { generateTestBuffer } = await import('/src/audio/TestSignalGenerator.ts');
      // @ts-ignore
      const { instantiateRangemasterWasm, verifyWasmBytes } = await import('/src/wasm/rangemasterWasm.ts');
      // @ts-ignore
      const { applyMonitoringOffline, exportWavAndManifest } = await import('/src/audio/OfflineExport.ts');
      // @ts-ignore
      const { syntheticCabinet } = await import('/src/audio/MonitoringGraph.ts');
      const sampleRate = 48000;
      const segments = [['di-single', 1.5], ['di-light', 1.7], ['di-hard', 1.3], ['di-chords', 2.3], ['di-riff', 2.8]] as const;
      const buffer = new Float32Array(Math.round(sampleRate*segments.reduce((total, [, s]) => total+s+.15, 0)));
      const timestamps: Array<{name: string; start_s: number; duration_s: number}> = [];
      let offset = 0;
      for (const [type, seconds] of segments) {
        const { samples, name } = generateTestBuffer({ type, sampleRate, sineFreqHz: 500, sineAmpNorm: .35 });
        const n = Math.round(seconds * sampleRate);
        const excerpt = samples.slice(0, n);
        for (let i = 0; i < 720; ++i) excerpt[n-1-i] *= i/720;
        buffer.set(excerpt, offset);
        timestamps.push({ name, start_s: offset/sampleRate, duration_s: seconds });
        offset += Math.round((seconds+.15)*sampleRate);
      }
      const binary = await (await fetch('/wasm/rangemaster_dsp.wasm')).arrayBuffer();
      await verifyWasmBytes(binary);
      const module = await instantiateRangemasterWasm(binary);
      const result = await exportWavAndManifest(module, buffer, sampleRate, {
        mode: 'latency-compensated', target: 'A', slotConfig: preset.config,
        inputLabel: { m101: 'M10.1B', m102: 'M10.2', m103: 'M10.3', m105: 'M10.5' }[milestone] + (group === 'passive-excitation' ? ' synthetic pickup excitation' : ' composite synthetic DI'),
        levelMatched: false, matchGain: 1,
        includeMonitoring: false, monitorMode: 'direct', cabinetIrBuffer: null, monitorVolume: 1,
      });
      const context = new OfflineAudioContext(1, 1, sampleRate);
      const circuit = (await context.decodeAudioData(await result.wavBlob.arrayBuffer())).getChannelData(0);
      const direct = Float32Array.from(circuit, x => .25*x);
      const cabinet = syntheticCabinet(context, 'balanced');
      const filtered = await applyMonitoringOffline(direct, sampleRate, 'ir', cabinet, 1);
      const digest = async (x: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', x)))
        .map(v => v.toString(16).padStart(2, '0')).join('');
      const wav = (source: Float32Array, gain: number) => {
        // M10.3 uses 24-bit PCM so small S0/S3 differences survive quantization.
        const stride = milestone === 'm103' || milestone === 'm105' ? 3 : 2;
        const data = new Uint8Array(44 + stride*source.length);
        const v = new DataView(data.buffer);
        const tag = (offset: number, text: string) => data.set(new TextEncoder().encode(text), offset);
        tag(0, 'RIFF'); v.setUint32(4, data.length-8, true); tag(8, 'WAVE');
        tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate*stride, true);
        v.setUint16(32, stride, true); v.setUint16(34, stride*8, true);
        tag(36, 'data'); v.setUint32(40, data.length-44, true);
        let peak = 0, sum = 0;
        for (let i = 0; i < source.length; ++i) {
          const x = source[i]*gain;
          peak = Math.max(peak, Math.abs(x));
          sum += x*x;
          const fullScale = 2**(8*stride-1);
          const sample = Math.round(x*(x < 0 ? fullScale : fullScale-1));
          for (let byte = 0; byte < stride; ++byte) data[44+stride*i+byte] = (sample >> (byte*8)) & 255;
        }
        if (peak >= 1) throw Error(`Unexpected clipping at ${peak} FS, gain ${gain}`);
        let binary = '';
        for (let i = 0; i < data.length; i += 16384) binary += String.fromCharCode(...data.subarray(i, i+16384));
        return { data: btoa(binary), peak, rms: Math.sqrt(sum/source.length), gain };
      };
      const files: any[] = [];
      if (id === 0) files.push({ file: 'synthetic-di.wav', ...wav(buffer, 1), monitoring: 'none', level: 'raw' });
      for (const [name, source] of [['direct', direct], ['balanced', filtered]] as const) {
        const raw = wav(source, 1);
        const gain = (targets[name] ?? raw.rms)/raw.rms;
        const tag = String(id+1).padStart(2, '0');
        files.push({ file: `${tag}-${name}-raw.wav`, ...raw, monitoring: name, level: 'raw' });
        files.push({ file: `${tag}-${name}-rms.wav`, ...wav(source, gain), monitoring: name, level: 'rms' });
      }
      return { files, timestamps, sampleRate, cabinetSha256: await digest(cabinet.getChannelData(0).slice().buffer),
        rawCircuitSha256: milestone === 'm105' ? await digest(circuit.slice().buffer) : undefined,
        manifest: JSON.parse(result.manifestJson) };
    }, { id, preset, targets: settings.targets[group] ?? {}, milestone, group });

    expect(rendered.manifest.solver_diagnostics.convergenceFailures).toBe(0);
    expect(rendered.manifest.solver_diagnostics.nonFiniteEvents).toBe(0);
    if (!settings.targets[group]) {
      settings.targets[group] = Object.fromEntries(rendered.files.filter(e => e.level === 'raw' && e.monitoring !== 'none')
        .map(e => [e.monitoring, e.rms]));
      settings.cabinet_sha256_float32 = rendered.cabinetSha256;
      settings.sample_rate_hz = rendered.sampleRate;
      settings.segments = rendered.timestamps;
    }
    for (const { data, ...file } of rendered.files) {
      const bytes = Buffer.from(data, 'base64');
      fs.writeFileSync(path.join(root, file.file), bytes);
      entries.push({ ...file, sha256: createHash('sha256').update(bytes).digest('hex'),
        ...(milestone === 'm105' ? { excitation: group } : {}), candidate: file.monitoring === 'none' ? null : id + 1 });
    }
    preset.dsp = rendered.manifest;
    if (milestone === 'm105') preset.raw_circuit_sha256_float32 = rendered.rawCircuitSha256;
  }
  if (milestone === 'm105') {
    const matched = index.filter((entry: any) => entry.config.thermal?.model === 2 && entry.config.junctions?.model === 3);
    expect(matched).toHaveLength(2);
    expect(matched[0].raw_circuit_sha256_float32).toBe(matched[1].raw_circuit_sha256_float32);
  }
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({
    source: 'DERangeMaster deterministic synthetic DI',
    common_output_scalar: .25, monitor_volume: 1, cabinet: 'DERangeMaster Balanced minimum-phase, unity gain, no convolver normalization',
    spectrum_path: 'production oversampling and decimation, latency-aligned export',
    level_policy: 'One post-monitor RMS scalar per file to match the OC44 Reference in the same monitor mode.',
    ...settings, targets: milestone === 'm105' ? settings.targets : settings.targets.default,
    candidates: index, files: entries,
  }, null, 2) + '\n');
});
}
