import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowd, mindShape, picture, PLACES, sign } from '../../web/src/core/mind.ts';
import { placeOf, thoughtsIn, thoughtsOf } from '../../web/src/lib/thoughts.ts';
import type { Turn } from '../../web/src/lib/store.ts';

const turn = (o: Partial<Turn>): Turn => ({ id: 't', conversationId: 'c', runId: 'r', source: 'typed', started: 0, status: 'thinking', text: '', reasoning: '', tools: [], cards: [], ...o });
test('the mind is counted out quickly, is always the same, and holds no broken number', () => {
  const t0 = performance.now(), a = mindShape(52_000, 1500, 26), ms = performance.now() - t0; console.log(`# a full mind takes ${ms.toFixed(0)} ms`); assert.ok(ms < 1500, `${ms} ms`);
  assert.deepEqual(mindShape(500, 20, 8), mindShape(500, 20, 8)); for (const k of ['pos', 'nor', 'w', 'seed', 'lines'] as const) assert.ok(a[k].every(Number.isFinite), k); assert.equal(a.lines.length, 1500 * 25 * 10);
  for (const p of Object.values(PLACES)) assert.ok(Math.hypot(...p) < 1.3 && Math.hypot(...p) > .2); assert.ok(PLACES.see[0] > .6 && PLACES.plan[0] < -.5 && PLACES.move[1] > .5, 'seeing at the back, planning in front, moving at the top');
});
test('signs and pictures use every point and stay inside the stage', () => {
  for (const f of [sign('question', 3000), sign('mail', 3000), picture(new Uint8ClampedArray(40 * 30 * 4).fill(200), 40, 30, 3000)]) { assert.equal(f.pos.length, 9000); assert.ok(f.pos.every((v) => Number.isFinite(v) && Math.abs(v) < 1.3)); assert.ok(f.col.every(Number.isFinite)); }
  const red = new Uint8ClampedArray([255, 0, 0, 255]), p = picture(red, 1, 1, 10); assert.ok(p.col[0]! > 1 && p.col[1] === 0, 'a picture keeps its colours');
});
test('small minds for one to eight jobs never touch', () => {
  for (let n = 1; n <= 12; n++) { const { at, size } = crowd(n); assert.equal(at.length, Math.min(8, n)); for (const a of at) { assert.ok(Math.abs(a.x) + size < 1.25, `${n}: too wide`); for (const b of at) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= size * 2 - .01 || Math.abs(a.y - b.y) >= size * 1.4, `${n}: they touch`); } }
});
test('thoughts are only what was really thought and done', () => {
  assert.deepEqual(thoughtsOf(undefined), []); assert.deepEqual(thoughtsOf(turn({})), []);
  assert.deepEqual(thoughtsIn('**Looking at the drawing**\n\nI need to see it first.\n\n**Choosing the col'), ['Looking at the drawing'], 'half a heading is no thought yet');
  assert.deepEqual(thoughtsIn('The owner wants a table. It needs four columns. And then per'), ['The owner wants a table.', 'It needs four columns.']);
  assert.ok(thoughtsIn('**' + 'very long '.repeat(15) + '**')[0]!.length <= 94);
  const tool = (o: object) => ({ callId: 'a', runId: 'r', name: 'open_app', title: 'Open an app', preview: 'Paint', started: 0, ...o });
  const l = thoughtsOf(turn({ reasoning: '**One thing**\n**Two things**\n**Three things**', tools: [tool({}), tool({ callId: 'b', name: 'memory_search', title: 'Search memory', preview: '{"q":1}', done: { ok: false, ms: 1, summary: '', undoable: false } })] }));
  assert.deepEqual(l.map((t) => t.text), ['Two things', 'Three things', 'Open an app: Paint', 'Search memory']); assert.notEqual(l[0]!.at, l[1]!.at); assert.deepEqual(l.map((t) => !!t.dropped), [false, false, false, true]); assert.equal(l[2]!.live, true);
});
test('every step has its part of the mind', () => { for (const [t, p] of [['screen_look', 'see'], ['memory_search', 'recall'], ['mail_send', 'speak'], ['mail_read', 'recall'], ['paint_picture', 'move'], ['open_app', 'move'], ['calculate', 'choose'], ['something_new', 'move']] as const) assert.equal(placeOf(t), p, t); });
