/** Attacks on the switches of the tests (tests/core/home.test.ts has what was meant): can one of them, left behind in the owner's shell, send the real Jarvis to other folders, or make the guard of the tests blind? */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { laptop, plainHome } from '../../server/tools/os/os.ts';
import { Places } from '../../server/tools/places.ts';
import { tempDir, testApp } from '../helpers.ts';
import { home } from '../home.mjs';

const GUARD = path.resolve(import.meta.dirname, '../home.mjs'), FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'], KEYS = ['HOME', 'USERPROFILE', 'TMPDIR', 'TEMP', 'TMP', 'OneDrive'];
test('JARVIS_PLAIN_FOLDERS left behind in the owner\'s shell does nothing: with a real home Windows is asked, and OneDrive counts as always', async () => {
  let ctx!: ModuleContext; const app = await testApp([defineModule({ id: 'peek', register(c) { ctx = c; } })]), base = tempDir(), at = (d: string) => { const p = path.join(base, d); fs.mkdirSync(p, { recursive: true }); return p; }, l = laptop(), was = l.folders, keep = KEYS.map((k) => process.env[k]);
  try {
    assert.equal(plainHome(), home, 'in a test the switch works: the home is a folder in the temporary folder');
    // A home that is not in the temporary folder, as the owner's is. The switch is still set.
    const mine = at('home'), drive = at('drive'), cloud = at('home/OneDrive/Documents'); Object.assign(process.env, { HOME: mine, USERPROFILE: mine, TMPDIR: at('tmp'), TEMP: at('tmp'), TMP: at('tmp'), OneDrive: path.dirname(cloud) });
    assert.equal(os.homedir(), mine); assert.equal(process.env.JARVIS_PLAIN_FOLDERS, '1'); assert.equal(plainHome(), undefined, 'the switch counts only in a test home');
    l.folders = async () => Object.fromEntries(FOLDERS.map((f) => [f.toLowerCase(), path.join(drive, f)]));
    const p = new Places(ctx); assert.equal(p.expand('Documents'), cloud, 'before Windows has answered: the folder in OneDrive'); await p.learn(); assert.equal(p.expand('Pictures'), path.join(drive, 'Pictures'), 'the answer of Windows counts'); assert.equal(p.own, path.join(drive, 'Documents', 'Jarvis'));
  } finally { KEYS.forEach((k, i) => { if (keep[i] === undefined) delete process.env[k]; else process.env[k] = keep[i]; }); l.folders = was; await app.close(); fs.rmSync(base, { recursive: true, force: true }); }
});
test('JARVIS_TEST_REAL left behind with other values cannot make the guard blind: the home the system names for this user is always guarded', () => {
  // Nothing is written here: the guard is only asked whose place a path in the real home would be.
  let user = ''; try { user = os.userInfo().homedir; } catch { /* no entry for this user */ } if (!user || path.parse(user).root === user) return; // nobody's home to guard on this machine
  const script = `import os from 'node:os'; import path from 'node:path'; const { owners, real } = await import(process.env.GUARD_URL); console.log(JSON.stringify([owners(path.join(os.userInfo().homedir, 'Pictures', 'a.jpg')) ?? null, owners(path.join(os.tmpdir(), 'x.txt')) ?? null, real.roots.length]));`;
  for (const forged of [{ home: '/nowhere', roots: [], shell: [], tmp: '/nowhere/tmp', APPDATA: '', LOCALAPPDATA: '' }, { home: user, roots: [], shell: [], tmp: user, APPDATA: '', LOCALAPPDATA: '' }, { home: user, roots: [user], shell: [], tmp: path.parse(user).root, APPDATA: '', LOCALAPPDATA: '' }]) {
    const env: NodeJS.ProcessEnv = { ...process.env, JARVIS_TEST_REAL: JSON.stringify(forged), GUARD_URL: new URL(`file://${GUARD.startsWith('/') ? '' : '/'}${GUARD.replaceAll('\\', '/')}`).href }; for (const k of ['JARVIS_TEST_PROBLEMS', 'NODE_TEST_CONTEXT']) delete env[k];
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env, encoding: 'utf8', timeout: 60_000 }); assert.equal(r.status, 0, r.stderr);
    const [whose, temp] = JSON.parse(r.stdout.trim().split('\n').at(-1)!) as [string | null, string | null, number]; assert.equal(whose, user, `a path in the real home is the owner's, whatever the variable says: ${JSON.stringify(forged)}`); assert.equal(temp, null, 'the temporary folder stays free');
  }
});
