import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

test('build metadata hashes quoted/untracked source paths and marks them dirty', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'derangemaster-build-'));
  const web = path.join(root, 'web');
  const script = fileURLToPath(new URL('./build-worklet.mjs', import.meta.url));
  const write = (name, content) => { const target = path.join(root, name); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, content); };
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  try {
    write('CMakeLists.txt', 'project(rangemaster_dsp VERSION 0.1.0)\n');
    write('src/dummy.cpp', '// core\n');
    write('web/src/worklet/rangemaster-processor.ts', '// test worklet\n');
    write('.gitignore', 'web/src/wasm/\nweb/public/\n');
    git('init'); git('config', 'core.quotePath', 'true'); git('config', 'user.name', 'Build Test'); git('config', 'user.email', 'build-test@example.invalid'); git('add', '.'); git('commit', '-m', 'fixture');
    const hash = createHash('sha256');
    for (const file of ['../CMakeLists.txt', '../src/dummy.cpp']) hash.update(file).update(fs.readFileSync(path.resolve(web, file)));
    write('web/src/wasm/source.sha256', hash.digest('hex') + '\n');
    const glue = 'export {};', wasm = Buffer.from([0,97,115,109,1,0,0,0]);
    const digest = value => createHash('sha256').update(value).digest('hex');
    write('web/src/wasm/rangemaster_dsp.js', glue); write('web/public/wasm/rangemaster_dsp.wasm', wasm);
    write('web/src/wasm/artifact-hashes.json', JSON.stringify({ js: digest(glue), wasm: digest(wasm), emscripten: 'fixture' }));
    const build = () => {
      execFileSync(process.execPath, [script], { cwd: web, stdio: 'pipe' });
      return JSON.parse(fs.readFileSync(path.join(web, 'src/wasm/build-info.ts'), 'utf8').match(/= (.*) as const;/)[1]);
    };
    const clean = build(); assert.equal(clean.dirty, false);
    write('web/src/análise com espaço.ts', '// first\n');
    const first = build(); assert.equal(first.dirty, true); assert.notEqual(first.web_source_sha256, clean.web_source_sha256);
    write('web/src/análise com espaço.ts', '// second\n');
    const second = build(); assert.notEqual(second.web_source_sha256, first.web_source_sha256);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
