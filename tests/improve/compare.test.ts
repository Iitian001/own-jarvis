import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, ROUNDS } from '../../server/improve/compare.ts';

/** Always the same row of accidents, so the test itself cannot fail by accident. */
const luck = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const run = (ms: number, r: () => number) => async (): Promise<number> => ms * (1 + r() * 0.15 + (r() > 0.8 ? 0.4 : 0));
test('the same code is never called faster, code that is twice as fast always is', async () => {
  let wrong = 0, right = 0; for (let s = 1; s <= 300; s++) { const r = luck(s * 7919); if ((await compare(run(10, r), run(10, r))).faster) wrong++; if ((await compare(run(10, r), run(5, r))).faster) right++; } assert.equal(wrong, 0); assert.equal(right, 300);
});
test('a computer that gets slower all the time favours nobody, and a hopeless case ends early', async () => {
  let n = 0; const slower = async (): Promise<number> => 10 * 1.06 ** n++; assert.equal((await compare(slower, slower)).faster, false); let calls = 0; const c = async (): Promise<number> => { calls++; return 5; }; const r = await compare(c, c); assert.equal(r.faster, false); assert.ok(calls < ROUNDS * 2);
});
