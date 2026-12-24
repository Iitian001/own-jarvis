import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readState } from '../../scripts/versions.mjs';
import { call, GOOD, GRAM, IDEA, lab, plays } from './lab.ts';
import { wait } from './small.ts';

test('the plan runs out half-way: it pauses with the work done so far and goes on later', async () => {
  const l = await lab(); try {
    const p = plays([GOOD]); l.plan.script((r, n) => { if (r.toolNames.includes('code_edit') && r.toolOutputs.length === 2) l.plan.limit = 'http'; return p(r, n); }); const id = l.i.create(IDEA); const u = await l.until(id, 'paused'); assert.equal(u.paused!.why, 'limit'); assert.match(fs.readFileSync(path.join(l.i.copies.work(id), GRAM), 'utf8'), /hide \(\?:all/);
    l.plan.limit = undefined; let told = ''; const rest = plays([[GOOD[2]!, call('code_check', {}), GOOD[4]!]]); l.plan.script((r, n) => { if (r.toolNames.includes('code_edit') && !told) told = r.text; return rest(r, n); });
    assert.deepEqual((await l.page.api('POST', `/api/improve/updates/${id}`, { do: 'go' })).body, { ok: true }); await l.until(id, 'ready'); assert.match(told, /YOUR WORK SO FAR[^]*grammar\.ts/);
  } finally { await l.end(); }
});
test('the daily limit pauses it, and raising it goes on', async () => {
  const l = await lab(); try { await l.set({ improve: { tokensPerDay: 2000 } }); l.plan.script(plays([GOOD.map((s) => ({ ...s, usage: { input: 900, output: 100 } }))])); const id = l.i.create(IDEA); const u = await l.until(id, 'paused'); assert.equal(u.paused!.why, 'tokens'); await l.set({ improve: { tokensPerDay: 500_000 } }); await l.until(id, 'ready'); } finally { await l.end(); }
});
test('Stop ends the coder and the tests; it goes on only when the owner says so', async () => {
  const l = await lab(); try {
    l.plan.script(plays([[{ ...GOOD[0]!, firstMs: 3000 }, ...GOOD.slice(1)]])); const id = l.i.create(IDEA); await wait(() => l.plan.active > 0 || l.plan.requests.length > 0, 'the coder works'); l.s.send({ type: 'stop.all' }); const u = await l.until(id, 'paused'); assert.equal(u.paused!.why, 'stopped'); await new Promise((r) => setTimeout(r, 400)); assert.equal((await l.one(id)).state, 'paused');
    l.plan.script(plays([GOOD])); l.i.act(id, 'go'); await l.until(id, 'ready'); await l.answer(true); await wait(async () => (await l.one(id)).state === 'testing' && /old and the new|Running all/.test((await l.one(id)).doing ?? ''), 'tests run'); l.s.send({ type: 'kill' }); assert.equal((await l.until(id, 'paused')).paused!.why, 'stopped'); assert.equal(readState(l.dir).active, 0);
    assert.notEqual((await l.page.api('POST', `/api/improve/updates/${id}`, { do: 'go' })).status, 200); l.s.send({ type: 'kill.release' }); await wait(() => !l.app.ctx.safety.state.halted, 'on again'); l.i.act(id, 'go'); await l.until(id, 'waiting'); assert.equal(l.app.core.gate.open().length, 0); // the yes for these files still counts
  } finally { await l.end(); }
});
