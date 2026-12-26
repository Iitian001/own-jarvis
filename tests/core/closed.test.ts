/** After Jarvis has closed, nothing touches its database. What arrives late finds nothing to do: a helper that ends, a page whose socket closes, an event, a key, a tool or a run that finishes.
 *  On the laptop the first of these crashed a test at its very end (26 Dec 2026): "The database connection is not open", from the open questions that were looked up when the helper ended. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import type { ApprovalDisplay, ApprovalKeys, KeyAnswer, KeyQuestion } from '../../server/core/approval-keys.ts';
import { GateRefused } from '../../server/core/gate.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { pairedPage, testApp } from '../helpers.ts';
import { problems } from '../home.mjs';
import { FakeDesk } from '../screen/fake-desk.ts';

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** tests/home.mjs watches every database: a use after its close is written down, also one that the code around it catches. */
const late = (): number => problems.filter((p) => p.includes('used after it was closed')).length;
const ctx = (signal = new AbortController().signal) => ({ runId: 'r', origin: 'owner' as const, labels: { untrusted: false, private: false, urls: [], sites: [] }, signal });
const send = { tool: 't', args: {}, risk: 3 as const, kind: 'send' as const, reversible: false, preview: 'Send it' };

test('the helper ends after Jarvis has closed: no crash, and the database is left alone', async () => {
  const d = new FakeDesk(); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } })]); await controlOf(x.services)!.start();
  const asked = app.core.gate.authorize(send, ctx()).then(() => 'ran', (e: unknown) => (e instanceof GateRefused ? e.code : 'crash')); await nap(30); assert.equal(app.core.gate.open().length, 1);
  await app.close(); assert.equal(await asked, 'stopped', 'an open question ends with the close'); const before = late();
  // Windows ends the helper a moment after it was told to. It says so, and it may still say what it saw.
  assert.doesNotThrow(() => { d.emit('gone', {}); d.emit('watching', {}); d.emit('watcher_gone', {}); d.emit('answer', { via: 'hardware-key', yes: true, q: 'a', digest: 'b' }); d.emit('stopped', { why: 'esc esc' }); d.emit('front', {}); d.emit('paused', { why: 'owner' }); });
  await nap(60); assert.equal(late(), before, problems.join('\n'));
});

test('keys, the glass display, an event and a page that goes: all of them late, none of them reaches the database', async () => {
  let keys!: { ready: (q?: KeyQuestion) => void; say: (a: KeyAnswer) => void }, glass!: { changed: () => void; say: (a: KeyAnswer) => void }, x!: ModuleContext; const heard: string[] = [], gone: number[] = [], armed: unknown[] = [];
  const probe = defineModule({ id: 'probe', register(c) {
    x = c; const k = {} as typeof keys, g = {} as typeof glass; keys = k; glass = g;
    c.bindApprovalKeys?.({ arm: (q) => { armed.push(q); }, ready: (fn) => { k.ready = fn; }, listen: (fn) => { k.say = fn; } } satisfies ApprovalKeys);
    c.bindApprovalDisplay?.({ showing: () => undefined, changed: (fn) => { g.changed = fn; }, allow: () => {}, listen: (fn) => { g.say = fn; }, more: () => {} } satisfies ApprovalDisplay);
    // Every one of these looks into the database, as the real parts do.
    const look = (): number => (c.db.prepare('select count(*) n from approvals').get() as { n: number }).n;
    c.bus.on('notice', (e) => { heard.push(e.text); look(); }); c.bus.onAny(() => { look(); }); c.ws.onClose((conn) => { gone.push(conn.id); look(); });
    c.ws.onCustom('probe.ask', z.object({ type: z.literal('probe.ask') }), () => { heard.push('asked'); look(); });
  } });
  const app = await testApp([probe]), page = await (await pairedPage(app)).open(); await nap(30);
  app.core.bus.emit({ type: 'notice', level: 'info', text: 'before' }); assert.deepEqual(heard, ['before']);
  page.ws.send(JSON.stringify({ type: 'probe.ask' })); // on its way while Jarvis closes
  await app.close(); const before = late(), told = gone.length;
  assert.equal(told, 1, 'the part hears once that its page is gone, while the database is still open');
  assert.doesNotThrow(() => { keys.ready({ id: 'a', digest: 'b' }); keys.ready(); keys.say({ id: 'a', digest: 'b', yes: true }); glass.changed(); glass.say({ id: 'a', digest: 'b', yes: false }); });
  assert.doesNotThrow(() => app.core.bus.emit({ type: 'notice', level: 'info', text: 'after' })); assert.doesNotThrow(() => x.bus.emit({ type: 'stopped', why: 'late' }));
  x.bus.on('notice', () => { heard.push('a new listener'); }); x.bus.emit({ type: 'notice', level: 'info', text: 'again' });
  await nap(120); assert.equal(gone.length, told, 'not told a second time when the socket really ends'); assert.ok(!heard.includes('after') && !heard.includes('a new listener'), heard.join()); assert.equal(late(), before, problems.join('\n'));
});

test('the gate and the log after the close: nothing is asked, answered, run or written, and nobody crashes', async () => {
  const app = await testApp([]), { gate, audit, runs } = app.core, run = runs.create({ origin: 'owner' }); let ran = 0;
  const slow = gate.execute({ ...send, risk: 0, kind: 'read' }, ctx(), async () => { await nap(150); ran++; return 'late result'; }); // a step that is in the middle of its work
  await nap(20); const n = audit.add('owner', 'the last line', {}); await app.close(); const before = late();
  assert.deepEqual(gate.open(), []); assert.equal(gate.answer('a', 'b', true, 'key', false).ok, false); assert.equal(gate.pending, 0);
  await assert.rejects(gate.authorize(send, ctx()), (e: unknown) => e instanceof GateRefused && e.code === 'stopped'); await assert.rejects(gate.execute(send, ctx(), () => { ran += 10; }), GateRefused);
  assert.equal(await slow, 'late result', 'work that was under way ends, its line in the log is not written any more'); assert.equal(ran, 1);
  assert.equal(audit.add('owner', 'late', {}), n, 'no new line'); assert.doesNotThrow(() => run.finish('stopped')); assert.equal((await run.exec({ callId: 'c', name: 'nothing', input: {} })).ok, false);
  assert.equal(late(), before, problems.join('\n'));
});
