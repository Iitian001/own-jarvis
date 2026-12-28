/** A network where everything has to go through a proxy: Jarvis uses the one Windows knows, only for the internet, and never trusts a changed certificate. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net, { type AddressInfo } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, beforeEach, test } from 'node:test';
import { serverWay } from '../../scripts/way.mjs';
import { tempDir } from '../helpers.ts';

let proxy: http.Server, site: https.Server, local: http.Server, dir = '', seen: string[] = []; const port = (s: http.Server | https.Server): number => (s.address() as AddressInfo).port;
before(async () => {
  dir = tempDir(); execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'k.pem', '-out', 'c.pem', '-days', '2', '-subj', '/CN=api.far.example', '-addext', 'subjectAltName=DNS:api.far.example'], { cwd: dir, stdio: 'ignore' });
  site = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (q, s) => { s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ path: q.url })); });
  local = http.createServer((_q, s) => { s.end('"here"'); }); proxy = http.createServer((q, s) => { seen.push(q.url!); s.end('"through"'); });
  proxy.on('connect', (q, c: net.Socket) => { seen.push(q.url!); const t = net.connect(port(site), '127.0.0.1', () => { c.write('HTTP/1.1 200 OK\r\n\r\n'); t.pipe(c); c.pipe(t); }); t.on('error', () => c.destroy()); c.on('error', () => t.destroy()); }); // whatever name is asked for, only this proxy knows where it is
  for (const s of [site, local, proxy]) await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
});
after(() => { for (const s of [site, local, proxy]) { s.closeAllConnections(); s.close(); } }); beforeEach(() => { seen = []; });
/** Runs as the server does: a Node of its own, started by the starter. */
const run = (code: string, trust = true, on = true): Promise<string> => new Promise((ok) => {
  const f = path.join(dir, `t${Math.random()}.mts`), root = path.resolve(import.meta.dirname, '../..'), at = pathToFileURL(root).href; fs.writeFileSync(f, `import { takeWay } from '${at}/server/core/way.ts'; takeWay(); const { Origin, networkOf } = await import('${at}/server/providers/net.ts'), { safeGet, getJson } = await import('${at}/server/tools/net.ts'); const signal = AbortSignal.timeout(8000), out: string[] = []; const say = async (f: () => Promise<unknown>) => { try { out.push(String(await f())); } catch (e) { out.push('ERR ' + (e as Error).message); } };\n${code}\nconsole.log(out.join('\\n')); process.exit(0);`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/proxy/i.test(k) && k !== 'NODE_EXTRA_CA_CERTS')), p = spawn(process.execPath, ['--import', 'tsx', f], { cwd: root, env: { ...env, ...(on ? serverWay({ url: `http://127.0.0.1:${port(proxy)}`, no: ['*.inside.example'] }) : {}), ...(trust ? { NODE_EXTRA_CA_CERTS: path.join(dir, 'c.pem') } : {}), NODE_NO_WARNINGS: '1' } }); let s = ''; p.stdout.on('data', (d) => { s += d; }); p.stderr.on('data', (d) => { s += d; }); p.on('close', () => ok(s.trim()));
});
const ALL = `const o = new Origin(new URL('https://api.far.example/v1'), 'public'); await say(async () => (await o.request('/models')).text()); await say(async () => (await safeGet('https://api.far.example/page', { signal })).body); await say(async () => JSON.stringify(await getJson('https://api.far.example/json', { signal }))); await say(() => networkOf(new URL('https://api.far.example/v1')));`;

test('the model, a page and small services go through the proxy, also when only the proxy finds the name', async () => { const r = await run(ALL); assert.equal(r, '{"path":"/v1/models"}\n{"path":"/page"}\n{"path":"/json"}\npublic'); assert.deepEqual(seen, Array(3).fill('api.far.example:443')); });
test('without a proxy nothing changes: the name is not found', async () => { const r = await run(ALL, true, false); assert.doesNotMatch(r, /path/); assert.deepEqual(seen, []); });
test('this laptop and what the owner left out never go through the proxy', async () => { const r = await run(`await say(async () => (await fetch('http://127.0.0.1:${port(local)}/')).text()); await say(async () => (await new Origin(new URL('http://127.0.0.1:${port(local)}'), 'loopback').request('/')).text()); await say(async () => (await new Origin(new URL('https://x.inside.example'), 'public').request('/')).text());`); assert.match(r, /^"here"\n"here"\nERR .*ENOTFOUND/); assert.deepEqual(seen, []); });
test('the proxy opens the encryption with a certificate of its own: nothing is sent', async () => { const r = await run(ALL, false); assert.doesNotMatch(r, /path/); assert.match(r, /could not prove who it is|does not let me through safely/); });
test('a page without encryption whose name cannot be checked is not opened through the proxy', async () => { const r = await run(`await say(async () => (await safeGet('http://router.far.example/', { signal })).body);`); assert.match(r, /cannot reach router\.far\.example/); assert.deepEqual(seen, []); });
test('programs that Jarvis opens later do not get the proxy', async () => { assert.equal(await run(`out.push(Object.keys(process.env).filter((k) => /PROXY/i.test(k)).join());`), 'NO_PROXY'); });
test('no proxy in Windows: the server starts exactly as before', () => { assert.deepEqual(serverWay(null), {}); });
