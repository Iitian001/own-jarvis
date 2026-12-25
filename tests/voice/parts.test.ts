import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { defineModule } from '../../server/core/module.ts';
import voice from '../../server/voice/module.ts';
import { ModelStore, type ModelFile } from '../../server/voice/models.ts';
import { remoteStt, remoteTts, unwav, wav } from '../../server/voice/remote.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';

const listen = async (h: http.RequestListener) => { const s = http.createServer(h); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); return { s, url: `http://127.0.0.1:${(s.address() as { port: number }).port}` }; };
test('downloads: a cut connection carries on, damaged files are refused, a second start needs no network', async () => {
  const data = randomBytes(600_000), ranges: (string | undefined)[] = []; let cut = true, bad = false;
  const { s, url } = await listen((q, r) => { const from = Number(/bytes=(\d+)/.exec(q.headers.range ?? '')?.[1] ?? 0), body = bad ? randomBytes(data.length) : data; ranges.push(q.headers.range); r.writeHead(from ? 206 : 200, { 'content-length': body.length - from }); if (cut) { cut = false; r.write(body.subarray(0, 250_000), () => setTimeout(() => r.destroy(), 30)); } else r.end(body.subarray(from)); });
  const dir = tempDir(), files: ModelFile[] = [{ path: 'a.bin', url: url + '/a', size: data.length, sha256: createHash('sha256').update(data).digest('hex') }], store = new ModelStore(dir, () => files); const seen: number[] = [];
  await store.ensure(['browser'], (p) => seen.push(p)); assert.equal(ranges.length, 2); assert.ok(ranges[1], 'asked for the rest only'); assert.ok(fs.readFileSync(path.join(dir, 'browser/a.bin')).equals(data)); assert.equal(seen.at(-1), 100); assert.deepEqual([...seen].sort((a, b) => a - b), seen);
  assert.ok(store.has('browser')); await store.ensure(['browser']); assert.equal(ranges.length, 2);
  bad = true; const store2 = new ModelStore(tempDir(), () => files); const ac = new AbortController(); const p = store2.ensure(['browser'], undefined, ac.signal); setTimeout(() => ac.abort(new Error('enough')), 900); await assert.rejects(p); assert.ok(!store2.has('browser')); assert.ok(!fs.existsSync(path.join(store2.folder('browser'), 'a.bin'))); s.close();
});
test('WAV round trip, and speech over an OpenAI-style address', async () => {
  const r = unwav(wav(Float32Array.of(0, 0.5, -0.5), 24000)); assert.equal(r.rate, 24000); assert.ok(Math.abs(r.samples[1]! - 0.5) < 1e-3);
  let seen = ''; const { s, url } = await listen((q, res) => { const c: Buffer[] = []; q.on('data', (d: Buffer) => c.push(d)); q.on('end', () => { seen += `${q.url} ${q.headers.authorization} ${Buffer.concat(c).toString('latin1').slice(0, 400)}\n`; if (q.url === '/v1/audio/speech') res.end(wav(new Float32Array(100), 16000)); else if (q.url === '/v1/audio/transcriptions') res.end('{"text":" hello "}'); else { res.writeHead(302, { location: 'http://example.com/' }); res.end(); } }); });
  const e = { baseURL: url + '/v1/', key: 'k1', model: 'm' }; assert.equal(await remoteStt(e).transcribe(new Float32Array(1600)), 'hello'); assert.equal((await remoteTts(e).speak('hi', { voice: '', speed: 1 })).rate, 16000); assert.match(seen, /Bearer k1/); assert.match(seen, /"input":"hi"/);
  await assert.rejects(remoteStt({ ...e, baseURL: url + '/moved' }).transcribe(new Float32Array(10))); s.close();
});
test('routes: only the listed files, keys never come back, plain http only at home', async () => {
  const app = await testApp([voice], undefined, { modelsDir: tempDir() }); try {
    const p = await pairedPage(app); const info = await p.api<{ status: { state: string; parts: object }; voices: { id: string; ready: boolean }[]; needMb: number }>('GET', '/api/voice'); assert.equal(info.status, 200); assert.equal(info.body.status.state, 'off'); assert.ok(info.body.voices.length > 5 && info.body.voices.every((v) => !v.ready)); assert.ok(info.body.needMb > 100);
    const health = app.core.health.list(), voiceH = health.find((h) => h.part === 'voice'), startH = health.find((h) => h.part === 'start'); assert.match(voiceH?.detail ?? '', /voice files are not on this laptop yet/); assert.equal(voiceH?.status, 'needs-setup'); assert.ok(startH?.detail?.includes(`Node ${process.versions.node}`)); assert.match(startH?.detail ?? '', /WebView2/);
    assert.equal((await fetch(app.url + '/api/voice/files/hey_jarvis.onnx')).status, 401); for (const n of ['..%2f..%2fpackage.json', 'constructor', 'speed.json', 'hey_jarvis.onnx']) assert.equal((await p.api('GET', `/api/voice/files/${n}`)).status, 404, n); // hey_jarvis: allowed, but not downloaded here
    assert.equal((await p.api('PUT', '/api/voice/remote', { stt: { baseURL: 'http://evil.example/v1', model: 'm' } })).status, 400); assert.equal((await p.api('PUT', '/api/voice/remote', { stt: { baseURL: 'http://127.evil.example/v1', model: 'm' } })).status, 400);
    const put = await p.api('PUT', '/api/voice/remote', { stt: { baseURL: 'https://api.example.com/v1', model: 'm', key: 'very-secret-1' } }); assert.equal(put.status, 200); assert.ok(!JSON.stringify(put.body).includes('very-secret')); assert.ok(!JSON.stringify((await p.api('GET', '/api/voice')).body).includes('very-secret'));
    await p.api('PUT', '/api/voice/remote', { stt: { baseURL: 'https://other.example.com/v1', model: 'm' } }); assert.equal(((await p.api<{ remote: { stt: { hasKey: boolean } } }>('GET', '/api/voice')).body).remote.stt.hasKey, false, 'a key stays with its own address');
  } finally { await app.close(); }
});
test('voice leaves reminders and nudges to the schedule: nothing twice, nothing in quiet hours', async () => {
  const said: string[] = [], ear = defineModule({ id: 'ear', register(ctx) { ctx.services.get('voice').say = (t) => { said.push(t); }; } });
  const app = await testApp([voice, ear], undefined, { modelsDir: tempDir() }); try {
    app.core.bus.emit({ type: 'reminder', jobId: 'j', slot: 1, title: 'Tea', text: 'It is ready', late: false }); app.core.bus.emit({ type: 'nudge', id: 'n', level: 'spoken', text: 'Rain at five', topic: 'weather' }); assert.deepEqual(said, []);
  } finally { await app.close(); }
});
