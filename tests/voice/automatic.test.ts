/** Which hearing and voice a computer gets when the owner chose nothing. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automatic, usable } from '../../server/voice/module.ts';

test('16 GB get the best hearing, 8 GB the standard one, a weak computer the light one', () => {
  assert.deepEqual(automatic(16.9e9, 8), ['parakeet-v3', 'kokoro']); assert.deepEqual(automatic(8.4e9, 8), ['moonshine-base', 'kokoro']);
  for (const l of [automatic(4e9, 8), automatic(16.9e9, 2), automatic(16.9e9, 8, 1.3)]) assert.deepEqual(l, ['moonshine-tiny', 'piper-cori']);
});
test('until the best hearing is here, the standard one that is here stays in use', () => {
  const have = (...l: string[]) => (id: string): boolean => l.includes(id), best = automatic(16.9e9, 8);
  assert.deepEqual(usable(best, have('moonshine-base', 'kokoro', 'moonshine-tiny')), ['moonshine-base', 'kokoro']); assert.deepEqual(usable(best, have('parakeet-v3', 'kokoro')), best); assert.deepEqual(usable(best, have()), ['moonshine-tiny', 'piper-cori']);
});
