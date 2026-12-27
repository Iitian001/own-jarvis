/** Attacks on "nothing touches a closed database" (tests/core/closed.test.ts has what was meant): can the silence after the close let something run? */
import assert from 'node:assert/strict';
import test from 'node:test';
import { GateRefused } from '../../server/core/gate.ts';
import { testApp } from '../helpers.ts';
import { problems } from '../home.mjs';

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const late = (): number => problems.filter((p) => p.includes('used after it was closed')).length;
const ctx = (signal = new AbortController().signal) => ({ runId: 'r', origin: 'owner' as const, labels: { untrusted: false, private: false, urls: [], sites: [] }, signal });
const look = { tool: 't', args: {}, risk: 0 as const, kind: 'read' as const, reversible: true, preview: 'Look' }, send = { tool: 't', args: {}, risk: 3 as const, kind: 'send' as const, reversible: false, preview: 'Send it' };

test('a step that was let in before the close, and whose second look ends after it, does not run: nothing could be written down about it', async () => {
  const app = await testApp([]), { gate } = app.core; let ran = 0;
  const p = gate.execute(look, ctx(), () => { ran++; }, { recheck: async () => { await app.close(); return look; } });
  await assert.rejects(p, (e: unknown) => e instanceof GateRefused && e.code === 'stopped'); assert.equal(ran, 0); const before = late(); await nap(40); assert.equal(late(), before, problems.join('\n'));
});
test('a yes that comes late is refused: after the question ran out, after it was taken back, and after the close', async () => {
  const app = await testApp([]), { gate } = app.core, code = (p: Promise<unknown>) => p.then(() => 'ran', (e: unknown) => (e instanceof GateRefused ? e.code : 'crash'));
  // ran out of time
  const a = code(gate.authorize(send, ctx(), { ttlMs: 40 })); await nap(10); const q = gate.open()[0]!; assert.equal(await a, 'expired'); assert.equal(gate.answer(q.id, q.digest, true, 'click', false).ok, false);
  // the work was stopped while the question stood
  const stop = new AbortController(), b = code(gate.authorize(send, ctx(stop.signal))); await nap(10); const q2 = gate.open()[0]!; stop.abort(); assert.equal(await b, 'stopped'); assert.equal(gate.answer(q2.id, q2.digest, true, 'click', false).ok, false);
  // a yes for another action than the one that was asked
  const c = code(gate.authorize(send, ctx())); await nap(10); const q3 = gate.open()[0]!; assert.equal(gate.answer(q3.id, 'f'.repeat(64), true, 'click', false).ok, false); assert.equal(gate.open().length, 1, 'the question still stands');
  // Jarvis closes: the question ends as a no, and the yes that was on its way finds nothing
  await app.close(); assert.equal(await c, 'stopped'); const before = late(); assert.equal(gate.answer(q3.id, q3.digest, true, 'key', false).ok, false); assert.equal(late(), before, problems.join('\n'));
});
