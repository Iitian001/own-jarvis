import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import type { Swarm } from '../../server/swarm/engine.ts';
import { pairedPage, tempDir } from '../helpers.ts';
import { ended, j, PLAN, roleOf, story, world } from './kit.ts';

/** Runs until the given agent is talking to the model, then ends the process with no warning. */
async function crash(where: 'writer' | 'hands'): Promise<{ dir: string; id: string }> {
  const dir = tempDir(), p = fork(path.join(import.meta.dirname, 'crash-child.ts'), [dir, where], { execArgv: ['--import', 'tsx'], stdio: 'ignore' }); let id = '', at = false;
  await new Promise<void>((ok, no) => { const t = setTimeout(() => no(new Error('child took too long')), 20_000); p.on('message', (m: { id?: string; at?: string }) => { if (m.id) id = m.id; if (m.at) at = true; if (id && at) { clearTimeout(t); ok(); } }); p.on('exit', () => no(new Error('child ended early'))); });
  p.removeAllListeners('exit'); const gone = new Promise((r) => p.once('exit', r)); p.kill('SIGKILL'); await gone; return { dir, id };
}

test('killed while writing: waits for Continue, keeps the budget and labels, repeats no finished step', async () => {
  const { dir, id } = await crash('writer'), x = await world({ dir }); try {
    x.fake.script(story()); const s = x.app.ctx.services.get('swarm') as Swarm; let m = await ended(() => s.get(id)); assert.equal(m.state, 'needs-owner'); assert.match(m.error!, /Continue/); assert.equal(m.unsure, undefined); assert.equal(x.fake.requests.length, 0, 'nothing runs by itself while background work is off');
    const spent = m.spent.tokens; assert.ok(spent > 0, 'a crash does not refill the budget');
    s.resume(id); m = await ended(() => s.get(id)); assert.equal(m.state, 'done', m.error); assert.ok(m.spent.tokens > spent); assert.deepEqual([...new Set(x.fake.requests.map(roleOf))].sort(), ['checker', 'writer']); assert.equal(m.labels!.untrusted, true); assert.match(m.answer!, /3 confirmed/); assert.equal(m.spent.agents, 6);
  } finally { await x.end(); }
});

test('killed during an action: never done again by itself, even with background work on', async () => {
  const { dir, id } = await crash('hands'), x = await world({ dir }); try {
    x.fake.script(story((r, role) => (role === 'lead' ? j({ ...PLAN }) : undefined))); const s = x.app.ctx.services.get('swarm') as Swarm; let m = await ended(() => s.get(id)); assert.equal(m.state, 'needs-owner'); assert.equal(m.unsure, 'Set the volume to 3');
    x.app.core.settings.ownerPatch({ background: { enabled: true } }); s.recover(); assert.equal(s.get(id)!.state, 'needs-owner');
    const page = await pairedPage(x.app); assert.equal((await page.api('POST', `/api/missions/${id}/resume`, {})).status, 409, 'the owner must choose'); assert.equal((await page.api('POST', `/api/missions/${id}/resume`, { unsure: 'skip' })).status, 200);
    m = await ended(() => s.get(id)); assert.equal(m.state, 'done', m.error); assert.match(m.answer!, /told me to skip it/); assert.equal(x.fake.requests.length, 0);
  } finally { await x.end(); }
});

test('background work on: a cut-off mission goes on by itself after a normal restart', async () => {
  const dir = tempDir(), a = await world({ dir }); a.app.core.settings.ownerPatch({ background: { enabled: true } }); a.fake.script(story((_, role) => (role === 'writer' ? { chunks: Array.from({ length: 900 }, () => 'word '), gapMs: 50 } : undefined)));
  const id = (await (a.app.ctx.services.get('swarm') as Swarm).launch({ goal: 'Compare heat pumps', by: 'owner' })).id; while (!a.fake.requests.some((r) => roleOf(r) === 'writer')) await new Promise((r) => setTimeout(r, 10)); await a.app.stop(); await a.fake.stop();
  const b = await world({ dir }); try { b.fake.script(story()); const s = b.app.ctx.services.get('swarm') as Swarm; let m = s.get(id)!; for (let i = 0; i < 400 && m.state !== 'done'; i++) { await new Promise((r) => setTimeout(r, 20)); m = s.get(id)!; } assert.equal(m.state, 'done', m.error); } finally { await b.end(); }
});
