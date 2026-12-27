import { test } from 'node:test';
import assert from 'node:assert/strict';
import { where } from './where.ts';
test('the time of a sentence is split into looks, facts, hands and what is ours, and nothing is counted twice', () => {
  const r = where({ n: 1, asked: 'x', doneMs: 1000, times: ['-50 watch 3', '100 list 200', '150 windows 20', '310 fact 10', '520 DID press 700 200', '600 list 0', '700 windows 5'] });
  assert.deepEqual([r.looks, r.facts, r.hands], [[1, 200], [1, 10], [1, 200]]); assert.equal(r.ours, 1000 - 200 - 10 - 200 - 5); assert.deepEqual(r.slow, []);
  assert.deepEqual(where({ n: 2, asked: 'y', doneMs: 900, times: ['100 list 400', '900 DID drag 300'] }).slow, ['a look 400', 'drag 300']);
});
