import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
// @ts-expect-error a plain script without types
import * as n from '../../scripts/notices.mjs';

test('the notices name every package, crate and voice model, with its version and licence', () => {
  const text = fs.readFileSync(n.FILE, 'utf8'); assert.deepEqual(n.missing(text), [], 'run: node scripts/notices.mjs'); assert.ok(n.npm().length > 200); assert.ok(n.crates().length > 20); assert.ok(n.models().length >= 6);
  const have = { npm: n.npm(), crates: n.crates(), models: n.models() }, add = (x: object) => n.missing(text, { ...have, ...x }) as string[];
  assert.deepEqual(add({ npm: [...have.npm, { name: 'left-pad', version: '9.9.9', licence: 'MIT', dev: false }] }), ['npm left-pad 9.9.9']); assert.equal(add({ npm: have.npm.map((p: { name: string }) => (p.name === 'zod' ? { ...p, version: '0.0.1' } : p)) }).length, 1, 'a new version counts');
  assert.match(add({ npm: [...have.npm, { name: 'x', version: '1.0.0', licence: 'AGPL-3.0-only', dev: false }] }).join(), /not explained under "Needs care"/); assert.match(add({ crates: [...have.crates, { name: 'new-crate', version: '1.0.0', licence: '' }] }).join(), /add its licence/); assert.equal(add({ models: [...have.models, { name: 'm', licence: 'x', files: [] }] }).length, 1);
  for (const w of ['eSpeak NG', 'GPL-3.0', 'Independent JPEG Group', 'NVIDIA', '@fontsource-variable/mona-sans', '@fontsource-variable/martian-mono']) assert.ok(text.includes(w), w);
});
test('no package is installed that nothing uses', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> }, src = ['server', 'web/src', 'web/vite.config.ts', 'shared', 'scripts', 'tests'].flatMap((d) => { const u = new URL(`../../${d}`, import.meta.url); return fs.statSync(u).isFile() ? [fs.readFileSync(u, 'utf8')] : fs.readdirSync(u, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.(ts|tsx|mjs|css)$/.test(e.name)).map((e) => fs.readFileSync(`${e.parentPath}/${e.name}`, 'utf8')); }).join('\n');
  const unused = Object.keys(pkg.dependencies).filter((d) => !new RegExp(`['"\`/]${d.replace(/[.*+?^$()|[\]\\]/g, '\\$&')}['"\`/]`).test(src)); assert.deepEqual(unused, []);
});
