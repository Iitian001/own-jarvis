import { DatabaseSync } from 'node:sqlite'; import { Cron } from 'croner'; import fs from 'node:fs'; import { randomUUID } from 'node:crypto';
export class Scheduler { db; fire; clock; owner = randomUUID(); 
  constructor(file: string, fire: (j: any, slot: number, late: boolean) => Promise<void>, clock = () => Date.now()) { this.fire = fire; this.clock = clock; const db = this.db = new DatabaseSync(file); db.exec(`pragma journal_mode=wal; pragma busy_timeout=3000;
    create table if not exists jobs(id text primary key,kind text,spec text,tz text,payload text,delivery text,grace_ms int,next_at int,enabled int default 1,fails int default 0);
    create table if not exists fires(job_id text,slot int,state text,started int,ended int,owner text,primary key(job_id,slot))`); }
  next(j: any, after: number) { return j.kind === 'once' ? null : new Cron(j.spec, { timezone: j.tz }).nextRun(new Date(after))?.getTime() ?? null; }
  add(j: any) { const n = j.kind === 'once' ? Date.parse(j.spec) : this.next(j, this.clock()); this.db.prepare('insert into jobs(id,kind,spec,tz,payload,delivery,grace_ms,next_at) values(?,?,?,?,?,?,?,?)').run(j.id, j.kind, j.spec, j.tz ?? null, j.payload, j.delivery, j.grace_ms ?? 3600e3, n); return n; }
  recover() { // 'notify' jobs may safely repeat; 'act' jobs never do
    const r = this.db.prepare("select f.*,j.delivery d from fires f join jobs j on j.id=f.job_id where f.state='started' and f.owner<>?").all(this.owner) as any[];
    for (const f of r) this.db.prepare('update fires set state=? where job_id=? and slot=?').run(f.d === 'at_least_once' ? 'retry' : 'interrupted', f.job_id, f.slot); return r.length; }
  async tick() { const now = this.clock(); const work: any[] = [];
    for (const f of this.db.prepare("select f.job_id,f.slot from fires f where state='retry'").all() as any[]) if (this.db.prepare("update fires set state='started',owner=? where job_id=? and slot=? and state='retry'").run(this.owner, f.job_id, f.slot).changes === 1) work.push([this.db.prepare('select * from jobs where id=?').get(f.job_id), f.slot]);
    for (const j of this.db.prepare('select * from jobs where enabled=1 and next_at<=?').all(now) as any[]) { this.db.exec('begin immediate'); const nx = this.next(j, now); // jump to the future: one catch-up at most, not one per missed slot
      const c = this.db.prepare('update jobs set next_at=?,enabled=? where id=? and next_at=?').run(nx, nx === null ? 0 : 1, j.id, j.next_at); const late = now - j.next_at; const st = late > j.grace_ms ? 'missed' : 'started';
      if (c.changes === 1) this.db.prepare('insert or ignore into fires values(?,?,?,?,null,?)').run(j.id, j.next_at, st, now, this.owner); this.db.exec('commit'); if (c.changes === 1 && st === 'started') work.push([j, j.next_at]); }
    await Promise.all(work.map(async ([j, slot]) => { try { await this.fire(j, slot, now - slot > 60_000); this.db.prepare("update fires set state='done',ended=? where job_id=? and slot=?").run(this.clock(), j.id, slot); } catch { this.db.prepare("update fires set state='failed',ended=? where job_id=? and slot=?").run(this.clock(), j.id, slot); } })); }
}
if (process.argv[2] === 'child') { const s = new Scheduler(process.argv[3], async (j, slot) => { fs.appendFileSync(process.argv[4], `${j.id} ${slot} start\n`); await new Promise(r => setTimeout(r, 1500)); fs.appendFileSync(process.argv[4], `${j.id} ${slot} end\n`); }); s.recover(); setInterval(() => s.tick(), 200); }
