import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [nativePath = 'build/m101-abi-fixture.exe', wasmPath = 'build-wasm/rangemaster_dsp.js', mode] = process.argv.slice(2);
const v7 = mode === 'v7';
const v6 = mode === 'v6' || v7;
const v5 = mode === 'v5' || v6;
const create = (await import(pathToFileURL(resolve(wasmPath)))).default;
const bytes = readFileSync(wasmPath.replace(/\.js$/, '.wasm'));
const wasmInput = readFileSync('web/public/wasm/rangemaster_dsp.wasm');
assert(bytes.equals(wasmInput), 'Must test the shipped Lab WASM');
const M = await create({ wasmBinary: wasmInput });
const h = M._rangemaster_create();
const size = v7 ? 664 : v6 ? 440 : v5 ? 400 : 320;
const config = M._malloc(size), scratch = M._malloc(1024), input = M._malloc(1024);
assert(h && config && scratch && input);
const view = new DataView(M.HEAPU8.buffer, config, size);
const u = (offset, value) => view.setUint32(offset, value, true);
const f = (offset, value) => view.setFloat64(offset, value, true);
const values = (n, ptr = scratch) => Array.from(new Float64Array(M.HEAPF64.buffer, ptr, n));
const apply = () => v7 ? M._rangemaster_apply_custom_config(h, config) :
  v6 ? M._rangemaster_apply_storage_config(h, config) :
  v5 ? M._rangemaster_apply_junction_config(h, config) : M._rangemaster_apply_thermal_config(h, config);
const rows = [];
const record = (label, list) => rows.push([label, ...list]);
const snapshot = label => {
  assert.equal(M._rangemaster_get_thermal_state(h, scratch, 14), 1);
  record(label, values(14));
  assert(M._rangemaster_get_research_storage_state(h, 1, scratch, 27) > 0);
  record('state', values(27));
  if (v5) {
    assert.equal(M._rangemaster_get_junction_state(h, scratch, 15), 1);
    record('junction', values(15));
  }
  if (v6) {
    assert.equal(M._rangemaster_get_storage_probe(h, scratch, 19), 1);
    record('carrier', values(19));
  }
};
const render = label => {
  M._rangemaster_process_f64(h, input, scratch, 128);
  record(label, values(128));
};
try {
  [[0, 1], [4, 104], [124, 2], [128, 3], [132, 216], [216, 4], [220, 320]]
    .forEach(([offset, value]) => u(offset, value));
  if (v5) {
    u(320, 5); u(324, 400);
    if (v6) {
      u(400, 6); u(404, 440);
      assert.equal(M._rangemaster_get_storage_config(h, config), 1);
      u(412, 3); f(424, 10e-9); f(432, 300e-9);
    } else assert.equal(M._rangemaster_get_junction_config(h, config), 1);
    if (v7) {
      u(440, 7); u(444, 664);
      assert.equal(M._rangemaster_get_catalog_parameters(view.getInt32(12, true), config + 448), 1);
      f(520, view.getFloat64(520, true) * .85);
    }
    u(328, 3); u(332, 0);
    [410e-12, .25, 1/3, .5, 10.5e-12, .25, 1/3, .5].forEach((x, i) => f(336+8*i, x));
    M.HEAPF64.set([-6,0, 0,0, .11,0, .125,0, .33,0], scratch/8);
    assert.equal(M._rangemaster_evaluate_depletion(config+336, scratch, 5), 1);
    record('cv', values(10));
  } else assert.equal(M._rangemaster_get_thermal_config(h, config), 1);
  u(16, 4); u(136, 1); f(176, .6); f(192, .5); f(112, 220);
  assert.equal(M._rangemaster_set_solver_profile(h, 0), 1);
  assert.equal(apply(), 1);
  assert.equal(M._rangemaster_prepare(h, 48000, 128), 1);
  assert.equal(M._rangemaster_set_research_integration(h, 1, 20, .55), 1);
  M._rangemaster_get_dc_operating_point(h, scratch);
  const target = values(3)[2];
  u(232, 2); f(240, 313.15);
  assert.equal(apply(), 1);
  snapshot('warm');
  new Float64Array(M.HEAPF64.buffer, input, 128).set(
    Array.from({ length: 128 }, (_, i) => ((i*37)%127-63)/128));
  render('warm-audio');
  f(248, target);
  assert.equal(M._rangemaster_find_thermal_r2(h, config, 30000, 100000, scratch), 1);
  const root = values(2);
  record('root', root);
  u(236, 1); f(256, root[0]);
  assert.equal(apply(), 1);
  snapshot('rebiased');
  f(256, 35000);
  assert.notEqual(apply(), 1);
  snapshot('rollback');
  const n = v6 ? 4 : v5 ? 3 : 2;
  assert.deepEqual(rows.slice(-n).map(r => r.slice(1)), rows.slice(-2*n,-n).map(r => r.slice(1)));
  render('rebiased-audio');
  f(256, root[0]); u(16, 8);
  assert.equal(apply(), 1);
  assert.equal(M._rangemaster_prepare(h, 96000, 128), 1);
  assert.equal(M._rangemaster_reset(h), 1);
  snapshot('reprepared');
  u(236, 0); u(232, 3); f(312, 5); u(20, view.getUint32(20, true) & ~4);
  assert.equal(apply(), 1);
  snapshot('extended-without-leakage');
  render('extended-audio');
  if (v6) {
    if (v7) {
      assert.equal(M._rangemaster_get_custom_config(h, config), 1);
      record('custom', values(26, config + 456));
      const vt = view.getFloat64(552, true);
      f(552, 0);
      assert.notEqual(apply(), 1);
      f(552, vt);
      snapshot('invalid-custom');
    }
    assert.equal(M._rangemaster_get_storage_config(h, config), 1);
    assert.equal(view.getUint32(412, true), 3);
    assert.equal(view.getFloat64(424, true), 10e-9);
    assert.equal(view.getFloat64(432, true), 300e-9);
    assert.equal(M._rangemaster_apply_junction_config(h, config), 1);
    if (v7) assert.equal(M._rangemaster_get_custom_config(h, config), 0);
    assert.equal(M._rangemaster_get_storage_config(h, config), 1);
    assert.equal(view.getUint32(412, true), 0);
    snapshot('import-v5');
  }
} finally {
  [config, scratch, input].forEach(ptr => M._free(ptr));
  M._rangemaster_destroy(h);
}
const native = execFileSync(resolve(nativePath), mode ? [mode] : [], { encoding: 'utf8' }).trim().split(/\r?\n/)
  .map(line => line.split(',').map((item, index) => index === 0 ? item : Number(item)));
assert.equal(native.length, rows.length);
let active = '';
const differences = rows.map(([label, ...data], index) => {
  assert.equal(label, native[index][0]);
  assert.equal(data.length, native[index].length - 1);
  if (!['state', 'junction', 'carrier'].includes(label)) active = label;
  let max = 0, scaled = 0;
  for (const [col, val] of data.entries()) {
    const reference = native[index][col + 1];
    assert(Number.isFinite(val) && Number.isFinite(reference));
    const diff = Math.abs(val-reference);
    if (label === 'cv') assert(diff < 2e-23);
    if (label === 'junction' && col >= 2 && col <= 5) assert(diff < 2e-17);
    if (label === 'junction' && col >= 6 && col <= 13) assert(diff < 2e-9);
    if (label === 'carrier' && ((col >= 2 && col <= 5) || (col >= 11 && col <= 14))) assert(diff < 2e-17);
    max = Math.max(max, diff);
    scaled = Math.max(scaled, diff/Math.max(1, Math.abs(reference)));
  }
  assert(scaled <= 1e-7, `${active}/${label}: normalized error ${scaled}`);
  return { stage: active, kind: label, values: data.length, max_abs: max, normalized_error: scaled };
});
const report = { wasm_sha256: createHash('sha256').update(wasmInput).digest('hex'), differences, rollback_exact: true };
const directory = v7 ? 'artifacts/m104' : v6 ? 'artifacts/m103' : v5 ? 'artifacts/m102' : 'artifacts/m101';
mkdirSync(directory, {recursive:true});
writeFileSync(`${directory}/native-wasm-equivalence.json`, JSON.stringify(report, null, 2)+'\n');
console.log(`ABI ${mode ?? 'v4'} equivalence:`, differences.length, 'snapshots and blocks');
