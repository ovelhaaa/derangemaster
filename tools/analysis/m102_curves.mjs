import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const probe = resolve(process.argv[2] ?? 'build/m9-probe.exe');
const modulePath = resolve('build-wasm/rangemaster_dsp.js');
const create = (await import(pathToFileURL(modulePath))).default;
const M = await create({ wasmBinary: readFileSync('web/public/wasm/rangemaster_dsp.wasm') });
const h = M._rangemaster_create(), ptr = M._malloc(128+16*241);
assert(h && ptr);
const f = M.HEAPF64.subarray(ptr/8), view = new DataView(M.HEAPU8.buffer, ptr, 128);
const anchors = [], curves = ['profile,junction,anchor,voltage_v,charge_c,capacitance_f'];

try {
  for (let id = 0; id < 8; ++id) {
    const [keys, values] = execFileSync(probe, ['m91-model', String(id)], { encoding: 'utf8' }).trim()
      .split(/\r?\n/).map(x => x.split(','));
    const cap = key => Number(values[keys.indexOf(key)]);
    assert.equal(M._rangemaster_set_engine(h, 3), 1);
    assert.equal(M._rangemaster_set_transistor(h, id), 1);
    assert.equal(M._rangemaster_prepare(h, 48000, 128), 1);
    M._rangemaster_get_dc_operating_point(h, ptr);
    const voltage = [f[3], f[4]];
    for (const [i, name] of ['EB', 'CB'].entries()) {
      const ref = cap('C'+name.toLowerCase());
      view.setFloat64(0, 1e-12, true);
      view.setFloat64(8, .25, true);
      view.setFloat64(16, 1/3, true);
      view.setFloat64(24, .5, true);
      f[16] = voltage[i];
      assert.equal(M._rangemaster_evaluate_depletion(ptr, ptr+128, 1), 1);
      const anchored = ref*1e-12/f[17];
      anchors.push({ profile: id, junction: name, referenceF: ref || null, referenceV: voltage[i],
        zeroBiasHypothesisF: ref || null, operatingPointHypothesisF: anchored || null });
      for (const [key, c0] of [['zero-bias', ref], ['operating-point', anchored]]) {
        if (!c0) continue;
        f[0] = c0;
        const voltages = Array.from({length:241}, (_, n) => -8 + n*8.5/240);
        voltages.forEach((v, n) => { f[16+2*n] = v; });
        assert.equal(M._rangemaster_evaluate_depletion(ptr, ptr+128, voltages.length), 1);
        voltages.forEach((v, n) => curves.push([id,name,key,v,f[16+2*n],f[17+2*n]].join(',')));
      }
    }
  }
} finally {
  M._free(ptr);
  M._rangemaster_destroy(h);
}
mkdirSync('artifacts/m102', {recursive:true});
writeFileSync('artifacts/m102/anchors.json', JSON.stringify(anchors, null, 2)+'\n');
writeFileSync('artifacts/m102/curves.csv', curves.join('\n')+'\n');
