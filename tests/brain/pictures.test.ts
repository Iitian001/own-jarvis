/** What the model has looked at stays with it for a while. With three pictures kept, a finished scene was looked at 25 times (laptop, 28 Dec 2026). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trim } from '../../server/brain/loop.ts';

type Msgs = Parameters<typeof trim>[0];
test('the last eight pictures stay; an older one leaves a note that it was looked at, and calls keep their answers', () => {
  const look = (n: number): Msgs => [{ role: 'assistant', parts: [{ type: 'call', id: `c${n}`, name: 'look', args: '{}' }] }, { role: 'tool', parts: [{ type: 'result', id: `c${n}`, name: 'look', ok: true, content: [{ type: 'image', mediaType: 'image/jpeg', data: `p${n}a` }, { type: 'image', mediaType: 'image/jpeg', data: `p${n}b` }] }] }] as Msgs;
  const out = trim([{ role: 'user', parts: [{ type: 'text', text: 'build it' }] }, ...Array.from({ length: 6 }, (_, i) => look(i)).flat()], 400_000), blocks = out.flatMap((m) => m.parts).flatMap((p) => (p.type === 'result' ? p.content : []));
  assert.deepEqual(blocks.filter((b) => b.type === 'image').map((b) => (b as { data: string }).data), ['p2a', 'p2b', 'p3a', 'p3b', 'p4a', 'p4b', 'p5a', 'p5b']);
  assert.equal(blocks.length, 12); assert.match(JSON.stringify(blocks[0]), /looked at it already/); assert.equal(out.length, 13);
});
