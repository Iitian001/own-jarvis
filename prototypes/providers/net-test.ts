import http from 'node:http'; import dns from 'node:dns'; import { parseBase, resolveClass, pinnedFetch, classify } from './net.ts';
const hits: any[] = []; const srv = http.createServer((q, r) => { hits.push([q.url, q.headers['x-api-key']]); if (q.url === '/v1/r') { r.writeHead(307, { location: 'http://localhost:1/x' }); return r.end(); } r.end('{"ok":1}'); }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r)); const port = (srv.address() as any).port;
for (const u of ['http://localhost:11434/v1/', '127.0.0.1:1234/v1', 'http://[::1]:80', 'http://2130706433/', 'http://0x7f.1/', 'http://[::ffff:127.0.0.1]/', 'http://169.254.169.254/latest', 'http://[::ffff:169.254.169.254]/', 'http://0.0.0.0:11434', 'http://192.168.1.20:11434/v1', 'http://100.101.1.2:11434', 'https://openrouter.ai/api/v1/chat/completions', 'http://openrouter.ai/api/v1', 'https://u:p@x.com', 'file:///etc/passwd', 'http://metadata.google.internal/'])
  try { const b = parseBase(u); console.log(u.padEnd(48), '->', b.href, await resolveClass(b)); } catch (e: any) { console.log(u.padEnd(48), '-> REJECT', e.message); }
const base = parseBase(`http://127.0.0.1:${port}/v1`); const f = pinnedFetch(base, 'loopback');
const t = async (l: string, p: Promise<any>) => console.log(l.padEnd(34), await p.then(async r => 'OK ' + await r.text(), e => 'REJECT ' + (e.cause?.message ?? e.message)));
await t('loopback ok', f(`http://127.0.0.1:${port}/v1/models`)); await t('redirect', f(`http://127.0.0.1:${port}/v1/r`, { headers: { 'x-api-key': 'S' } })); await t('other origin', f('http://127.0.0.1:1/x'));
// rebinding: name was public when saved, now answers 127.0.0.1
const real = dns.lookup; (dns as any).lookup = (h: any, o: any, cb: any) => cb(null, [{ address: '127.0.0.1', family: 4 }]);
await t('rebind public->loopback', pinnedFetch(new URL(`http://evil.example:${port}`), 'public')(`http://evil.example:${port}/v1/models`)); (dns as any).lookup = real;
console.log('hits', JSON.stringify(hits)); process.exit(0);
