/** The counting of the ladder: what a level says must follow from its orders, and nothing may look faster or better than it was. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cover, parts, sum, table, type Level } from './ladder.ts';
import { LEVELS } from './ladder-levels.ts';
import { spoken } from './sound.ts';

const level = (n: number): Level => ({ n: 1, name: 'one', model: 'none is needed', orders: Array.from({ length: n }, () => ({ say: 'open Paint', budget: 1000, right: () => true as const })), held: [] });
const line = (more: object = {}): never => ({ say: 'x', heard: 'x', way: 'recipe', answer: '', right: true, ms: 800, budget: 1000, parts: { hearing: 300, looks: 200, keys: 100, rest: 200 }, steps: [], times: [], ...more }) as never;
test('time that is covered twice counts once', () => {
  assert.equal(cover([[0, 10], [5, 20], [30, 40]], 0, 35), 25); assert.equal(cover([[0, 10]], 0, 10, [[2, 4]]), 8); assert.equal(cover([[-5, 5], [50, 60]], 0, 20), 5);
  assert.deepEqual(parts(1000, 1300, 2000, [{ at: 1500, ms: 100 }], [{ at: 1450, ms: 100 }, { at: 1600, ms: 200 }]), { hearing: 300, looks: 250, keys: 100, rest: 350 }); assert.equal(parts(1000, 900, 1100, [], []).hearing, 0);
});
test('a level passes only with every order right, in time, without a false "done" and without a wrong question', () => {
  assert.equal(sum(level(2), false, [line(), line()]).passed, true); assert.equal(sum(level(3), false, [line(), line()]).passed, false, 'the stage broke before the last order');
  for (const [bad, what] of [[{ right: false }, 'right'], [{ ms: 1001 }, 'late'], [{ ms: undefined }, 'late'], [{ lie: true }, 'lies'], [{ badQuestion: true }, 'badQuestions']] as const) { const r = sum(level(2), false, [line(), line(bad)]); assert.equal(r.passed, false, what); if (what !== 'right') assert.equal(r[what], 1); }
  const r = sum(level(3), false, [line({ ms: 100 }), line({ ms: 900 }), line({ ms: 300 })]); assert.deepEqual([r.median, r.slowest], [300, 900]); assert.match(table([r]), /PASS +3 +3 +0 +0 \(0\) +0 +0\.30 +0\.90/);
});
test('twelve levels, each with a second wording that is not the first one', () => {
  assert.deepEqual(LEVELS.map((l) => l.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]); for (const l of LEVELS) { assert.ok(l.model.length > 10, l.name); assert.ok(l.orders.length && l.held.length === l.orders.length, l.name); const said = new Set(l.orders.map((o) => o.say)); for (const o of [...l.orders, ...l.held]) assert.ok(o.budget >= 300, o.say); if (l.n > 1) assert.ok(l.held.filter((o) => said.has(o.say)).length <= l.held.length / 2, l.name); }
});
test('the clock starts at the last word, not at the soft breath after it', () => {
  // Measured on saved lines of the voice: until how many ms the sound is louder than 0.1, 0.05, 0.03, 0.02 and 0.01.
  for (const [line, ...ends] of [['Write the title Our trip to Goa.', 1700, 1751, 1752, 2288, 2411], ['Save it as Goa trip.', 1342, 1475, 1541, 1915, 2038], ['Show it with colours.', 1074, 1099, 1206, 1656, 1729]] as const) {
    const pcm = new Float32Array(24 * 2600); [0.2, 0.06, 0.035, 0.022, 0.012].forEach((loud, i) => { for (let n = 24 * (i ? ends[i - 1]! : 0); n < 24 * ends[i]!; n++) pcm[n] = n % 2 ? loud : -loud; });
    assert.equal(spoken(pcm), 24 * ends[2], line);
  }
  assert.equal(spoken(new Float32Array(100)), 0);
});
