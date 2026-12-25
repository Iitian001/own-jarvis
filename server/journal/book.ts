/** The journal in the database: write, search, count, forget. No model and no network in here. */
import type { Db } from '../core/db.ts';
import type { JournalCompare, JournalCount, JournalFilter, JournalNumbers, JournalRow, JournalStep, JournalVersion, JournalWay } from '../../shared/index.ts';
import { keyOf } from './words.ts';

export const KEEP_DAYS = 30, SUM_DAYS = 400, MOST_ROWS = 10_000, MOST_BYTES = 5 << 20, DAY = 864e5;
/** Longer than this without the owner's own waiting time counts as slow. A mission is work for minutes and never slow. */
export const SLOW: Record<JournalWay, number> = { instant: 1500, recipe: 3000, plan: 6000, protocol: 20_000, chat: 15_000, mission: Infinity };
const two = (n: number): string => String(n).padStart(2, '0');
export const dayOf = (t: number): string => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const midnight = (t: number, back = 0): number => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime(); };
type Raw = { id: string; ts: number; day: string; source: JournalRow['source']; own: number; text: string; key: string; way: JournalWay; result: JournalRow['result']; reason: string; fault: JournalRow['fault']; ms: number; waited: number; slow: number; steps: string; apps: string; speech: string | null; again: JournalRow['again'] | null; again_text: string | null; version: string; run_id: string | null; conversation_id: string | null; mission_id: string | null };
const read = <T>(s: string | null, or: T): T => { try { return s ? (JSON.parse(s) as T) : or; } catch { return or; } };
const row = (r: Raw): JournalRow => ({
  id: r.id, ts: r.ts, day: r.day, source: r.source, own: !!r.own, text: r.text, way: r.way, result: r.result, reason: r.reason, fault: r.fault, ms: r.ms, waited: r.waited, slow: !!r.slow, steps: read<JournalStep[]>(r.steps, []), apps: r.apps ? r.apps.split(', ') : [], version: r.version,
  ...(r.speech ? { speech: read(r.speech, {}) } : {}), ...(r.again ? { again: r.again } : {}), ...(r.again_text ? { againText: r.again_text } : {}), ...(r.run_id ? { runId: r.run_id } : {}), ...(r.conversation_id ? { conversationId: r.conversation_id } : {}), ...(r.mission_id ? { missionId: r.mission_id } : {}),
});
const BAD = "result in ('failed','unclear','refused')", COUNT = `count(*) asked, coalesce(sum(result='done'),0) done, coalesce(sum(result='failed'),0) failed, coalesce(sum(result='unclear'),0) unclear, coalesce(sum(result='stopped'),0) stopped, coalesce(sum(result='refused'),0) refused, coalesce(sum(result='no'),0) "no", coalesce(sum(slow),0) slow, coalesce(sum(source='spoken'),0) spoken, coalesce(sum(again is not null),0) again`;
const WHERE: Record<JournalFilter, string> = { all: '1', failed: `(${BAD} or again is not null)`, slow: 'slow=1', spoken: "source='spoken'" };
/** Everything about one sentence, for ideas and for the report. */
export type Sentence = { key: string; text: string; own: boolean; n: number; ok: number; bad: number; unclear: number; again: number; slow: number; model: number; ways: JournalWay[]; ms: number; last: number; rows: JournalRow[] };

export class Book {
  private db: Db; constructor(db: Db) { this.db = db; }
  add(r: JournalRow): void {
    this.db.prepare(`insert into journal values(@id,@ts,@day,@source,@own,@text,@key,@way,@result,@reason,@fault,@ms,@waited,@slow,@steps,@apps,@speech,@again,@again_text,@version,@run_id,@conversation_id,@mission_id) on conflict(id) do update set result=excluded.result, reason=excluded.reason, fault=excluded.fault, ms=excluded.ms, steps=excluded.steps`).run({
      id: r.id, ts: r.ts, day: r.day, source: r.source, own: +r.own, text: r.text, key: keyOf(r.text), way: r.way, result: r.result, reason: r.reason, fault: r.fault, ms: Math.round(r.ms), waited: Math.round(r.waited), slow: +r.slow, steps: JSON.stringify(r.steps), apps: r.apps.join(', '), speech: r.speech ? JSON.stringify(r.speech) : null, again: r.again ?? null, again_text: r.againText ?? null, version: r.version, run_id: r.runId ?? null, conversation_id: r.conversationId ?? null, mission_id: r.missionId ?? null });
  }
  again(id: string, how: 'repeated' | 'corrected', text: string): void { this.db.prepare('update journal set again=?, again_text=? where id=? and again is null').run(how, text, id); }
  mission(missionId: string): JournalRow | undefined { const r = this.db.prepare('select * from journal where mission_id=? limit 1').get(missionId) as Raw | undefined; return r && row(r); }
  has(id: string): boolean { return !!this.db.prepare('select 1 from journal where id=?').get(id); }

  list(o: { q?: string; only?: JournalFilter; before?: number; /** the last line shown: others of the same moment still follow */ last?: string; limit?: number; since?: number; day?: string } = {}): JournalRow[] {
    const q = o.q?.trim() ? `%${o.q.trim().toLowerCase().replace(/[\\%_]/g, '\\$&')}%` : null, limit = Math.min(o.limit ?? 100, 1000);
    return (this.db.prepare(`select * from journal where (ts<@before or (ts=@before and rowid<(select rowid from journal where id=@last))) and ts>=@since and (@day is null or day=@day) and ${WHERE[o.only ?? 'all']} and (@q is null or lower(text) like @q escape '\\' or lower(reason) like @q escape '\\' or lower(apps) like @q escape '\\' or lower(coalesce(again_text,'')) like @q escape '\\') order by ts desc, rowid desc limit @limit`).all({ before: o.before ?? Number.MAX_SAFE_INTEGER, last: o.last ?? '', since: o.since ?? 0, day: o.day ?? null, q, limit }) as Raw[]).map(row);
  }
  count(since: number, version?: string): JournalCount {
    const where = 'ts>=@since and (@version is null or version=@version)', a = { since, version: version ?? null }, c = this.db.prepare(`select ${COUNT} from journal where ${where}`).get(a) as JournalCount, n = this.db.prepare(`select count(*) from journal where ${where} and result='done' and way<>'mission'`).pluck().get(a) as number;
    return n ? { ...c, typical: Math.max(0, this.db.prepare(`select ms-waited from journal where ${where} and result='done' and way<>'mission' order by ms-waited limit 1 offset ${(n - 1) >> 1}`).pluck().get(a) as number) } : c;
  }
  /** How many things were asked on these days, the first and the last one included. */
  asked(from: string, to: string): number { return this.db.prepare('select count(*) from journal where day between ? and ?').pluck().get(from, to) as number; }
  /** Weeks whose lines are gone already: only their numbers. */
  older(): { month: string; asked: number; done: number; failed: number; unclear: number; again: number }[] { return this.db.prepare('select substr(day,1,7) month, sum(asked) asked, sum(done) done, sum(failed) failed, sum(unclear) unclear, sum(again) again from journal_days group by month order by month desc limit 13').all() as { month: string; asked: number; done: number; failed: number; unclear: number; again: number }[]; }
  size(): number { return this.db.prepare('select count(*) from journal').pluck().get() as number; }
  numbers(on: boolean, now = Date.now()): JournalNumbers {
    const since = midnight(now, 6), by = new Map((this.db.prepare(`select day, count(*) asked, coalesce(sum(${BAD}),0) bad from journal where ts>=? group by day`).all(since) as { day: string; asked: number; bad: number }[]).map((d) => [d.day, d])), compare = this.compare();
    return { on, week: this.count(since), days: Array.from({ length: 7 }, (_, i) => dayOf(midnight(now, 6 - i))).map((day) => by.get(day) ?? { day, asked: 0, bad: 0 }), ...(compare ? { compare } : {}), rows: this.size(), keep: KEEP_DAYS };
  }
  /** The version in use and the one before it, as far as both are in the journal. */
  compare(): JournalCompare | undefined {
    const v = this.db.prepare('select version, min(ts) "from", max(ts) "to" from journal group by version order by max(ts) desc limit 2').all() as { version: string; from: number; to: number }[]; if (v.length < 2) return undefined;
    const [after, before] = v.map((x): JournalVersion => ({ ...x, ...this.count(0, x.version) })) as [JournalVersion, JournalVersion];
    const s = this.db.prepare(`select max(text) text, sum(version=@a and result='done') ad, sum(version=@a and ${BAD} and fault='') ab, sum(version=@b and result='done') bd, sum(version=@b and ${BAD} and fault='') bb from journal where own=1 and version in (@a,@b) group by key having (ad+ab)>0 and (bd+bb)>0 order by max(ts) desc`).all({ a: after.version, b: before.version }) as { text: string; ad: number; ab: number; bd: number; bb: number }[];
    return { before, after, broke: s.filter((x) => x.bd > x.bb && x.ab > x.ad).map((x) => x.text).slice(0, 20), mended: s.filter((x) => x.bb > x.bd && x.ad > x.ab).map((x) => x.text).slice(0, 20) };
  }
  /** Sentences that went wrong, had to be said again or were slow, the most frequent first. */
  sentences(since: number, o: { slow?: boolean; most?: number } = {}): Sentence[] {
    const keys = this.db.prepare(`select key, count(*) n, sum(${BAD}) bad, coalesce(sum(again is not null),0) ag, sum(slow) sl from journal where ts>=? and key<>'' group by key having ${o.slow ? 'sl>0' : 'bad>0 or ag>0'} order by ${o.slow ? 'sl' : 'bad+ag'} desc, max(ts) desc limit ?`).all(since, o.most ?? 40) as { key: string }[];
    return keys.map(({ key }) => {
      const rows = (this.db.prepare('select * from journal where key=? and ts>=? order by ts desc limit 60').all(key, since) as Raw[]).map(row), is = (f: (r: JournalRow) => boolean): number => rows.filter(f).length, sorted = rows.map((r) => r.ms - r.waited).sort((a, b) => a - b);
      return { key, text: rows[0]!.text, own: rows.every((r) => r.own), n: rows.length, ok: is((r) => r.result === 'done'), bad: is((r) => ['failed', 'unclear', 'refused'].includes(r.result)), unclear: is((r) => r.result === 'unclear'), again: is((r) => !!r.again), slow: is((r) => r.slow), model: is((r) => r.fault === 'model'), ways: [...new Set(rows.map((r) => r.way))], ms: sorted[(sorted.length - 1) >> 1]!, last: rows[0]!.ts, rows };
    });
  }

  /**
   * What the owner deletes is gone: also the numbers of that day, and the same words in the line before it ("you then said"). `keys` are the sentences that are in no line any more,
   * `from` is the time of the oldest one: a report written after it can hold it.
   */
  remove(o: { id: string } | { day: string } | { chat: string } | { all: true }): { deleted: number; from: number; keys: string[] } {
    return this.db.transaction(() => {
      const [where, v] = 'id' in o ? ['id=?', [o.id]] : 'day' in o ? ['day=?', [o.day]] : 'chat' in o ? ['conversation_id=?', [o.chat]] : ['1', []];
      const l = this.db.prepare(`select ts, key, text from journal where ${where}`).all(...v) as { ts: number; key: string; text: string }[], deleted = this.db.prepare(`delete from journal where ${where}`).run(...v).changes, at = this.db.prepare('select 1 from journal where key=? limit 1');
      if ('day' in o) this.db.prepare('delete from journal_days where day=?').run(o.day); if ('all' in o) this.db.prepare('delete from journal_days').run();
      if (!('all' in o)) { const same = this.db.prepare('update journal set again_text=null where again_text=? and ts between ? and ?'); for (const r of l) same.run(r.text, r.ts - 864e5, r.ts); }
      return { deleted, from: l.reduce((m, r) => Math.min(m, r.ts), Infinity), keys: [...new Set(l.map((r) => r.key))].filter((k) => !at.get(k)) };
    })();
  }
  /** Rows of old days become numbers. Too many or too big: the oldest go the same way. */
  tidy(now = Date.now(), most = { rows: MOST_ROWS, bytes: MOST_BYTES }): number {
    let upto = midnight(now, KEEP_DAYS); const c = this.db.prepare("select count(*) n, coalesce(sum(300+length(cast(text as blob))+length(cast(reason as blob))+length(cast(steps as blob))+length(coalesce(again_text,''))),0) b from journal where ts>=?").get(upto) as { n: number; b: number };
    // A bit more than needed goes at once, so this does not happen again with every new row.
    const keep = Math.floor(Math.min(c.n > most.rows ? most.rows * 0.9 : c.n, c.b > most.bytes ? c.n * ((most.bytes * 0.9) / c.b) : c.n)); if (keep < c.n) upto = keep ? ((this.db.prepare('select ts from journal order by ts desc limit 1 offset ?').pluck().get(keep - 1) as number)) : now + 1;
    return this.db.transaction(() => {
      this.db.prepare(`insert into journal_days(day,version,way,asked,done,failed,unclear,slow,spoken,again,ms) select day, version, way, count(*), sum(result='done'), sum(result in ('failed','refused')), sum(result='unclear'), sum(slow), sum(source='spoken'), sum(again is not null), sum(ms-waited) from journal where ts<? group by day, version, way
        on conflict(day,version,way) do update set asked=asked+excluded.asked, done=done+excluded.done, failed=failed+excluded.failed, unclear=unclear+excluded.unclear, slow=slow+excluded.slow, spoken=spoken+excluded.spoken, again=again+excluded.again, ms=ms+excluded.ms`).run(upto);
      this.db.prepare('delete from journal_days where day<?').run(dayOf(now - SUM_DAYS * DAY)); return this.db.prepare('delete from journal where ts<?').run(upto).changes;
    })();
  }
}
