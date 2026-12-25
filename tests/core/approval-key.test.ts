/** Which question a real approval key answers, and when. The helper is armed with the question on show; its answer counts only for that same one, and only after the owner had time to see it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import { defineModule } from '../../server/core/module.ts';
import { testApp } from '../helpers.ts';

type Q = { id: string; digest: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), LOOK = 760;
async function rig() {
  const armed: (Q | undefined)[] = []; let press!: (a: Q & { yes: boolean }) => void;
  const app = await testApp([defineModule({ id: 'pretend', register(ctx: ModuleContext) { ctx.bindApprovalKeys!({ arm: (q) => { armed.push(q); }, listen: (fn) => { press = fn; } }); } })]);
  const ask = (tool: string, signal = new AbortController().signal) => { const r = { end: '' }; void app.core.gate.authorize({ tool, args: {}, risk: 3, kind: 'send', reversible: false, preview: tool }, { runId: 'r', origin: 'owner', labels: { untrusted: false, private: false, urls: [], sites: [] }, signal }).then(() => { r.end = 'ran'; }, () => { r.end = 'not'; }); return r; };
  return { app, armed, ask, press: (q: Q | undefined, yes = true) => press({ id: q?.id ?? '', digest: q?.digest ?? '', yes }), last: () => armed.at(-1), open: () => app.core.gate.open() };
}

test('the helper is armed with the id and digest of the question on show, and let go after the last one', async () => {
  const r = await rig(); try {
    const a = r.ask('a'); await sleep(5); const b = r.ask('b'); await sleep(5); const [qa, qb] = r.open(); assert.ok(qa && qb);
    assert.deepEqual(r.armed, [{ id: qa.id, digest: qa.digest }], 'a second question behind it changes nothing');
    await sleep(LOOK); r.press(qa); await sleep(5); assert.equal(a.end, 'ran'); assert.equal(b.end, ''); assert.deepEqual(r.last(), { id: qb.id, digest: qb.digest });
    await sleep(LOOK); r.press(qb, false); await sleep(5); assert.equal(b.end, 'not'); assert.equal(r.last(), undefined);
  } finally { await r.app.close(); }
});
test('a key meant for a question that has gone never answers the next one', async () => {
  const r = await rig(); try {
    const stop = new AbortController(); r.ask('a', stop.signal); await sleep(5); const [qa] = r.open(); const b = r.ask('b'); await sleep(LOOK); stop.abort(); await sleep(LOOK);
    r.press(qa); await sleep(5); assert.equal(b.end, ''); assert.equal(r.open().length, 1);
  } finally { await r.app.close(); }
});
test('only the question on show: not one waiting behind it, not another digest, not a key without a question', async () => {
  const r = await rig(); try {
    const a = r.ask('a'); await sleep(5); const b = r.ask('b'); await sleep(LOOK); const [qa, qb] = r.open(); assert.ok(qa && qb);
    r.press(qb); r.press({ id: qa.id, digest: qb.digest }); r.press({ id: qa.id, digest: '' }); r.press(undefined); await sleep(5);
    assert.deepEqual([a.end, b.end, r.open().length], ['', '', 2]);
  } finally { await r.app.close(); }
});
test('a question must be on show for 700 ms, also one that waited behind another', async () => {
  const r = await rig(); try {
    const a = r.ask('a'); await sleep(5); const b = r.ask('b'); await sleep(300); const [qa, qb] = r.open();
    r.press(qa); r.press(qa, false); await sleep(5); assert.equal(a.end, '', 'too soon, for yes and for no');
    await sleep(LOOK); r.press(qa); await sleep(5); assert.equal(a.end, 'ran');
    r.press(qb); await sleep(300); r.press(qb); await sleep(5); assert.equal(b.end, '', 'open for long, but on show only now');
    await sleep(LOOK); r.press(qb); await sleep(5); assert.equal(b.end, 'ran');
  } finally { await r.app.close(); }
});
test('the question on show is the one that came first, also when the clock was put back in between', async () => {
  const r = await rig(), real = Date.now; try {
    r.ask('a'); await sleep(5); const [qa] = r.open(); Date.now = () => real() - 60_000; r.ask('b'); await sleep(5); Date.now = real;
    assert.equal(r.open()[0]?.id, qa?.id); assert.equal(r.last()?.id, qa?.id);
  } finally { Date.now = real; await r.app.close(); }
});
