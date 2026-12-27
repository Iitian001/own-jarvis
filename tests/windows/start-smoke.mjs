// Runs from the repo root on a real machine: "node tests/windows/start-smoke.mjs".
// Starts Jarvis the way the owner does, opens a page session, checks key storage and a clean stop. Exits non-zero on failure.
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { register } from 'tsx/esm/api';

register(); const { announce, hide, lastWords, Tally } = await import('./lib/laptop.ts'), tally = new Tally('start-smoke.mjs');
announce('start-smoke.mjs', { about: 'one minute', does: 'I start a Jarvis of my own with an empty data folder of its own and without a window, ask it a few things and stop it again. A Jarvis of yours that runs is not touched.', hands: false });

const root = process.cwd(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis smoke ü ')), port = 47808;
const env = { ...process.env, JARVIS_DATA: dir, JARVIS_PORT: String(port), JARVIS_NO_BROWSER: '1' }; delete env.JARVIS_KEYSTORE;
const p = spawn(process.execPath, ['scripts/start.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
const need = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); tally.add(what, ok ? 'ok' : 'failed'); if (!ok) throw new Error(what); }; const t0 = Date.now(); let code = 1;
/** My own Jarvis is ended by its process id, and only while it still runs: Windows gives the number of a program that ended to a new one. */
const stop = () => { if (process.platform !== 'win32') p.kill('SIGINT'); else if (p.exitCode === null) { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F']); } catch { /* gone */ } } };
/** The key that my own Jarvis put into the Windows key store for its folder, and the folder. */
const forget = () => { if (process.platform === 'win32') { try { const req = createRequire(path.join(root, 'package.json')), { Entry } = req('@napi-rs/keyring'), { createHash } = req('node:crypto'); new Entry('Jarvis', createHash('sha256').update(path.resolve(dir)).digest('hex').slice(0, 24)).deletePassword(); } catch { /* nothing saved */ } } try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* left in temp */ } };
lastWords(tally, () => { stop(); forget(); }); // also when the script breaks outside a check or is stopped with Ctrl+C
try {
  while (!/#ticket=/.test(out)) { if (p.exitCode !== null || Date.now() - t0 > 90_000) throw new Error('did not start:\n' + out); await new Promise((r) => setTimeout(r, 200)); }
  console.log(`started in ${Date.now() - t0} ms, page build included`); const url = `http://127.0.0.1:${port}`, ticket = /#ticket=([\w-]+)/.exec(out)[1];
  need((await fetch(url + '/')).status === 200, 'page is served'); const r = await fetch(url + '/pair', { method: 'POST', headers: { origin: url }, body: JSON.stringify({ ticket }) }); need(r.ok, 'sign-in link works');
  need(!r.headers.get('set-cookie'), 'no cookie'); const key = { 'x-jarvis-key': (await r.json()).key }, state = await (await fetch(url + '/api/state', { headers: key })).json(); console.log('keys:', state.secrets.backend, '|', hide(state.dataDir)); for (const h of state.health) console.log(hide(`  ${h.part}: ${h.status} ${h.detail ?? ''}`));
  if (process.platform === 'win32') need(state.secrets.backend === 'windows-credential-manager', 'keys use Windows Credential Manager');
  need((await fetch(url + '/api/state', { headers: { ...key, host: 'evil.test' } }).catch(() => ({ status: 421 }))).status !== 500, 'server stays up'); need((await fetch(url + '/api/safety/kill', { method: 'POST', headers: key })).status === 403, 'no Origin, no action');
  need(/already running/.test(execFileSync(process.execPath, ['scripts/start.mjs'], { cwd: root, env }).toString()), 'a second start reuses the first'); code = 0;
} catch (e) { const why = hide(String(e.message ?? e)); console.error(why); if (out) console.error(hide(out.slice(-3000))); if (!tally.failed) tally.add('the script itself', 'failed', why.split('\n')[0]); } // what my own Jarvis wrote, without the name of your home folder
finally {
  stop(); await new Promise((r) => (p.exitCode !== null ? r() : (p.on('exit', r), setTimeout(r, 6000)))); forget();
}
if (!process.env.CI && fs.existsSync(dir)) tally.left.push(`The data folder of the test could not be removed: ${hide(dir)}. Delete it.`);
tally.print(); process.exit(code);
