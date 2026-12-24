/** Skills: a version that failed its tests may never be switched on, by whatever way round. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Skill } from '../../shared/index.ts';
import { runSandboxed } from '../../server/skills/sandbox.ts';
import { pairedPage } from '../helpers.ts';
import { world } from '../swarm/kit.ts';

const DRAFT = { name: 'double', kind: 'code', description: 'Double a number for the owner.', body: 'export default (a) => a.n * 2', tools: [] as string[], params: {}, tests: [{ args: { n: 2 }, expect: 5 }] };
test('a failed version cannot be switched on after a newer one was made, nor from older data', async () => {
  const x = await world(), p = await pairedPage(x.app); try {
    const make = async (d: object) => (await p.api<{ ok: boolean; skill: Skill }>('POST', '/api/skills', d)).body, on = async (sha: string) => (await p.api<{ ok: boolean; why?: string }>('PATCH', '/api/skills/double', { state: 'active', sha })).body;
    const bad = await make(DRAFT); assert.equal(bad.skill.state, 'draft'); const good = await make({ ...DRAFT, tests: [{ args: { n: 2 }, expect: 4 }] }); assert.equal(good.ok, true); const older = await on(bad.skill.sha); assert.equal(older.ok, false); assert.match(older.why!, /did not pass/);
    x.app.db.prepare("update skills set state='off' where sha=?").run(bad.skill.sha); const old = await on(bad.skill.sha); assert.equal(old.ok, false, 'an older Jarvis had put it away as "off"'); assert.match(old.why!, /did not pass/);
    assert.deepEqual(await on(good.skill.sha), { ok: true }); assert.equal(x.app.ctx.services.get('skills').summary().length, 1, 'the good one works as before');
  } finally { await x.end(); }
});
test('a long result with letters of several bytes arrives whole', async () => {
  const text = await runSandboxed({ track: <P>(p: P): P => p } as never, { code: 'export default () => "a" + "नमस्ते 😀 ü".repeat(30000)', args: {}, signal: AbortSignal.timeout(20_000), cpuMs: 2000 }) as string; assert.equal(text, 'a' + 'नमस्ते 😀 ü'.repeat(30000));
});
