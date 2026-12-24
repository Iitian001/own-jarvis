import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { readState } from '../../scripts/versions.mjs';
import { ADDED, call, GOOD, GRAM, IDEA, lab, LINE, newTest, plays } from './lab.ts';
import { wait } from './small.ts';

test('a change that breaks an old test is mended, and the different change needs a new yes', async () => {
  const l = await lab(); try {
    const wide = [call('code_edit', { path: GRAM, old: LINE, new: ADDED.replace('hide (?:all|everything)', 'hide .+') + LINE }), GOOD[2]!, { text: 'Done.' }], mend = [call('code_edit', { path: GRAM, old: 'hide .+', new: 'hide (?:all|everything)' }), { text: 'Done.' }]; let told = '';
    const p = plays([wide, mend]); l.plan.script((r, n) => { if (r.text.includes('WHAT THE TESTS PRINTED')) told = r.text; return p(r, n); }); const id = l.i.create(IDEA); await l.until(id, 'ready'); const a = await l.answer(true); await wait(() => p.rounds() === 2, 'mending'); await l.until(id, 'ready');
    assert.match(told, /known\.test\.ts[^]*<\/outside-text/); assert.equal(readState(l.dir).active, 0); const b = await l.answer(true); assert.notEqual(a.digest, b.digest); await l.until(id, 'waiting'); assert.equal(readState(l.dir).active, 1);
  } finally { await l.end(); }
});
test('a test that passes on the old code too proves nothing', async () => {
  const l = await lab(); try { const same = [call('code_edit', { path: GRAM, old: LINE, new: ADDED + LINE }), call('code_write', { path: 'tests/improved/hide.test.ts', text: newTest().replaceAll('hide everything', 'show the desktop') }), { text: 'Done.' }], p = plays([same, [{ text: 'Fine.' }]]); l.plan.script(p); const id = l.i.create(IDEA); await l.until(id, 'ready'); await l.answer(true); await wait(async () => (await l.one(id)).state === 'failed', 'refused', 90_000); assert.match((await l.one(id)).error!, /passes on the old code too/); assert.equal(readState(l.dir).active, 0); } finally { await l.end(); }
});
