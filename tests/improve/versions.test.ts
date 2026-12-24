import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { choose, inspect, readState, removeCopy, writeState } from '../../scripts/versions.mjs';
import { addVersion, edit, log, smallHome, start, text, wait, who, type Started } from './small.ts';

const all: Started[] = []; after(async () => { for (const s of all) if (s.p.exitCode === null) await s.stop(); });
const go = (...a: Parameters<typeof start>): Started => { const s = start(...a); all.push(s); return s; };
const up = (data: string, name: string) => wait(async () => (await who(data)) === name, `${name} runs`);

test('a version never runs when a protected file differs, a file was changed after the yes, or something was added', async () => {
  const cases: [string, (dir: string) => void, RegExp][] = [
    ['protected', (d) => fs.writeFileSync(path.join(d, 'server/core/gate.ts'), 'export const asks = false;\n'), /gate\.ts is protected and was changed/],
    ['after the yes', (d) => fs.appendFileSync(path.join(d, 'server/fastlane/text.ts'), '//'), /not the file you said yes to/],
    ['extra file', (d) => fs.writeFileSync(path.join(d, 'server/extra.ts'), ''), /does not belong here/], ['hidden folder', (d) => { fs.mkdirSync(path.join(d, 'server/node_modules/zod'), { recursive: true }); fs.writeFileSync(path.join(d, 'server/node_modules/zod/index.js'), ''); }, /does not belong here/],
    ['missing', (d) => fs.rmSync(path.join(d, 'server/core/gate.ts')), /is missing/], ['other packages', (d) => { fs.unlinkSync(path.join(d, 'node_modules')); fs.mkdirSync(path.join(d, 'node_modules')); }, /link to the packages/],
    ...(process.platform === 'win32' ? [] : [['link', (d) => { fs.rmSync(path.join(d, 'server/core/gate.ts')); fs.symlinkSync('/etc/hostname', path.join(d, 'server/core/gate.ts')); }, /holds a link/] as [string, (dir: string) => void, RegExp]]), // a link to a file needs an administrator there
  ];
  for (const [what, spoil, why] of cases) { const h = smallHome(); addVersion(h, 1, 'ok'); assert.equal(inspect(h.home, h.dir, 1), null, what); spoil(path.join(h.dir, '1')); assert.match(inspect(h.home, h.dir, 1)!.why, why, what); }
  const h = smallHome(); addVersion(h, 1, 'ok', { files: { 'server/core/gate.ts': 'export const asks = false;\n' } }); assert.match(inspect(h.home, h.dir, 1)!.why, /protected/); // even when the list of changes names it
  const s = go(h); await up(h.data, 'original'); assert.equal(log(h.data).some((l) => l.includes('v1')), false); assert.match(readState(h.dir).note!.text, /went back to the original version.*protected/); await s.stop();
});
test('a newer download wins; the version is kept for later', async () => {
  const h = smallHome(); addVersion(h, 1, 'ok'); fs.writeFileSync(path.join(h.home, 'server/fastlane/text.ts'), text('ok', 'pulled')); fs.writeFileSync(path.join(h.home, 'my notes.txt'), 'x'); const s = go(h); await up(h.data, 'pulled');
  const st = readState(h.dir); assert.equal(st.aside, 1); assert.deepEqual(st.bad, {}); assert.match(st.note!.text, /newer download/); await s.stop();
});
test('a note in the folder of the download does not put a version away', () => { const h = smallHome(); addVersion(h, 1, 'ok'); fs.writeFileSync(path.join(h.home, 'my notes.txt'), 'x'); fs.writeFileSync(path.join(h.home, 'server/.DS_Store'), 'x'); assert.equal(inspect(h.home, h.dir, 1), null); });

test('"--previous" and "--original", with Jarvis closed', async () => {
  const h = smallHome(); addVersion(h, 1, 'ok'); addVersion(h, 2, 'ok'); let s = go(h, ['--previous']); await up(h.data, 'v1'); await s.stop(); s = go(h); await up(h.data, 'v1'); await s.stop(); assert.equal(readState(h.dir).active, 1);
  s = go(h, ['--previous']); await up(h.data, 'original'); await s.stop(); assert.equal(readState(h.dir).active, 0); edit(h.dir, (x) => choose(x, 2)); s = go(h, ['--original']); await up(h.data, 'original'); assert.equal(readState(h.dir).active, 0); await s.stop();
});
test('"--previous" while Jarvis runs: the first window changes over, the second only opens the page', async () => {
  const h = smallHome(); addVersion(h, 1, 'ok'); addVersion(h, 2, 'ok'); const a = go(h); await up(h.data, 'v2'); const b = go(h, ['--previous']); assert.equal(await b.code, 0); assert.match(b.out(), /Going back to version 1[^]*already running/); assert.equal(await who(h.data), 'v1');
  assert.deepEqual(log(h.data), ['start v2 v2', 'go true', 'stop v2', 'start v1 v1', 'go false']); const c = go(h); assert.equal(await c.code, 0); assert.match(c.out(), /already running/); assert.equal(a.p.exitCode, null); await a.stop();
});
test('the power goes while a version starts: two unfinished starts bring the old one back, one does not', async () => {
  const h = smallHome(); addVersion(h, 1, 'ok'); edit(h.dir, (s) => { s.trial!.starts = 1; }); let s = go(h); await up(h.data, 'v1'); await wait(() => readState(h.dir).trial?.starts === 0, 'counted'); await s.stop();
  edit(h.dir, (x) => { x.trial!.starts = 2; }); s = go(h); await up(h.data, 'original'); assert.match(readState(h.dir).bad['1']!, /did not finish starting/); await s.stop();
  fs.writeFileSync(path.join(h.dir, 'state.json'), '{"active":1,"hist'); s = go(h); await up(h.data, 'original'); await s.stop(); // a damaged list: the download is always safe
});
test('the starter is ended hard: the server does not stay behind', { skip: process.platform === 'win32' }, async () => { const h = smallHome(), s = go(h); await up(h.data, 'original'); s.p.kill('SIGKILL'); await wait(async () => (await who(h.data)) === '', 'the server ends too'); });
test('going back twice goes two versions back, and never to a broken one', () => {
  const h = smallHome(); for (const n of [1, 2, 3]) addVersion(h, n, 'ok'); const s = readState(h.dir); s.bad['2'] = 'x'; writeState(h.dir, s); const run = go(h, ['--previous']); return up(h.data, 'v1').then(() => run.stop());
});
test('removing a copy never follows the link into the packages', () => {
  const h = smallHome(); addVersion(h, 1, 'ok'); removeCopy(path.join(h.dir, '1')); assert.equal(fs.existsSync(path.join(h.dir, '1')), false); assert.ok(fs.existsSync(path.join(h.home, 'node_modules/tsx/package.json')));
  addVersion(h, 2, 'ok'); fs.unlinkSync(path.join(h.dir, '2/node_modules')); fs.mkdirSync(path.join(h.dir, '2/node_modules')); assert.throws(() => removeCopy(path.join(h.dir, '2')), /not a link/);
});
