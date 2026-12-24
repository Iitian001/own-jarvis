import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { openDb } from '../../server/core/db.ts';
import type { JarvisModule } from '../../server/core/module.ts';
import schedule from '../../server/schedule/module.ts';
import { Scheduler, type Fired } from '../../server/schedule/scheduler.ts';
import tools from '../../server/tools/module.ts';
import type { Job, JobRun } from '../../shared/index.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';

const mk = (file: string, clock: () => number, fire: (f: Fired) => Promise<string | void> = async () => {}) => { const told: string[] = [], db = openDb(file), s = new Scheduler(db, { fire, tell: (j, w) => { told.push(`${j.title} ${w}`); }, changed: () => {}, paused: () => false }, clock); return { s, told, db }; };
const file = () => path.join(tempDir(), 's.sqlite'), daily = { type: 'cron', cron: '0 9 * * *', tz: 'Europe/London' } as const;
test('three days asleep: one late run, too old is told as missed', async () => {
  let now = Date.parse('2026-12-20T08:00:00Z'); const got: string[] = [], { s, told } = mk(file(), () => now, async (f) => { got.push(`${f.job.title} ${new Date(f.slot).toISOString()} ${f.late}`); });
  s.create({ kind: 'remind', title: 'brief', text: '', when: daily, graceMs: 4 * 864e5 }); s.create({ kind: 'remind', title: 'strict', text: '', when: daily, graceMs: 60e3 }); now += 3 * 864e5 + 2 * 36e5; await s.tick(); await s.tick();
  assert.deepEqual(got, ['brief 2026-12-20T09:00:00.000Z true']); assert.deepEqual(told, ['strict missed']); assert.equal(new Date(s.list()[0]!.nextAt!).toISOString(), '2026-12-24T09:00:00.000Z');
});
test('09:00 stays 09:00 when the clocks change', () => { const { s } = mk(file(), () => Date.parse('2027-03-27T12:00:00Z')); assert.equal(new Date(s.create({ kind: 'remind', title: 'x', text: '', when: daily }).nextAt!).toISOString(), '2027-03-28T08:00:00.000Z'); });
test('cut off in the middle: a reminder repeats, an action does not', async () => {
  const f = file(), now = Date.now(), a = mk(f, () => now + 1000, () => new Promise(() => {})); for (const kind of ['remind', 'act'] as const) a.s.create({ kind, title: kind, text: 'x', when: { type: 'once', at: now + 1500 } }); a.s.close();
  const b = mk(f, () => now + 2000, () => new Promise(() => {})); void b.s.tick(); b.s.close(); // the process dies here
  const got: string[] = [], c = mk(f, () => now + 3000, async (x) => { got.push(x.job.title); }); c.s.start(); await new Promise((r) => setTimeout(r, 50)); assert.deepEqual(got, ['remind']); assert.deepEqual(c.told, ['act interrupted']); c.s.close();
});
test('two copies never run the same slot; ten failures switch it off; too often is refused', async () => {
  const f = file(); let now = Date.now(), n = 0; const a = mk(f, () => now, async () => { n++; }), b = mk(f, () => now, async () => { n++; }); a.s.create({ kind: 'remind', title: 'o', text: '', when: { type: 'once', at: now + 10 } }); now += 20; await Promise.all([a.s.tick(), b.s.tick()]); assert.equal(n, 1);
  const c = mk(file(), () => now, async () => { throw new Error('site gone'); }); c.s.create({ kind: 'watch', title: 'w', text: '', when: { type: 'every', minutes: 5 }, watch: { source: 'disk', condition: 'changed' } }); for (let i = 0; i < 40 && c.s.list()[0]!.enabled; i++) { now += 864e5; await c.s.tick(); } assert.equal(c.s.list()[0]!.fails, 10); assert.deepEqual(c.told, ['w gave-up']); assert.equal(c.s.runs()[0]!.note, 'site gone');
  assert.throws(() => c.s.create({ kind: 'act', title: 't', text: 'x', when: { type: 'every', minutes: 5 } }), /too often/); assert.throws(() => c.s.create({ kind: 'remind', title: 't', text: 'x', when: { type: 'once', at: 5 } }), /passed/);
});
test('in the app: timer rings, watcher sees a file, routine needs background use, kill switch holds everything', async () => {
  const dir = tempDir(), asked: string[] = []; const brain: JarvisModule = { id: 'brain', register: (ctx) => { ctx.services.provide('brain', { send: async () => ({ turnId: '' }), complete: async () => ({ text: '', usage: { input: 0, output: 0 }, providerId: '', model: '' }), agent: async (o) => { asked.push(o.run.toolDefs().map((t) => t.name).join()); const r = await o.run.exec({ callId: `a${asked.length}`, name: 'calculate', input: { expression: '6*7' } }); return { status: 'done', text: `Result ${r.content[0]!.type === 'text' ? r.content[0]!.text : ''}`, usage: { input: 0, output: 0 } }; }, stream: async function* () {}, webSearch: async () => null, stop: () => {}, warm: () => {} }); } };
  const app = await testApp([brain, tools, schedule]); try {
    app.core.settings.ownerPatch({ files: { folders: [dir] } }); const p = await pairedPage(app), page = await p.open(), run = app.ctx.runs.create({ origin: 'owner' });
    const t = await run.exec({ callId: 't1', name: 'set_timer', input: { seconds: 1, label: 'Tea' } }); assert.equal(t.ok, true, JSON.stringify(t)); const e = await page.waitFor('reminder', (x) => x.title === 'Tea'); assert.equal(e.late, false);
    assert.equal((await run.exec({ callId: 'r1', name: 'remind', input: { text: 'Call Ana', when: 'tomorrow at 9' } })).ok, true); const jobs = async () => (await p.api<{ jobs: Job[]; runs: JobRun[] }>('GET', '/api/jobs')).body; assert.equal((await jobs()).jobs.filter((j) => j.enabled).length, 1); await app.core.runs.undo('r1'); assert.equal((await jobs()).jobs.filter((j) => j.enabled).length, 0);
    const w = await run.exec({ callId: 'w1', name: 'watch', input: { title: 'New file', what: 'file', target: dir, condition: 'contains invoice.pdf' } }); assert.equal(w.ok, true, JSON.stringify(w)); (await import('node:fs')).writeFileSync(path.join(dir, 'invoice.pdf'), 'x'); const saw = await page.waitFor('reminder', (x) => x.title === 'New file', 8000); assert.match(saw.text, /invoice\.pdf/);
    const j = (await p.api<Job>('POST', '/api/jobs', { kind: 'act', title: 'Sums', text: 'work it out', when: { type: 'once', at: Date.now() + 300 } })).body; const no = await page.waitFor('reminder', (x) => x.jobId === j.id); assert.match(no.text, /Background use/); assert.equal(asked.length, 0);
    app.core.settings.ownerPatch({ background: { enabled: true } }); const k = (await p.api<Job>('POST', '/api/jobs', { kind: 'act', title: 'Sums 2', text: 'work it out', when: { type: 'once', at: Date.now() + 300 } })).body; const yes = await page.waitFor('reminder', (x) => x.jobId === k.id); assert.match(yes.text, /42/); const had = asked[0]!.split(','); assert.ok(had.includes('web_search') && had.includes('calculate')); for (const x of ['trash_files', 'run_command', 'move_file', 'remember', 'close_app', 'remind']) assert.ok(!had.includes(x), x);
    assert.equal((await p.api<{ ok: boolean; says: string }>('POST', '/api/jobs/when', { text: 'every weekday 8:30' })).body.says, 'every weekday at 08:30'); assert.equal((await p.api('POST', '/api/jobs', { kind: 'watch', title: 'x', text: '', when: { type: 'every', minutes: 60 }, watch: { source: 'page:http://127.0.0.1/x', condition: 'changed' } })).status, 400);
    page.send({ type: 'kill' }); await page.waitFor('safety', (x) => x.state.halted); const h = (await p.api<Job>('POST', '/api/jobs', { kind: 'remind', title: 'Held', text: '', when: { type: 'once', at: Date.now() + 100 } })).body; await new Promise((r) => setTimeout(r, 1300)); assert.ok(!page.events.some((x) => x.type === 'reminder' && x.jobId === h.id)); page.send({ type: 'kill.release' }); await page.waitFor('reminder', (x) => x.jobId === h.id); page.close();
  } finally { await app.close(); }
});
