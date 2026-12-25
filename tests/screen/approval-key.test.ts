/** The helper's answer event reaches the gate. A made-up event without via hardware-key does nothing. Linux can run this with a pretend desk. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Hands, type Msg } from '../../server/screen/hands.ts';
import { screenModule } from '../../server/screen/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { tempDir, testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), LOOK = 760;

test('a hardware-key answer from the helper allows the open question; a fake via does not', async () => {
  const d = new FakeDesk(); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } })]);
  try {
    await controlOf(x.services)!.start();
    const ctx = { runId: 'r', origin: 'owner' as const, labels: { untrusted: false, private: false, urls: [], sites: [] }, signal: new AbortController().signal };
    const send = { tool: 't', args: {}, risk: 3 as const, kind: 'send' as const, reversible: false, preview: 'Send it' };
    const first = app.core.gate.authorize(send, ctx).then(() => 'ran', () => 'not');
    await sleep(20); assert.equal(d.armed, true, 'the helper is armed while the question is open');
    const [q] = app.core.gate.open(); assert.deepEqual(d.question, { q: q!.id, digest: q!.digest }, 'with this very question');
    d.emit('answer', { ev: 'answer', yes: true, via: 'hardware-key', ...d.question }); await sleep(20); assert.equal(app.core.gate.pending, 1, 'not in the first 700 ms');
    await sleep(LOOK); d.emit('answer', { ev: 'answer', yes: true, via: 'page', ...d.question }); await sleep(20); assert.equal(app.core.gate.pending, 1, 'only hardware-key counts');
    d.emit('answer', { ev: 'answer', yes: true, via: 'hardware-key' }); await sleep(20); assert.equal(app.core.gate.pending, 1, 'an answer to no question in particular does not count');
    const old = d.question; d.emit('answer', { ev: 'answer', yes: true, via: 'hardware-key', ...d.question });
    assert.equal(await first, 'ran'); await sleep(20); assert.equal(d.armed, false);

    const second = app.core.gate.authorize(send, ctx).then(() => 'ran', () => 'not');
    await sleep(LOOK); d.emit('answer', { ev: 'answer', yes: true, via: 'hardware-key', ...old }); await sleep(20); assert.equal(app.core.gate.pending, 1, 'the answer to the first one is not the answer to the second');
    d.emit('answer', { ev: 'answer', yes: false, via: 'hardware-key', ...d.question });
    assert.equal(await second, 'not');
  } finally { await app.close(); }
});

test('after the helper was started again it is armed with the question on show, not with an old one', async () => {
  const d = new FakeDesk(); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } })]);
  try {
    await controlOf(x.services)!.start(); const stop = new AbortController();
    const ask = (tool: string, signal: AbortSignal) => app.core.gate.authorize({ tool, args: {}, risk: 3, kind: 'send', reversible: false, preview: tool }, { runId: 'r', origin: 'owner', labels: { untrusted: false, private: false, urls: [], sites: [] }, signal }).catch(() => {});
    void ask('a', stop.signal); await sleep(5); void ask('b', new AbortController().signal); await sleep(5); const [, b] = app.core.gate.open(); stop.abort(); await sleep(5); assert.equal(d.question?.q, b!.id);
    d.armed = false; d.question = undefined; d.emit('watching', {}); await sleep(5); assert.deepEqual(d.question, { q: b!.id, digest: b!.digest });
  } finally { await app.close(); }
});

/** Both programs say "answer" as soon as they are armed. Runs in Node under the helper's name. */
const PRETEND = `const say = (m) => process.stdout.write(JSON.stringify(m) + '\\n'), watch = process.argv[2] === '--watch'; let buf = ''; process.stdin.on('end', () => process.exit(0));
say(watch ? { ev: 'watching' } : { ev: 'ready', pid: process.pid, tid: 1, tag: 1 });
process.stdin.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\\n')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (watch ? 'arm' in m : m.op === 'arm') say({ ev: 'answer', from: watch ? 'watcher' : 'hands', got: m, yes: true, via: 'hardware-key', q: m.q, digest: m.digest }); if (!watch) say({ id: m.id, ok: true, watched: true }); } });`;
test('the question goes to the hands only; the watcher learns that one is open, and nothing it says is an answer', async () => {
  const dir = tempDir(); fs.writeFileSync(path.join(dir, 'jarvis-hands.exe'), PRETEND); fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"commonjs"}');
  const h = new Hands({ bin: dir, wrap: process.execPath, skipCheck: true }), heard: Msg[] = []; h.on('answer', (m: Msg) => { heard.push(m); });
  try { await h.ensure(); await h.ask('arm', { on: true, q: 'one', digest: 'd1' }); await sleep(300); assert.deepEqual(heard.map((m) => [m.from, m.got.on, m.q, m.digest]), [['hands', true, 'one', 'd1']]); } finally { h.close(); }
});

const rustc = (() => { try { execFileSync('rustc', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('the key rules inside the helper and the glass display (native/windows-hands/src/keys.rs)', { skip: rustc ? false : 'needs Rust' }, () => {
  const out = path.join(tempDir(), 'keys'), src = path.join(import.meta.dirname, '../../native/windows-hands/src/keys.rs');
  execFileSync('rustc', ['--edition', '2021', '--test', '-A', 'dead_code', '-o', out, src], { stdio: 'pipe' }); assert.match(execFileSync(out, { encoding: 'utf8' }), /test result: ok\. \d{2,} passed; 0 failed/);
});
