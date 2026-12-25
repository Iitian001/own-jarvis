import { randomUUID } from 'node:crypto';
import type { FastResult, ImproveGoal, ImproveIdea } from '../../shared/index.ts';
import { visible } from '../../shared/index.ts';
import type { Db } from '../core/db.ts';
import type { ModuleContext } from '../core/module.ts';
import { instant } from '../fastlane/grammar.ts';
import { clean } from '../fastlane/text.ts';
import { Book } from '../journal/book.ts';
import { asked, keyOf, whole } from '../journal/words.ts';

const DAY = 864e5, KEEP = 30 * DAY, SLOW = 1500;
type NoteRow = { key: string; kind: 'planner' | 'slow'; text: string; n: number; ms: number; first: number; last: number };
export type IdeaRow = ImproveIdea & { key: string; words: string; goal: ImproveGoal | null; state: 'open' | 'taken' | 'dropped'; was: string | null };
const secs = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`), short = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** Corrections that can be about how Jarvis itself looks or behaves, not about facts. */
const ABOUT_ME = /\b(show|page|button|colou?rs?|reminders?|briefing|cards?|list|weather|news|slow|faster|shorter|longer|loud|speak|say it|call it|too (much|many|long|short|small|big))\b/i;

/**
 * Where ideas come from: only the owner's own words and Jarvis's own measurements. Nothing from a page, a mail, a file or a tool ever gets in here.
 * Notes stay on this laptop, private chats are left out, and everything goes after 30 days.
 */
export class Records {
  private ctx: ModuleContext; private db: Db; private now: () => number;
  constructor(ctx: ModuleContext, now: () => number) { this.ctx = ctx; this.db = ctx.db; this.now = now; }
  private get on(): boolean { return this.ctx.settings.get().improve.learn; }
  /** A private chat lives in memory only, so it has no row at all. */
  private private(conversationId: string): boolean { return !this.db.prepare('select 1 from conversations where id=? and incognito=0').get(conversationId); }

  /** Nothing had to be left out of it: no message, no typed text, no code. */
  private plain(words: string): boolean { return whole(asked(words, (s) => this.ctx.secrets.redact(s))); }
  /** One sentence the fast lane handled. */
  lane(e: { conversationId: string; text: string; result: FastResult }): void {
    if (!e.result.handled) return; const { lane, ok, ms } = e.result, words = visible(e.text).trim(); if (!this.on || !ok || !lane || words.length > 120 || words.split(/\s+/).length > 14 || this.private(e.conversationId)) return;
    const kind = lane === 'plan' ? 'planner' : ms > SLOW && lane !== 'protocol' && !e.result.long ? 'slow' : undefined; if (!kind) return; const text = clean(words); if (!text || !this.plain(words)) return;
    this.db.prepare('insert into improve_notes(key,kind,text,n,ms,first,last) values(?,?,?,1,?,?,?) on conflict(key) do update set n=n+1, ms=ms+excluded.ms, last=excluded.last').run(`${kind}:${text}`, kind, text, ms, this.now(), this.now());
  }
  forget(): void { if (!this.on) this.db.prepare('delete from improve_notes').run(); else this.db.prepare('delete from improve_notes where last<?').run(this.now() - KEEP); this.db.prepare("delete from improve_ideas where created<? and state='open'").run(this.now() - 3 * KEEP); }

  private put(i: { key: string; title: string; why: string; kind: ImproveIdea['kind']; words: string; goal?: ImproveGoal; times: number; was?: string }): boolean {
    const old = this.db.prepare('select state from improve_ideas where key=?').pluck().get(i.key) as string | undefined; if (old && old !== 'open') return false;
    this.db.prepare('insert into improve_ideas(id,key,created,title,why,kind,words,goal,times,was,state) values(?,?,?,?,?,?,?,?,?,?,?) on conflict(key) do update set why=excluded.why, times=excluded.times, was=excluded.was').run(randomUUID(), i.key, this.now(), i.title, i.why, i.kind, i.words, i.goal ? JSON.stringify(i.goal) : null, i.times, i.was ?? null, 'open'); return !old;
  }
  /** Reads the notes and the own tables. No model. Gives back how many new ideas there are. */
  review(): number {
    this.forget(); if (!this.on) return 0; const { db } = this, now = this.now(); let fresh = 0; const add = (i: Parameters<Records['put']>[0]) => { if (this.put(i)) fresh++; };
    for (const n of db.prepare('select * from improve_notes where n>=3 order by n desc limit 12').all() as NoteRow[]) {
      const each = secs(n.ms / n.n);
      if (n.kind === 'planner') add({ key: n.key, kind: 'code', times: n.n, was: each, title: `Understand "${short(n.text, 60)}" at once`, why: `You said this ${n.n} times. Each time I had to ask the model for a plan first: ${each} on average.`, words: n.text, goal: { kind: 'sentence', sentences: [n.text], text: 'This sentence is understood at once, without a model, and does the same thing.' } });
      else add({ key: n.key, kind: 'note', times: n.n, was: each, title: `"${short(n.text, 60)}" is slow`, why: `It took ${each} on average, ${n.n} times. I know this sentence already, so most of the time goes to the program or to Windows, not to me.`, words: n.text });
    }
    for (const m of db.prepare("select id, quote, valid_from t from memories where area='corrections' and status='active' order by valid_from desc limit 30").all() as { id: string; quote: string; t: number }[]) {
      const q = visible(m.quote).trim(); if (q.length < 8 || q.length > 400 || !ABOUT_ME.test(q)) continue; add({ key: `said:${m.id}`, kind: 'code', times: 1, title: `Always do it the way you said: "${short(q, 70)}"`, why: 'You corrected me with these words. I remember them, but I could build them in, so I cannot forget.', words: q, goal: { kind: 'test', text: `What the owner asked for is how Jarvis does it by itself: ${q}` } });
    }
    for (const j of db.prepare("select j.id, j.title, count(*) n from fires f join jobs j on j.id=f.job_id where f.state='failed' and f.started>? group by j.id having n>=3").all(now - 14 * DAY) as { id: string; title: string; n: number }[]) add({ key: `job:${j.id}`, kind: 'note', times: j.n, title: `"${short(j.title, 60)}" did not work ${j.n} times`, why: 'It is on the Reminders page. A change there helps more than new code.', words: j.title });
    for (const t of db.prepare("select name, count(*) n from tool_calls where state='failed' and started>? and name not like 'code\\_%' escape '\\' and name not like 'mcp\\_\\_%' escape '\\' group by name having n>=5 order by n desc limit 5").all(now - 14 * DAY) as { name: string; n: number }[]) { const title = this.ctx.tools.info().find((x) => x.name === t.name)?.title ?? t.name; add({ key: `tool:${t.name}`, kind: 'note', times: t.n, title: `"${title}" failed ${t.n} times in two weeks`, why: 'The Activity page shows what went wrong each time.', words: title }); }

    this.fromJournal(add);

    // The same kind of job again and again: a skill, not code. Only words the owner typed or said, never pasted text.
    const seen = new Map<string, { days: Set<string>; text: string }>();
    for (const m of db.prepare("select m.text, m.ts from messages m join conversations c on c.id=m.conversation_id where m.role='user' and m.origin='owner' and c.incognito=0 and m.ts>? and length(m.text) between 20 and 300 order by m.ts").all(now - KEEP) as { text: string; ts: number }[]) {
      const w = clean(visible(m.text)).split(' '); if (w.length < 5 || !this.plain(m.text)) continue; const k = w.slice(0, 4).join(' '), s = seen.get(k) ?? { days: new Set(), text: '' }; s.days.add(new Date(m.ts).toDateString()); s.text = visible(m.text).trim(); seen.set(k, s);
    }
    for (const [k, s] of [...seen].filter(([, s]) => s.days.size >= 4).slice(0, 5)) add({ key: `skill:${k}`, kind: 'skill', times: s.days.size, title: `A skill for "${short(k, 60)}…"`, why: `You asked for this on ${s.days.size} days. I can write down the way of working, so it goes faster and always the same. You look at it before it is switched on.`, words: s.text });
    return fresh;
  }
  /**
   * The journal: what failed or was not understood twice, what had to be said again, and what an update broke. Only the owner's own sentences,
   * and only whole ones. Why it failed is shown as numbers here and never becomes a part of the goal: that text can come from a page.
   */
  private fromJournal(add: (i: Parameters<Records['put']>[0]) => void): void {
    this.gone(); const book = new Book(this.db), has = (key: string) => !!this.db.prepare('select 1 from improve_ideas where key=?').get(key), known = (t: string) => !!instant(t, { apps: [], open: [], people: () => [], files: [] }), fits = (t: string) => whole(t) && t.length <= 120 && t.split(/\s+/).length <= 14;
    const cmp = book.compare(); for (const t of (cmp?.broke ?? []).filter(fits).slice(0, 5)) add({ key: `broke:${cmp!.after.version}:${keyOf(t)}`, kind: 'code', times: 1, title: `"${short(t, 60)}" worked before the last update`, why: `With version ${cmp!.before.version} it worked, with version ${cmp!.after.version} it mostly does not.`, words: t, goal: { kind: 'test', text: `This sentence works again as it did before the last update: ${t}` } });
    for (const s of book.sentences(this.now() - KEEP, { most: 60 })) {
      const own = s.rows.filter((r) => r.own && !r.fault), bad = own.filter((r) => ['failed', 'unclear'].includes(r.result)), again = own.filter((r) => r.again); if (!s.own || !fits(s.text) || (bad.length < 2 && !again.length) || has(`planner:${clean(s.text)}`)) continue;
      const unclear = bad.filter((r) => r.result === 'unclear').length, plan = own.some((r) => r.way === 'plan' || r.way === 'chat') && (unclear > 0 || again.length > 0), n = (x: number) => (x === 1 ? 'once' : x === 2 ? 'twice' : `${x} times`), why = [bad.length > unclear && `did not work ${n(bad.length - unclear)}`, unclear && `was not understood ${n(unclear)}`, again.length && `had to be said again or was corrected ${n(again.length)}`].filter(Boolean).join(', ');
      const text = `You asked this ${n(own.length)} in 30 days. It ${why}. The Journal page shows each time.`, base = { key: `heard:${s.key}`, times: bad.length + again.length, title: `"${short(s.text, 60)}" ${unclear ? 'is not understood' : bad.length ? 'often does not work' : 'had to be said again'}`, words: s.text };
      if (plan && !known(s.text)) add({ ...base, kind: 'code', why: text, goal: { kind: 'sentence', sentences: [s.text], text: 'This sentence is understood at once, without a model, and does what the owner means.' } }); else add({ ...base, kind: 'note', why: text });
    }
  }
  /** What the owner deletes from the journal goes from the ideas and notes too. Ideas whose lines are gone with a deleted chat go as well. */
  gone(deleted?: 'all' | string[]): void {
    const has = this.db.prepare('select 1 from journal where key=? limit 1'), hit = deleted === 'all' ? () => true : ((s) => (w: string) => s.has(keyOf(w)))(new Set(deleted ?? []));
    for (const i of this.db.prepare("select id, words, state from improve_ideas where key like 'heard:%' or key like 'broke:%' or key like 'planner:%' or key like 'slow:%' or key like 'skill:%'").all() as { id: string; words: string; state: string }[]) if (hit(i.words)) this.db.prepare('delete from improve_ideas where id=?').run(i.id);
    for (const i of this.db.prepare("select id, words from improve_ideas where state='open' and (key like 'heard:%' or key like 'broke:%')").all() as { id: string; words: string }[]) if (!has.get(keyOf(i.words))) this.db.prepare('delete from improve_ideas where id=?').run(i.id);
    if (deleted) for (const n of this.db.prepare('select key, text from improve_notes').all() as { key: string; text: string }[]) if (hit(n.text)) this.db.prepare('delete from improve_notes where key=?').run(n.key);
  }
  open(): ImproveIdea[] { this.gone(); return (this.db.prepare("select id,title,why,kind,times,created from improve_ideas where state='open' order by kind='note', times desc, created desc limit 40").all() as ImproveIdea[]); }
  get(id: string): IdeaRow | undefined { const r = this.db.prepare('select * from improve_ideas where id=?').get(id) as (Omit<IdeaRow, 'goal'> & { goal: string | null }) | undefined; return r && { ...r, goal: r.goal ? (JSON.parse(r.goal) as ImproveGoal) : null }; }
  mark(id: string, state: IdeaRow['state']): boolean { return this.db.prepare('update improve_ideas set state=? where id=?').run(state, id).changes === 1; }
  best(): IdeaRow | undefined { this.gone(); const id = this.db.prepare("select id from improve_ideas where state='open' and kind='code' order by times desc, created limit 1").pluck().get() as string | undefined; return id ? this.get(id) : undefined; }
}
