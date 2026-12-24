import { randomUUID } from 'node:crypto';
import type { Job, JobRun, JobWhen, NewJob } from '../../shared/index.ts';
import type { Db } from '../core/db.ts';
import { nextOf } from './when.ts';

type Row = { id: string; kind: Job['kind']; title: string; when_json: string; text: string; watch: string | null; tools: string | null; grace_ms: number; next_at: number | null; enabled: number; fails: number; created: number };
const pub = (r: Row): Job => ({ id: r.id, kind: r.kind, title: r.title, when: JSON.parse(r.when_json) as JobWhen, text: r.text, ...(r.watch ? { watch: JSON.parse(r.watch) as NonNullable<Job['watch']> } : {}), ...(r.tools ? { tools: JSON.parse(r.tools) as string[] } : {}), graceMs: r.grace_ms, nextAt: r.next_at, enabled: !!r.enabled, fails: r.fails, created: r.created });
const HOUR = 3600e3, GIVE_UP = 10;
export type Fired = { job: Job; slot: number; late: boolean; /** aborted when the owner deletes the job or turns it off while it works */ signal: AbortSignal };
export type Hooks = {
  /** Does the job. The text is kept as its result. */
  fire(f: Fired): Promise<string | void>;
  /** Something the owner should know: a missed, cut off or switched off job. */
  tell(job: Job, what: 'missed' | 'interrupted' | 'gave-up' | 'failed', slot: number, why?: string): void;
  changed(): void; paused(): boolean;
};

/** Thrown by fire(): it cannot be done right now, and nothing was started. The slot waits until go() is called. */
export class NotNow extends Error {}
/**
 * Jobs live in the database, so they survive a restart. A slot is claimed in one transaction before it runs, so it never runs twice.
 * After sleep one late run happens, not one per missed slot. Reminders may repeat after a crash; actions never do.
 */
export class Scheduler {
  private db: Db; private h: Hooks; private clock: () => number; private owner = randomUUID(); private timer?: NodeJS.Timeout; private busy = new Map<string, AbortController>(); private closed = false; private last = 0; private online = 0;
  constructor(db: Db, h: Hooks, clock: () => number = Date.now) { this.db = db; this.h = h; this.clock = clock; }
  list(): Job[] { return (this.db.prepare('select * from jobs order by enabled desc, next_at is null, next_at').all() as Row[]).map(pub); }
  get(id: string): Job | undefined { const r = this.db.prepare('select * from jobs where id=?').get(id) as Row | undefined; return r && pub(r); }
  runs(max = 60): JobRun[] { return (this.db.prepare('select * from fires order by started desc limit ?').all(max) as { job_id: string; slot: number; state: JobRun['state']; started: number; ended: number | null; note: string | null }[]).map((r) => ({ jobId: r.job_id, slot: r.slot, state: r.state, started: r.started, ...(r.ended ? { ended: r.ended } : {}), ...(r.note ? { note: r.note } : {}) })); }

  private check(kind: Job['kind'], w: JobWhen): number {
    let n: number | null; try { n = nextOf(w, this.clock()); } catch { throw new Error('That schedule is not valid.'); } if (n === null) throw new Error('That time has already passed.');
    const least = kind === 'watch' ? 5 : kind === 'act' ? 15 : 1, gap = w.type === 'every' ? w.minutes : w.type === 'cron' ? this.closest(w, n) : Infinity; if (gap < least) throw new Error(`That is too often. The shortest time for this is ${least} ${least === 1 ? 'minute' : 'minutes'}.`); return n;
  }
  /** Minutes between the two nearest of the next times. The first two alone say little: "every 5 minutes between 9 and 10" can start with a gap of a day. */
  private closest(w: JobWhen, from: number): number { let least = Infinity, at = from; for (let i = 0; i < 80; i++) { const n = nextOf(w, at); if (n === null) break; least = Math.min(least, (n - at) / 60_000); at = n; } return least; }
  create(j: NewJob): Job {
    const next = this.check(j.kind, j.when), id = randomUUID().slice(0, 8), now = this.clock(); if (!j.title.trim()) throw new Error('A title is needed.'); if ((this.db.prepare('select count(*) from jobs where enabled=1').pluck().get() as number) >= 300) throw new Error('There are already 300 schedules. Remove some first.');
    const grace = j.graceMs ?? (j.kind === 'act' ? HOUR : j.when.type === 'once' ? 7 * 24 * HOUR : 6 * HOUR);
    this.db.prepare('insert into jobs(id,kind,title,when_json,text,watch,tools,grace_ms,next_at,enabled,fails,created) values(?,?,?,?,?,?,?,?,?,1,0,?)').run(id, j.kind, j.title.trim().slice(0, 200), JSON.stringify(j.when), j.text, j.watch ? JSON.stringify(j.watch) : null, j.tools ? JSON.stringify(j.tools) : null, grace, j.kind === 'watch' ? now + 1000 : next, now);
    this.h.changed(); return this.get(id)!;
  }
  update(id: string, p: Partial<Pick<Job, 'title' | 'text' | 'when' | 'enabled'>>): boolean {
    const j = this.get(id); if (!j) return false; const when = p.when ?? j.when, on = p.enabled ?? (p.when ? true : j.enabled); let next = j.nextAt; if (p.when || (on && !j.enabled)) next = this.check(j.kind, when);
    this.db.prepare('update jobs set title=?, text=?, when_json=?, enabled=?, next_at=?, fails=case when ? then 0 else fails end where id=?').run(p.title?.trim() || j.title, p.text ?? j.text, JSON.stringify(when), on ? 1 : 0, on ? next : null, on && !j.enabled ? 1 : 0, id); if (p.enabled === false) this.busy.get(id)?.abort(); this.h.changed(); return true;
  }
  cancel(id: string): Job | undefined { const j = this.get(id); if (!j) return undefined; this.busy.get(id)?.abort(); this.db.transaction(() => { this.db.prepare('delete from fires where job_id=?').run(id); this.db.prepare('delete from jobs where id=?').run(id); })(); this.h.changed(); return j; }
  /** Undo of cancel: the same job again. */
  putBack(j: Job): void { let next: number | null = null; try { next = nextOf(j.when, this.clock()); } catch { /* stays off */ } this.db.prepare('insert or ignore into jobs(id,kind,title,when_json,text,watch,tools,grace_ms,next_at,enabled,fails,created) values(?,?,?,?,?,?,?,?,?,?,?,?)').run(j.id, j.kind, j.title, JSON.stringify(j.when), j.text, j.watch ? JSON.stringify(j.watch) : null, j.tools ? JSON.stringify(j.tools) : null, j.graceMs, next, next === null ? 0 : j.enabled ? 1 : 0, j.fails, j.created); this.h.changed(); }
  saveWatch(id: string, last: string): void { const j = this.get(id); if (j?.watch) this.db.prepare('update jobs set watch=? where id=?').run(JSON.stringify({ ...j.watch, last }), id); }

  start(): void {
    // Slots that were running when the last copy of Jarvis ended.
    for (const f of this.db.prepare("select f.job_id, f.slot, j.kind from fires f join jobs j on j.id=f.job_id where f.state='started' and f.owner<>?").all(this.owner) as { job_id: string; slot: number; kind: Job['kind'] }[]) { const again = f.kind === 'remind'; this.db.prepare('update fires set state=?, ended=? where job_id=? and slot=?').run(again ? 'retry' : 'interrupted', this.clock(), f.job_id, f.slot); if (f.kind === 'act') this.h.tell(this.get(f.job_id)!, 'interrupted', f.slot); }
    this.goOn(); this.db.prepare('delete from fires where started<?').run(this.clock() - 60 * 24 * HOUR); this.db.prepare("delete from jobs where enabled=0 and next_at is null and json_extract(when_json,'$.type')='once' and json_extract(when_json,'$.at')<?").run(this.clock() - 14 * 24 * HOUR);
    this.clockWentBack(this.clock());
    const go = () => { if (this.closed) return; try { this.beat().catch((e: unknown) => console.error('[schedule]', e)); } catch (e) { console.error('[schedule]', e); } this.timer = setTimeout(go, 1000 - (Date.now() % 1000) + 5); }; go();
  }
  /** Once a second. A gap means the laptop slept: give the network a moment, or the first look at the internet fails. */
  beat(): Promise<unknown> { const now = this.clock(); if (this.last && now - this.last > 60_000) this.online = now + 15_000; if (this.last && this.last - now > 60_000) { this.online = 0; this.clockWentBack(now); } this.last = now; return this.tick(); }
  /** The clock was ahead and is right again. Times worked out from the wrong one would ring much too late, and what rang too early must ring again. Actions are not repeated. */
  private clockWentBack(now: number): void {
    this.db.transaction(() => {
      this.db.prepare("delete from fires where slot>? and state<>'started' and job_id in (select id from jobs where kind='remind' and json_extract(when_json,'$.type')<>'once')").run(now + 60_000);
      for (const r of this.db.prepare("select * from jobs j where enabled=0 and kind='remind' and json_extract(when_json,'$.type')='once' and json_extract(when_json,'$.at')>? and exists(select 1 from fires f where f.job_id=j.id and f.slot>? and f.state<>'started')").all(now + 60_000, now + 60_000) as Row[]) { const w = pub(r).when; this.db.prepare('delete from fires where job_id=?').run(r.id); this.db.prepare('update jobs set enabled=1, next_at=? where id=?').run(w.type === 'once' ? w.at : null, r.id); }
      for (const r of this.db.prepare('select * from jobs where enabled=1 and next_at>?').all(now) as Row[]) {
        const w = pub(r).when, at = r.next_at!; let next: number | null = null; try { next = w.type === 'every' ? at - Math.floor((at - now - 1) / (w.minutes * 60_000)) * w.minutes * 60_000 : w.type === 'cron' ? nextOf(w, now) : null; } catch { /* damaged */ }
        if (next !== null && at > next + (r.kind === 'watch' ? 24 * HOUR : 0)) this.db.prepare('update jobs set next_at=? where id=?').run(next, r.id); // a watcher that fails waits up to a day on purpose
      }
    }).immediate();
  }
  /** Starts everything that is due and returns the work, so tests can wait for it. */
  tick(): Promise<unknown> {
    if (this.closed || this.h.paused()) return Promise.resolve(); const now = this.clock(), work: Promise<void>[] = [];
    for (const f of this.db.prepare("select job_id, slot from fires where state='retry' and owner<>'waits'").all() as { job_id: string; slot: number }[]) if (this.db.prepare("update fires set state='started', owner=?, ended=null where job_id=? and slot=? and state='retry'").run(this.owner, f.job_id, f.slot).changes === 1) { const j = this.get(f.job_id); if (j) work.push(this.go(j, f.slot, true)); }
    for (const r of this.db.prepare('select * from jobs where enabled=1 and next_at<=?').all(now) as Row[]) {
      const j = pub(r), slot = r.next_at!, late = now - slot; if (this.busy.has(j.id) && j.kind !== 'remind') continue; // still working on the last one
      if (now < this.online && (j.kind !== 'remind' || j.tools?.length)) continue; // just woke up
      let next: number | null = null; try { next = nextOf(j.when, now, j.when.type === 'every' ? slot : now); } catch { /* damaged: ends here */ } const missed = j.kind !== 'watch' && late > j.graceMs;
      const mine = this.db.transaction(() => { if (this.db.prepare('update jobs set next_at=?, enabled=? where id=? and next_at=? and enabled=1').run(next, next === null ? 0 : 1, j.id, slot).changes !== 1) return false; return this.db.prepare('insert or ignore into fires(job_id,slot,state,started,ended,owner) values(?,?,?,?,?,?)').run(j.id, slot, missed ? 'missed' : 'started', now, missed ? now : null, this.owner).changes === 1; }).immediate();
      if (!mine) continue; if (missed) { this.h.tell(j, 'missed', slot); this.h.changed(); } else work.push(this.go(j, slot, late > 60_000));
    }
    return Promise.all(work);
  }
  private go(j: Job, slot: number, late: boolean): Promise<void> {
    const end = (state: 'done' | 'failed', note?: string) => { if (this.closed) return; this.db.prepare('update fires set state=?, ended=?, note=? where job_id=? and slot=?').run(state, this.clock(), note?.slice(0, 4000) ?? null, j.id, slot); };
    const mark = new AbortController(); this.busy.set(j.id, mark); return (async () => {
      try { const note = await this.h.fire({ job: j, slot, late, signal: mark.signal }); end('done', note ?? undefined); if (j.fails && !this.closed) this.db.prepare('update jobs set fails=0 where id=?').run(j.id); }
      catch (e) {
        if (this.closed) return; if (mark.signal.aborted) return end('failed', 'You turned it off while it was working.'); const why = e instanceof Error ? e.message : String(e), fails = j.fails + 1;
        if (e instanceof NotNow) { this.db.prepare("update fires set state='missed' where job_id=? and state='retry' and owner='waits'").run(j.id); this.db.prepare("update fires set state='retry', owner='waits', note=? where job_id=? and slot=?").run(why.slice(0, 4000), j.id, slot); return; }
        end('failed', why);
        if (fails >= GIVE_UP) { this.db.prepare('update jobs set fails=?, enabled=0, next_at=null where id=?').run(fails, j.id); this.h.tell(j, 'gave-up', slot, why); }
        else { this.db.prepare('update jobs set fails=? where id=?').run(fails, j.id); if (j.kind === 'watch' && fails > 1) this.db.prepare('update jobs set next_at=max(next_at,?) where id=? and enabled=1').run(this.clock() + Math.min(24 * 60, 5 * 2 ** fails) * 60_000, j.id); if (j.kind !== 'watch') this.h.tell(j, 'failed', slot, why); }
      } finally { if (this.busy.get(j.id) === mark) this.busy.delete(j.id); if (!this.closed) this.h.changed(); }
    })();
  }
  /** What waited may be tried again. One run per job, and nothing older than a day. */
  goOn(): void { for (const f of this.db.prepare("select job_id, slot from fires where state='retry' and owner='waits'").all() as { job_id: string; slot: number }[]) { const old = this.clock() - f.slot > 24 * HOUR, j = this.get(f.job_id); this.db.prepare('update fires set state=?, owner=? where job_id=? and slot=?').run(old || !j ? 'missed' : 'retry', '', f.job_id, f.slot); if (old && j) this.h.tell(j, 'missed', f.slot); } }
  close(): void { this.closed = true; clearTimeout(this.timer); }
}
