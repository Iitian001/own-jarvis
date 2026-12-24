import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { openDb } from '../../server/core/db.ts';
import schedule from '../../server/schedule/module.ts';
import { Scheduler, type Fired } from '../../server/schedule/scheduler.ts';
import { nextOf, parseWhen, sayWhen } from '../../server/schedule/when.ts';
import tools from '../../server/tools/module.ts';
import type { Job } from '../../shared/index.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';

const tz = 'Europe/London', NOW = Date.parse('2026-12-24T10:30:00Z'), iso = (ms: number | null) => new Date(ms!).toISOString().slice(0, 16);
const mk = (file: string, clock: () => number, fire: (f: Fired) => Promise<string | void> = async () => {}) => { const told: string[] = [], db = openDb(file), s = new Scheduler(db, { fire, tell: (j, w) => { told.push(`${j.title} ${w}`); }, changed: () => {}, paused: () => false }, clock); return { s, told, db }; }, file = () => path.join(tempDir(), 's.sqlite');

test('every few days or weeks at a set time', () => {
  const four = (q: string, from = NOW) => { const p = parseWhen(q, tz, from); if (!p.ok) return p.why; let t = from; return [1, 2, 3, 4].map(() => iso((t = nextOf(p.when, t)!)).slice(5)).join(' ') + ' | ' + sayWhen(p.when, tz, from); };
  for (const [q, a] of [
    ['every 2 days at 9', '12-25T09:00 12-27T09:00 12-29T09:00 12-31T09:00 | every 2 days at 09:00, from 25 December'], ['every other day at 9pm', '12-24T21:00 12-26T21:00 12-28T21:00 12-30T21:00 | every 2 days at 21:00'],
    ['every 3rd day at 7:15 from 5 january', '01-05T07:15 01-08T07:15 01-11T07:15 01-14T07:15 | every 3 days at 07:15, from 5 January'], ['every other monday at 9', '12-28T09:00 01-11T09:00 01-25T09:00 02-08T09:00 | every 2 weeks on Monday at 09:00, from 28 December'],
    ['every 2 weeks on monday and thursday at 7pm', '12-24T19:00 01-04T19:00 01-07T19:00 01-18T19:00 | every 2 weeks on Monday and Thursday at 19:00'], ['every day at 9 starting monday', '12-28T09:00 12-29T09:00 12-30T09:00 12-31T09:00 | every day at 09:00, from 28 December'],
    ['every day from monday to friday at 9', '12-25T09:00 12-28T09:00 12-29T09:00 12-30T09:00 | every weekday at 09:00'], ['every 2nd day of the month', '01-02T09:00 02-02T09:00 03-02T09:00 04-02T08:00 | every month on day 2 at 09:00'],
  ] as const) assert.equal(four(q), a, q);
  assert.equal(four('every 2 days at 9', Date.parse('2027-03-26T12:00:00Z')).split(' |')[0], '03-27T09:00 03-29T08:00 03-31T08:00 04-02T08:00', 'the clocks change in between'); assert.equal(four('every 2 days at 1:30 am', Date.parse('2027-03-25T12:00:00Z')).split(' |')[0], '03-26T01:30 03-28T01:00 03-30T00:30 04-01T00:30', 'a time that does not exist that night rings right after');
  for (const q of ['every other month', 'every other weekend', 'every other year on 5 may', 'every 400 days at 9', 'every second friday of the month', 'every 2 days at 9 starting 5 december 2025', 'every 2 hours starting at 9']) assert.equal(parseWhen(q, tz, NOW).ok, false, `${q} must not turn into something else`);
});
test('the time is kept through a restart and a long sleep', async () => {
  const f = file(); let now = NOW; const p = parseWhen('every 3 days at 9', tz, now); assert.ok(p.ok); const got: string[] = [], a = mk(f, () => now); a.s.create({ kind: 'remind', title: 'plants', text: '', when: p.when }); a.s.close();
  now += 5 * 864e5; const b = mk(f, () => now, async (x) => { got.push(iso(x.slot)); }); await b.s.tick(); await b.s.tick(); assert.deepEqual(got, []); assert.deepEqual(b.told, ['plants missed']); assert.equal(iso(b.s.list()[0]!.nextAt), '2026-12-31T09:00');
  now = Date.parse('2026-12-31T09:00:01Z'); await b.s.tick(); assert.deepEqual(got, ['2026-12-31T09:00']); assert.equal(iso(b.s.list()[0]!.nextAt), '2027-01-03T09:00'); b.s.close();
});
test('the clock was years ahead for a moment: everything still rings on time, once', async () => {
  const f = file(); let now = NOW; const got: string[] = [], { s } = mk(f, () => now, async (x) => { got.push(`${x.job.title} ${iso(x.slot)}`); }), daily = { type: 'cron', cron: '0 11 * * *', tz } as const;
  s.create({ kind: 'remind', title: 'daily', text: '', when: daily }); s.create({ kind: 'remind', title: 'hourly', text: '', when: { type: 'every', minutes: 60 } }); s.create({ kind: 'remind', title: 'once', text: '', when: { type: 'once', at: NOW + 3 * 36e5 } }); s.create({ kind: 'act', title: 'act', text: 'x', when: { type: 'once', at: NOW + 3 * 36e5 } }); await s.beat();
  now = NOW + 4 * 365 * 864e5; await s.beat(); now += 20_000; await s.beat(); got.splice(0); now = NOW + 60_000; await s.beat(); assert.equal(got.length, 0);
  const next = Object.fromEntries(s.list().map((j) => [j.title, j.enabled ? iso(j.nextAt) : 'off'])); assert.deepEqual(next, { daily: '2026-12-24T11:00', hourly: '2026-12-24T11:30', once: '2026-12-24T13:30', act: 'off' });
  for (; now < NOW + 4 * 36e5; now += 30_000) await s.beat(); assert.deepEqual(got.filter((x) => !x.startsWith('hourly')), ['daily 2026-12-24T11:00', 'once 2026-12-24T13:30']); s.close();
  // The same when Jarvis starts after the clock was put right.
  const g = file(); now = NOW + 4 * 365 * 864e5; const a = mk(g, () => now); a.s.create({ kind: 'remind', title: 'daily', text: '', when: daily }); a.s.close(); now = NOW; const b = mk(g, () => now); b.s.start(); assert.equal(iso(b.s.list()[0]!.nextAt), '2026-12-24T11:00'); b.s.close();
  // A small correction never rings twice.
  const h = file(), n: number[] = []; now = Date.parse('2026-12-24T11:00:00Z') - 1000; const c = mk(h, () => now, async (x) => { n.push(x.slot); }); c.s.create({ kind: 'remind', title: 'd', text: '', when: daily }); await c.s.beat(); now += 1500; await c.s.beat(); now -= 1200; for (let i = 0; i < 5; i++) { now += 1000; await c.s.beat(); } assert.equal(n.length, 1); c.s.close();
});
test('after waking up: plain reminders ring at once, what needs the internet waits a moment', async () => {
  let now = NOW; const got: string[] = [], { s } = mk(file(), () => now, async (x) => { got.push(x.job.title); }); const at = NOW + 36e5; s.create({ kind: 'remind', title: 'plain', text: '', when: { type: 'once', at } }); s.create({ kind: 'act', title: 'news', text: 'x', when: { type: 'once', at } }); s.create({ kind: 'remind', title: 'briefing', text: '', when: { type: 'once', at }, tools: ['morning_briefing'] });
  await s.beat(); now = at + 600_000; await s.beat(); assert.deepEqual(got, ['plain']); now += 14_000; await s.beat(); assert.equal(got.length, 1); now += 2000; await s.beat(); assert.deepEqual(got.sort(), ['briefing', 'news', 'plain']); s.close();
});
test('through the page: every 2 days is saved, bad ones are refused', async () => {
  const app = await testApp([tools, schedule]); try {
    const p = await pairedPage(app), w = (await p.api<{ when: Job['when']; says: string }>('POST', '/api/jobs/when', { text: 'every 2 days at 9' })).body; assert.match(w.says, /^every 2 days at 09:00/); const j = await p.api<Job>('POST', '/api/jobs', { kind: 'remind', title: 'Plants', text: '', when: w.when }); assert.equal(j.status, 200); assert.deepEqual(j.body.when, w.when);
    for (const x of [{ days: 2 }, { days: 0, from: '2026-01-01' }, { days: 2, from: '2026-02-31' }]) assert.equal((await p.api('POST', '/api/jobs', { kind: 'remind', title: 'x', text: '', when: { type: 'cron', cron: '0 9 * * *', tz, ...x } })).status, 400, JSON.stringify(x));
    assert.equal((await p.api('POST', '/api/jobs', { kind: 'watch', title: 'x', text: '', when: { type: 'every', minutes: 60 }, watch: { source: 'disk://evil.com/share', condition: 'changed' } })).status, 400);
  } finally { await app.close(); }
});
