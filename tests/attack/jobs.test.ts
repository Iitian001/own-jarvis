/** Planned jobs: the owner changes his mind while one is working, or a schedule hides how often it runs. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { openDb } from '../../server/core/db.ts';
import { defineModule } from '../../server/core/module.ts';
import schedule from '../../server/schedule/module.ts';
import { Scheduler } from '../../server/schedule/scheduler.ts';
import tools from '../../server/tools/module.ts';
import type { BrainService, Job, JobRun } from '../../shared/index.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { until } from '../swarm/kit.ts';

test('a routine that is deleted or turned off while it works stops at once and says nothing', async () => {
  let working = 0, stopped = 0, did = 0; const brain = defineModule({ id: 'fakebrain', register(c) {
    c.services.provide('brain', { agent: (o: Parameters<BrainService['agent']>[0]) => new Promise((ok, no) => { working++; const t = setTimeout(() => { did++; ok({ status: 'done', text: 'Done anyway', usage: { input: 0, output: 0 } }); }, 2500); o.run.signal.addEventListener('abort', () => { clearTimeout(t); stopped++; no(new Error('stopped')); }); }) } as unknown as BrainService);
  } }), app = await testApp([brain, tools, schedule]); try {
    app.core.settings.ownerPatch({ background: { enabled: true } }); const p = await pairedPage(app), s = await p.open(), due = async (title: string) => (await p.api<Job>('POST', '/api/jobs', { kind: 'act', title, text: 'work it out', when: { type: 'every', minutes: 15 } })).body, soon = (id: string) => app.db.prepare('update jobs set next_at=? where id=?').run(Date.now(), id);
    const a = await due('Deleted'); soon(a.id); await until(() => working === 1); assert.equal((await p.api('DELETE', `/api/jobs/${a.id}`)).status, 200); await until(() => stopped === 1);
    const b = await due('Off'); soon(b.id); await until(() => working === 2); assert.equal((await p.api('PATCH', `/api/jobs/${b.id}`, { enabled: false })).status, 200); await until(() => stopped === 2);
    const all = async () => (await p.api<{ jobs: Job[]; runs: JobRun[] }>('GET', '/api/jobs')).body; await until(async () => (await all()).runs.some((r) => r.jobId === b.id && r.state === 'failed')); assert.match((await all()).runs.find((r) => r.jobId === b.id)!.note!, /turned it off while it was working/);
    // Only another title: the work goes on.
    const c = await due('Kept'); soon(c.id); await until(() => working === 3); await p.api('PATCH', `/api/jobs/${c.id}`, { title: 'Renamed' }); await s.waitFor('reminder', (e) => e.jobId === c.id, 8000);
    assert.equal(did, 1); assert.deepEqual(s.events.filter((e) => e.type === 'reminder').map((e) => (e as { jobId?: string }).jobId), [c.id], 'nothing is told about work he stopped himself'); assert.equal((await all()).jobs.find((j) => j.id === b.id)!.fails, 0); s.close();
  } finally { await app.close(); }
});
test('a schedule that runs often for one hour a day is still too often', () => {
  const s = new Scheduler(openDb(path.join(tempDir(), 's.sqlite')), { fire: async () => {}, tell: () => {}, changed: () => {}, paused: () => false }, () => Date.parse('2026-12-20T09:54:00Z')), cron = (kind: 'act' | 'watch', c: string) => () => s.create({ kind, title: 't', text: 'x', when: { type: 'cron', cron: c, tz: 'UTC' }, ...(kind === 'watch' ? { watch: { source: 'disk', condition: 'changed' } } : {}) });
  assert.throws(cron('act', '*/5 9 * * *'), /too often/); assert.throws(cron('act', '55,58 9 * * *'), /too often/); assert.throws(cron('watch', '55,56 9 * * *'), /too often/); for (const c of ['0 9 * * *', '*/15 * * * *', '30 8 * * 1-5', '0 9,17 * * *', '0 0 29 2 *']) assert.doesNotThrow(cron('act', c), c); s.close();
});
