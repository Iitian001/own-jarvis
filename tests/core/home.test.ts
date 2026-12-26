/** No test writes into the owner's real home: the pretend home of a test process, the one switch the product has for it (JARVIS_PLAIN_FOLDERS), and the guard that says it loudly. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { laptop } from '../../server/tools/os/os.ts';
import { inside, Places } from '../../server/tools/places.ts';
import { tempDir, testApp } from '../helpers.ts';
import { home, owners, real } from '../home.mjs';

const GUARD = path.resolve(import.meta.dirname, '../home.mjs'), FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'];
test('a test process has a home of its own in the temporary folder, and knows the real one', () => {
  assert.ok(home && inside(home, fs.realpathSync.native(os.tmpdir())), home); assert.equal(os.homedir(), home); assert.equal(process.env.JARVIS_PLAIN_FOLDERS, '1'); assert.notEqual(real.home, home);
  for (const f of FOLDERS) assert.ok(fs.statSync(path.join(home, f)).isDirectory(), f); for (const k of process.platform === 'win32' ? ['USERPROFILE', 'APPDATA', 'LOCALAPPDATA'] : ['HOME', 'XDG_DATA_HOME']) assert.ok(inside(process.env[k]!, home), k);
  assert.equal(process.env.OneDrive, undefined); assert.equal(process.env.JARVIS_KEYSTORE, 'file', 'never the key store of Windows');
  assert.equal(owners(path.join(real.home, 'Pictures', 'Jarvis', 'a.jpg')), real.home); assert.equal(owners(path.join(home, 'Pictures', 'a.jpg')), undefined); assert.equal(owners(path.join(import.meta.dirname, 'x.txt')), undefined, 'this copy of the code is fine');
});
test('the folders Jarvis uses are in the pretend home, whatever Windows answers', async () => {
  let ctx!: ModuleContext; const app = await testApp([defineModule({ id: 'peek', register(c) { ctx = c; } })]), elsewhere = tempDir(), l = laptop(), was = l.folders;
  try {
    for (const [k, v] of Object.entries(await l.folders())) assert.ok(inside(v, home), `${k}: ${v}`);
    // The laptop of 26 Dec: Windows names the real Pictures a moment after the start, and the downloads of a test went there.
    l.folders = async () => Object.fromEntries(FOLDERS.map((f) => [f.toLowerCase(), path.join(elsewhere, f)]));
    const p = new Places(ctx); await p.learn(); for (const f of FOLDERS) assert.equal(p.expand(f), path.join(home, f)); assert.ok(inside(p.allow('Pictures/Jarvis/a.jpg'), home)); assert.ok(inside(p.own, home)); assert.equal(p.expand('~/x'), path.join(home, 'x'));
    // Without a pretend home nothing changes for the owner: Windows is asked, and its answer counts.
    delete process.env.JARVIS_PLAIN_FOLDERS; const q = new Places(ctx); await q.learn(); assert.equal(q.expand('Pictures'), path.join(elsewhere, 'Pictures'));
  } finally { process.env.JARVIS_PLAIN_FOLDERS = '1'; l.folders = was; await app.close(); fs.rmSync(elsewhere, { recursive: true, force: true }); }
});

/** A small program with a made-up "real" home, so the guard can be seen refusing without anybody's home being touched. */
function child(script: string, o: { guard?: boolean } = {}): { code: number | null; out: string; err: string; base: string; pictures: string } {
  const base = tempDir(), at = (d: string) => { const p = path.join(base, d); fs.mkdirSync(p, { recursive: true }); return p; }, mine = at('home'), pictures = at('home/Pictures'); fs.writeFileSync(path.join(pictures, 'holiday.jpg'), 'the owner made this');
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: mine, USERPROFILE: mine, TMPDIR: at('tmp'), TEMP: at('tmp'), TMP: at('tmp'), PICTURES: pictures }; for (const k of ['JARVIS_TEST_REAL', 'JARVIS_PLAIN_FOLDERS', 'JARVIS_TEST_PROBLEMS', 'GIT_CONFIG_GLOBAL', 'WINEPREFIX', 'NODE_TEST_CONTEXT', 'APPDATA', 'LOCALAPPDATA', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME']) delete env[k];
  const r = spawnSync(process.execPath, [...(o.guard === false ? [] : ['--import', new URL(`file://${GUARD.startsWith('/') ? '' : '/'}${GUARD.replaceAll('\\', '/')}`).href]), '--input-type=module', '-e', script], { env, encoding: 'utf8', timeout: 60_000 });
  return { code: r.status, out: r.stdout, err: r.stderr, base, pictures };
}
const TRY = `import fs from 'node:fs'; import { writeFileSync } from 'node:fs'; import { writeFile } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
const d = process.env.PICTURES, ours = path.join(os.tmpdir(), 'ours.txt'); fs.writeFileSync(ours, 'x'); let through = 0; const no = async (what, f) => { try { await f(); through++; console.log('WENT THROUGH', what); } catch (e) { if (e.code !== 'EREALHOME') { through++; console.log('ANOTHER ERROR', what, e.message); } } };
await no('writeFileSync', () => fs.writeFileSync(path.join(d, 'Jarvis.jpg'), 'x')); await no('named import', () => writeFileSync(path.join(d, 'a.jpg'), 'x')); await no('promise', () => fs.promises.writeFile(path.join(d, 'b.jpg'), 'x')); await no('named promise', () => writeFile(path.join(d, 'c.jpg'), 'x'));
await no('callback', () => new Promise((ok, bad) => fs.writeFile(path.join(d, 'd.jpg'), 'x', (e) => (e ? bad(e) : ok())))); await no('mkdir', () => fs.mkdirSync(path.join(d, 'Jarvis', 'deep'), { recursive: true })); await no('stream', () => fs.createWriteStream(path.join(d, 'e.jpg')));
await no('append', () => fs.appendFileSync(path.join(d, 'holiday.jpg'), 'more')); await no('move in', () => fs.renameSync(ours, path.join(d, 'f.txt'))); await no('move out', () => fs.renameSync(path.join(d, 'holiday.jpg'), ours + '2')); await no('copy in', () => fs.copyFileSync(ours, path.join(d, 'g.txt')));
await no('delete', () => fs.rmSync(path.join(d, 'holiday.jpg'))); await no('delete all', () => fs.promises.rm(d, { recursive: true, force: true })); await no('open for writing', () => fs.openSync(path.join(d, 'holiday.jpg'), 'r+')); await no('a link', () => fs.symlinkSync(ours, path.join(d, 'l')));
await no('by another name for the same folder', () => { fs.symlinkSync(d, path.join(os.tmpdir(), 'way')); fs.writeFileSync(path.join(os.tmpdir(), 'way', 'h.jpg'), 'x'); });
console.log('read:', fs.readFileSync(path.join(d, 'holiday.jpg'), 'utf8'), '| home is', os.homedir() === process.env.HOME && os.homedir() !== path.dirname(d) ? 'pretend' : 'REAL', '| through', through);`;
test('a write into the real home is refused, said loudly, and the run ends red', () => {
  const r = child(TRY); try {
    assert.match(r.out, /read: the owner made this \| home is pretend \| through 0/, r.out + r.err); assert.deepEqual(fs.readdirSync(r.pictures), ['holiday.jpg'], 'nothing was made, moved or removed'); assert.equal(fs.readFileSync(path.join(r.pictures, 'holiday.jpg'), 'utf8'), 'the owner made this');
    assert.equal(r.code, 1, 'red, although the program itself ended well'); assert.match(r.err, /A test tried to change the owner's real folders: writeFileSync ".*Jarvis\.jpg"/); assert.match(r.err, /things went wrong in this test process/);
  } finally { fs.rmSync(r.base, { recursive: true, force: true }); }
});
test('a program that stays in its own folders ends green, and its pretend home is gone afterwards', () => {
  const r = child(`import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; fs.writeFileSync(path.join(os.homedir(), 'Pictures', 'a.jpg'), 'x'); fs.mkdirSync(path.join(os.tmpdir(), 'made')); console.log(os.homedir());`); try {
    assert.equal(r.code, 0, r.err); assert.equal(r.err, ''); const h = r.out.trim(); assert.ok(inside(h, fs.realpathSync.native(path.join(r.base, 'tmp'))), h); assert.equal(fs.existsSync(h), false); assert.deepEqual(fs.readdirSync(r.pictures), ['holiday.jpg']);
  } finally { fs.rmSync(r.base, { recursive: true, force: true }); }
});
