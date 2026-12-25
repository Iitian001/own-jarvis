/** Which question a real approval key answers, and when. The helper is armed with the question on show; its answer counts only for that same one, and only after the owner had time to see it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import { defineModule } from '../../server/core/module.ts';
import type { DisplayState } from '../../server/core/approval-keys.ts';
import { testApp } from '../helpers.ts';

type Q = { id: string; digest: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), LOOK = 760;
async function rig(o: { hands?: boolean; glass?: boolean } = {}) {
  let ready!: (q: Q | undefined) => void; const glass = { now: undefined as DisplayState | undefined, allowed: [] as (Q | undefined)[], more: [] as Q[], press: (_: Q & { yes: boolean }) => {}, changed: () => {} };
  const armed: (Q | undefined)[] = []; let press!: (a: Q & { yes: boolean }) => void;
  const app = await testApp([defineModule({ id: 'pretend', register(ctx: ModuleContext) { ctx.bindApprovalKeys!({ arm: (q) => { armed.push(q); if (o.hands !== false) ready(q); }, listen: (fn) => { press = fn; }, ready: (fn) => { ready = fn; } });
    if (o.glass) ctx.bindApprovalDisplay!({ showing: () => glass.now, allow: (q) => { glass.allowed.push(q); }, more: (q) => { glass.more.push(q); }, listen: (fn) => { glass.press = fn; }, changed: (fn) => { glass.changed = fn; } }); } })]);
  const ask = (tool: string, signal = new AbortController().signal) => { const r = { end: '' }; void app.core.gate.authorize({ tool, args: {}, risk: 3, kind: 'send', reversible: false, preview: tool }, { runId: 'r', origin: 'owner', labels: { untrusted: false, private: false, urls: [], sites: [] }, signal }).then(() => { r.end = 'ran'; }, () => { r.end = 'not'; }); return r; };
  const says = (q: Q | undefined, state: 'read' | 'unread' | 'failed') => { glass.now = q ? { id: q.id, digest: q.digest, state } : 'nothing'; glass.changed(); };
  return { app, armed, glass, says, ready: (q: Q | undefined) => ready(q), ask, press: (q: Q | undefined, yes = true) => press({ id: q?.id ?? '', digest: q?.digest ?? '', yes }), last: () => armed.at(-1), open: () => app.core.gate.open() };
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

test('the glass display shows the question: a yes by key counts only after all of it was read there, whichever program saw the key', async () => {
  for (const hands of [true, false]) {
    const r = await rig({ glass: true, hands }), notes: string[] = []; r.app.core.bus.on('notice', (e) => { notes.push(e.text); }); try {
      r.glass.now = 'nothing'; const a = r.ask('a'); await sleep(5); const [q] = r.open(); assert.ok(q); const press = (yes = true) => (hands ? r.press(q, yes) : r.glass.press({ id: q.id, digest: q.digest, yes }));
      await sleep(LOOK); press(); await sleep(5); assert.equal(a.end, '', 'the display has not said yet that it shows it');
      r.says(q, 'unread'); press(); await sleep(5); assert.equal(a.end, ''); assert.equal(r.glass.more.at(-1)?.id, q.id, 'the display scrolls on'); assert.match(notes.at(-1)!, /Scroll|window of Jarvis/);
      r.glass.now = undefined; r.glass.changed(); press(); await sleep(5); assert.equal(a.end, '', 'a display that went away does not make it read'); r.says({ ...q, digest: 'other' }, 'read'); press(); await sleep(5); assert.equal(a.end, '', 'another question was read');
      r.says(q, 'unread'); r.says(q, 'failed'); press(); await sleep(5); assert.equal(a.end, '');
      r.says(q, 'read'); press(); await sleep(5); assert.equal(a.end, 'ran');
      r.glass.now = 'nothing'; const b = r.ask('b'); await sleep(5); const [q2] = r.open(); r.says(q2, 'unread'); await sleep(LOOK); if (hands) r.press(q2, false); else r.glass.press({ ...q2!, yes: false }); await sleep(5); assert.equal(b.end, 'not', 'a no needs no reading');
    } finally { await r.app.close(); }
  }
});
test('a display that cannot draw the question leaves it to the page', async () => {
  const r = await rig({ glass: true }); try { r.glass.now = 'nothing'; const a = r.ask('a'); await sleep(5); const [q] = r.open(); r.says(q, 'failed'); await sleep(LOOK); r.press(q); await sleep(5); assert.equal(a.end, 'ran'); } finally { await r.app.close(); }
});
test('one path only: the display may answer by key while no helper is armed with the question, and never beside it', async () => {
  const r = await rig({ glass: true, hands: false }); try {
    r.glass.now = 'nothing'; const a = r.ask('a'); await sleep(5); const [q] = r.open(); assert.ok(q); r.says(q, 'read'); const at = { id: q.id, digest: q.digest }; assert.deepEqual(r.glass.allowed.at(-1), at); await sleep(LOOK);
    r.press(q); await sleep(5); assert.equal(a.end, '', 'the helper is not armed, so nothing it says counts');
    r.ready(at); assert.equal(r.glass.allowed.at(-1), undefined); r.glass.press({ ...at, yes: true }); r.glass.press({ ...at, yes: false }); await sleep(5); assert.equal(a.end, '', 'the helper is armed');
    r.ready(undefined); assert.deepEqual(r.glass.allowed.at(-1), at); r.glass.press({ ...at, yes: true }); await sleep(5); assert.equal(a.end, 'ran'); assert.equal(r.glass.allowed.at(-1), undefined);
  } finally { await r.app.close(); }
});
test('the key of the display has the same rules: this question, this digest, 700 ms on show', async () => {
  const r = await rig({ glass: true, hands: false }); try {
    r.glass.now = 'nothing'; const a = r.ask('a'); await sleep(5); const [q] = r.open(); assert.ok(q); r.says(q, 'read'); r.glass.press({ ...q, yes: true }); await sleep(5); assert.equal(a.end, '', 'too soon');
    await sleep(LOOK); r.glass.press({ id: q.id, digest: 'x', yes: true }); r.glass.press({ id: 'x', digest: q.digest, yes: true }); await sleep(5); assert.equal(a.end, ''); r.glass.press({ ...q, yes: true }); await sleep(5); assert.equal(a.end, 'ran');
  } finally { await r.app.close(); }
});
