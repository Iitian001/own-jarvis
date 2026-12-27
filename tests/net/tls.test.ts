/** A network that puts itself in the middle of secure connections, or answers with its own page: nothing is ever sent there, and the sentence says what to do. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { reach } from '../../scripts/way.mjs';
import { toBrainError } from '../../server/providers/errors.ts';
import { BlockedAddress, Origin } from '../../server/providers/net.ts';
import { tempDir } from '../helpers.ts';

let secure: https.Server, plain: http.Server, got = 0; const port = (s: http.Server) => (s.address() as AddressInfo).port;
before(async () => {
  const d = tempDir(); execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'k.pem', '-out', 'c.pem', '-days', '2', '-subj', '/CN=portal.college'], { cwd: d, stdio: 'ignore' });
  secure = https.createServer({ key: fs.readFileSync(path.join(d, 'k.pem')), cert: fs.readFileSync(path.join(d, 'c.pem')) }, (_q, s) => { got++; s.end('{}'); }); plain = http.createServer((_q, s) => { s.end('<html>sign in'); }); for (const s of [secure, plain]) await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
});
after(() => { secure.close(); plain.close(); });
const words = async (o: Origin, plan: boolean) => { try { await o.request('/models', { headers: { authorization: 'Bearer secret' } }); } catch (e) { return toBrainError(e, { id: 'x', label: 'ChatGPT plan', plan }, (s) => s); } finally { o.close(); } assert.fail('it must not work'); };
test('a certificate of the network instead of the real one: refused before anything is sent', async () => { const e = await words(new Origin(new URL(`https://127.0.0.1:${port(secure)}`), 'loopback'), true); assert.equal(got, 0); assert.equal(e.kind, 'network'); assert.match(e.message, /did not send anything.*sign in there.*hotspot/); });
test('doctor says the same: reached, no internet, a certificate that is not the real one', async () => { assert.equal(await reach(`http://127.0.0.1:${port(plain)}/`, null), ''); assert.match(await reach('https://nowhere.invalid/', null), /There is no internet/); assert.match(await reach(`https://127.0.0.1:${port(secure)}/`, null), /open any page in your browser and sign in there/); assert.equal(got, 0); });
test('no secure answer at all', async () => { const e = await words(new Origin(new URL(`https://127.0.0.1:${port(plain)}`), 'loopback'), true); assert.equal(e.kind, 'network'); assert.match(e.message, /sign in there/); });
test('the network says that ChatGPT lives inside it', () => { const x = new BlockedAddress('api.openai.com now points somewhere else (10.1.1.1), so I did not connect.'); const e = toBrainError(x, { id: 'chatgpt', label: 'ChatGPT plan', plan: true }, (s) => s); assert.equal(e.kind, 'network'); assert.match(e.message, /sign in there/); assert.match(toBrainError(x, { id: 'y', label: 'Groq', plan: false }, (s) => s).message, /10\.1\.1\.1.*sign in there/); });
