import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { readState } from '../../scripts/versions.mjs';
import { tempDir } from '../helpers.ts';
import { addVersion, log, REPO, smallHome, start, text, wait, who, type Started } from './small.ts';

const all: Started[] = []; after(async () => { for (const s of all) if (s.p.exitCode === null) await s.stop(); });
const go = (...a: Parameters<typeof start>): Started => { const s = start(...a); all.push(s); return s; };
const up = (data: string, name: string) => wait(async () => (await who(data)) === name, `${name} runs`);

test('no versions: the download runs, as before', async () => { const h = smallHome(), s = go(h); await up(h.data, 'original'); await wait(() => log(h.data).length > 1, 'the starter said go'); assert.deepEqual(log(h.data).slice(0, 2), ['start original v0', 'go true']); await s.stop(); assert.equal(await s.code, process.platform === 'win32' ? null : 0); /* Windows ends a program at once, without a code */ });

test('a good version runs; its first start makes a backup of the database', async () => {
  const h = smallHome(); fs.writeFileSync(path.join(h.data, 'jarvis.sqlite'), 'my data'); addVersion(h, 1, 'ok'); const s = go(h); await up(h.data, 'v1'); await wait(() => log(h.data).includes('go true'), 'the starter looked at it');
  assert.equal(fs.readFileSync(path.join(h.data, 'backups/before-version-1.sqlite'), 'utf8'), 'my data'); assert.equal(readState(h.dir).trial?.starts, 0); assert.equal(readState(h.dir).note, null); await s.stop();
});
for (const [mode, why, env] of [['throw', /did not start/, {}], ['hang', /did not start in time/, { JARVIS_START_WAIT_MS: '2500' }], ['deaf', /page did not answer/, {}], ['broken', /part "tools" does not load: no such file/, {}], ['crash', /crashed.*the third thing failed/, {}], ['stuck', /stopped answering/, { JARVIS_PING_MS: '300' }]] as const)
  test(`a version that goes wrong (${mode}): the one before it comes back by itself and the owner is told why`, async () => {
    const h = smallHome(); addVersion(h, 1, 'ok'); addVersion(h, 2, mode, mode === 'throw' ? { files: { 'server/fastlane/text.ts': 'export const mode = 1 +;' } } : {}); const s = go(h, [], env);
    await up(h.data, 'v1'); const st = readState(h.dir); assert.equal(st.active, 1); assert.match(st.bad['2']!, why); assert.match(st.note!.text, /Version 2 did not work, so I went back to version 1/); assert.equal(st.note!.level, 'warn'); await s.stop();
  });
test('when every version is broken, the download itself runs', async () => { const h = smallHome(); addVersion(h, 1, 'deaf'); addVersion(h, 2, 'broken'); const s = go(h); await up(h.data, 'original'); assert.deepEqual(Object.keys(readState(h.dir).bad), ['1', '2']); await s.stop(); });
test('started by the Jarvis program: when the program closes its end or is gone, the server puts everything away and leaves', async () => {
  const h = smallHome(); addVersion(h, 1, 'ok'); let out = ''; const env: NodeJS.ProcessEnv = { ...process.env, JARVIS_DATA: h.data, JARVIS_NO_BROWSER: '1', JARVIS_APP: '1' }; for (const k of ['JARVIS_WEB_DIST', 'JARVIS_STARTER', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT']) delete env[k];
  const p = spawn(process.execPath, [path.join(h.home, 'scripts/start.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] }), code = new Promise((r) => p.once('exit', r)); p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  await up(h.data, 'v1'); await wait(() => log(h.data).includes('go true'), 'the starter looked at it'); const back = go(h, ['--previous']); await up(h.data, 'original'); assert.equal(await back.code, 0, 'going back from a terminal works too'); p.stdin.end(); assert.equal(await code, 0, out); assert.equal(await who(h.data), ''); assert.ok(log(h.data).includes('stop original'));
});
test('what the program tells the server stays there: a terminal opened through Jarvis can start Jarvis as usual', async () => {
  const data = fs.realpathSync(tempDir()), look = `import fs from 'node:fs'; const t = setInterval(() => { if (!fs.existsSync(${JSON.stringify(path.join(data, 'run.json'))})) return; clearInterval(t); console.log('LEFT', process.env.JARVIS_APP, process.env.JARVIS_NO_BROWSER); process.exit(0); }, 100);`; let out = '';
  const env: NodeJS.ProcessEnv = { ...process.env, JARVIS_DATA: data, JARVIS_PORT: '0', JARVIS_KEYSTORE: 'file', JARVIS_APP: '1', JARVIS_NO_BROWSER: '1' }; delete env.NODE_TEST_CONTEXT; const p = spawn(process.execPath, ['--import', 'tsx', '--import', `data:text/javascript,${encodeURIComponent(look)}`, 'server/main.ts'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] }); p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); await new Promise((r) => p.once('exit', r)); assert.match(out, /LEFT undefined undefined/);
});
