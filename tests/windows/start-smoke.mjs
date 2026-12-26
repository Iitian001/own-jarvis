// Runs from the repo root on a real machine: "node tests/windows/start-smoke.mjs".
// Starts Jarvis the way the owner does, opens a page session, checks key storage and a clean stop. Exits non-zero on failure.
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis smoke ü ')), port = 47808;
const env = { ...process.env, JARVIS_DATA: dir, JARVIS_PORT: String(port), JARVIS_NO_BROWSER: '1' }; delete env.JARVIS_KEYSTORE;
const p = spawn(process.execPath, ['scripts/start.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
const need = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) throw new Error(what); }; const t0 = Date.now(); let code = 1;
try {
  while (!/#ticket=/.test(out)) { if (p.exitCode !== null || Date.now() - t0 > 90_000) throw new Error('did not start:\n' + out); await new Promise((r) => setTimeout(r, 200)); }
  console.log(`started in ${Date.now() - t0} ms, page build included`); const url = `http://127.0.0.1:${port}`, ticket = /#ticket=([\w-]+)/.exec(out)[1];
  need((await fetch(url + '/')).status === 200, 'page is served'); const r = await fetch(url + '/pair', { method: 'POST', headers: { origin: url }, body: JSON.stringify({ ticket }) }); need(r.ok, 'sign-in link works');
  need(!r.headers.get('set-cookie'), 'no cookie'); const key = { 'x-jarvis-key': (await r.json()).key }, state = await (await fetch(url + '/api/state', { headers: key })).json(); console.log('keys:', state.secrets.backend, '|', state.dataDir); for (const h of state.health) console.log(`  ${h.part}: ${h.status} ${h.detail ?? ''}`);
  if (process.platform === 'win32') need(state.secrets.backend === 'windows-credential-manager', 'keys use Windows Credential Manager');
  need((await fetch(url + '/api/state', { headers: { ...key, host: 'evil.test' } }).catch(() => ({ status: 421 }))).status !== 500, 'server stays up'); need((await fetch(url + '/api/safety/kill', { method: 'POST', headers: key })).status === 403, 'no Origin, no action');
  need(/already running/.test(execFileSync(process.execPath, ['scripts/start.mjs'], { cwd: root, env }).toString()), 'a second start reuses the first'); code = 0;
} catch (e) { console.error(String(e.message ?? e)); if (out) console.error(out.slice(-3000)); }
finally {
  if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F']); } catch { /* gone */ } } else p.kill('SIGINT');
  await new Promise((r) => (p.exitCode !== null ? r() : (p.on('exit', r), setTimeout(r, 6000))));
  if (process.platform === 'win32') { try { const { Entry } = createRequire(path.join(root, 'package.json'))('@napi-rs/keyring'); const { createHash } = await import('node:crypto'); new Entry('Jarvis', createHash('sha256').update(path.resolve(dir)).digest('hex').slice(0, 24)).deletePassword(); } catch { /* nothing saved */ } }
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* left in temp */ }
}
process.exit(code);
