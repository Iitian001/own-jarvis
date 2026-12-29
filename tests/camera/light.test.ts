import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bright, middle, steady } from '../../web/src/lib/light.ts';

test('a camera that was just turned on is ready only when its light stands still', () => {
  // What the owner's laptop camera gave on 29 Dec 2026, one value each 120 ms: it rests near 130, then finds the face and jumps to 200.
  const seen = [49, 88, 111, 121, 129, 131, 166, 198, 198, 197, 197, 198, 198, 198, 198, 198, 199, 200], last: number[] = []; const at = seen.findIndex((v, i) => steady(last, v, i * 120));
  assert.ok(at >= 10, `ready at ${at * 120} ms`); assert.ok(at > 0 && seen[at]! > 190);
  const wild: number[] = []; assert.equal([100, 140, 90, 150, 100, 140].some((v, i) => steady(wild, v, 2000 + i * 120)), false, 'a light that flickers is not steady');
  const on: number[] = []; assert.deepEqual([120, 121, 120, 121].map((v, i) => steady(on, v, 9000 + i)), [false, false, false, true]);
});

test('the middle of five pictures drops the noise and somebody who walks through', () => {
  for (let n = 0; n < 2000; n++) { const v = Array.from({ length: 5 }, () => [Math.floor(Math.random() * 256)]); assert.equal(middle(v)[0], v.map((x) => x[0]!).sort((a, b) => a - b)[2]); }
  assert.equal(bright([10, 20, 30, 255, 50, 60, 70, 255]), 40);
});
