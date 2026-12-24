import { createHash, randomUUID } from 'node:crypto';
import { visible, type Memory, type MemoryArea, type NewMemory, type SaveResult } from '../../shared/index.ts';
import type { Db } from '../core/db.ts';

const DAY = 864e5, STOP = new Set('a an the is are was were be do does did i my me you your of to in on at for and or it its this that what which who whom when where why how with have has had can could would should will about tell please'.split(' '));
const words = (s: string): string[] => [...new Set(s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => !STOP.has(w)).slice(0, 24);
/** Every word is quoted, so nobody's text can become search syntax. */
export const query = (s: string): string => words(s).map((w) => `"${w}"`).join(' OR ');
export const norm = (x: string): string => x.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const SECRET = /\b(sk-[\w-]{16,}|gh[pousr]_\w{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,})\b|-----BEGIN [A-Z ]*PRIVATE KEY|\b(password|passcode|passwort|contraseña|pin( code| number)?|cvv|cvc|otp|2fa code|security code|api key)\b\s*(is|=|:|are|was)/i;
/** One form for checks: no hidden characters, no fancy letters, digits of every script as 0-9. */
const digit = (c: string): string => { let n = 0; const at = c.codePointAt(0)!; while (n < 9 && /\p{Nd}/u.test(String.fromCodePoint(at - n - 1))) n++; return String(n); };
const plain = (s: string): string => visible(s).normalize('NFKC').replace(/[^\P{Nd}0-9]/gu, digit).toLowerCase();
const SAID: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, million: 1000000 };
const luhn = (d: string): boolean => { let n = 0; [...d].reverse().forEach((ch, i) => { let v = +ch; if (i % 2 && (v *= 2) > 9) v -= 9; n += v; }); return n % 10 === 0; };
const CARD = /^(4\d{12}|4\d{15}|4\d{18}|5\d{15}|2[2-7]\d{14}|3[47]\d{13}|3[0689]\d{12}|35\d{14}|6\d{11,18})$/;
/** Card numbers, whatever stands between the digits, also when they were spoken digit by digit or something is written right behind them. */
const hiddenCard = (x: string): boolean => (plain(x).replace(/\boh\b/g, '0').replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => String(SAID[w])).match(/\d(?:[^\p{L}\p{N}]{0,3}\d){12,}/gu) ?? []).some((run) => {
  const g = run.match(/\d+/g)!; if (g.some((x) => x.length > 19)) return g.some((x) => [...x].some((_, i) => [15, 16].some((k) => i + k <= x.length && CARD.test(x.slice(i, i + k)) && luhn(x.slice(i, i + k)))));
  return g.some((_, i) => { let d = ''; for (let k = i; k < g.length && d.length < 19; k++) { d += g[k]!; if (CARD.test(d) && luhn(d)) return true; } return false; });
});
/** Card numbers, found by their checksum. */
const card = (x: string): boolean => (x.match(/\d[\d -]{11,}\d/g) ?? []).some((c) => { const d = c.replace(/\D/g, ''); if (d.length < 13 || d.length > 19) return false; let n = 0; [...d].reverse().forEach((ch, i) => { let v = +ch; if (i % 2 && (v *= 2) > 9) v -= 9; n += v; }); return n % 10 === 0; });
export const secretish = (x: string): boolean => SECRET.test(x) || SECRET.test(plain(x)) || card(x) || hiddenCard(x);
/** Web addresses, mail addresses, names of sites and @names, each as one whole. */
const LINKS = /https?:\/\/[^\s"'<>]+|(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@[\p{L}\p{N}_.-]+[\p{L}\p{N}]|@[\p{L}\p{N}_.]{2,}|(?<![\p{L}\p{N}@.-])(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?:\/[^\s"'<>]*)?/gu;
const links = (x: string): string[] => (plain(x).match(LINKS) ?? []).map((l) => l.replace(/^https?:\/\/(www\.)?|^www\./, '').replace(/[.,;:!?)\]}/]+$/, ''));
/** Numbers as groups: "555 0199" is one number with two groups, and "1,450" or "3:30" is one group. */
const numbers = (x: string): string[][] => (plain(x).replace(LINKS, ' ').match(/\d(?:[\d ().,:/-]*\d)?/g) ?? []).map((n) => n.replace(/[.,](?=\d{3}(?!\d))/g, '').match(/\d+(?:[.,:]\d+)*/g)!);
const spoken = (x: string): number[] => (plain(x).match(/\p{L}+/gu) ?? []).flatMap((w) => (Object.hasOwn(SAID, w) ? [SAID[w]!] : []));
const NOT = /(^| )(not|never|no|cannot|without|\p{L}+n t|can t)( |$)/u;
/** "I am not allergic to nuts" does not say "allergic to nuts": true when a "not" stands right before the quote, everywhere it was said, and the memory leaves it out. */
export const flipped = (text: string, quote: string, said: string): boolean => {
  const q = norm(quote); if (NOT.test(q) || NOT.test(norm(text))) return false;
  const places = said.split(/[.!?;:,\n]+/).map(norm).filter((p) => ` ${p} `.includes(` ${q} `)); return places.length > 0 && places.every((p) => NOT.test(` ${p} `.slice(0, ` ${p} `.indexOf(` ${q} `)).trim().split(' ').slice(-3).join(' ')));
};
/** A memory may only contain addresses and numbers that the owner wrote, each as a whole: "5" is not proven by "555", nor "eve@x.com" by "steve@x.com". */
export function proven(text: string, said: string): boolean {
  const known = new Set(links(said)); for (const l of [...known]) if (!l.includes('@')) known.add(l.split(/[/:?#]/)[0]!); if (links(text).some((l) => !known.has(l))) return false;
  const have = new Set<string>(spoken(said).map(String)); for (const g of numbers(said)) for (let i = 0; i < g.length; i++) { let s = ''; for (let k = i; k < Math.min(g.length, i + 12); k++) { s += g[k]!; have.add(s); } }
  return numbers(text).every((g) => have.has(g.join(''))) && spoken(text).every((n) => n < 2 || have.has(String(n)));
}

type Row = { id: string; area: MemoryArea; text: string; quote: string; source_msg: string; status: Memory['status']; importance: number; pinned: number; valid_from: number; valid_to: number | null; superseded_by: string | null; uses: number; last_used: number | null; created: number; updated: number };
const pub = (r: Row): Memory => ({ id: r.id, area: r.area, text: r.text, quote: r.quote, sourceMessageId: r.source_msg, status: r.status, importance: r.importance, pinned: !!r.pinned, created: r.created, updated: r.updated, ...(r.last_used ? { lastUsed: r.last_used } : {}), ...(r.superseded_by ? { supersededBy: r.superseded_by } : {}) });
/** The source of memories the owner typed on the Memory page. */
export const BY_HAND = 'owner-page';

export class MemoryStore {
  private db: Db; private now: () => number; private bin = new Map<string, { at: number; rows: Row[] }>(); /** new ones of this session, and what each replaced */ private made = new Map<string, string | undefined>();
  constructor(db: Db, now: () => number = Date.now) { this.db = db; this.now = now; }
  private row(id: string): Row | undefined { return this.db.prepare('select * from memories where id=?').get(id) as Row | undefined; }
  get(id: string): Memory | undefined { const r = this.row(id); return r && pub(r); }
  private hash(s: string): string { return createHash('sha256').update(norm(s)).digest('hex'); }

  /** Only the owner's own words can become a memory. Checked here in code, whoever asks. */
  save(m: NewMemory): SaveResult {
    const text = m.text.trim(); if (text.length < 3 || text.length > 1000) return { ok: false, why: 'A memory needs 3 to 1000 characters.' };
    if (secretish(text) || secretish(m.quote)) return { ok: false, why: 'This looks like a password, key or card number. Jarvis does not keep those.' };
    if (m.sourceMessageId !== BY_HAND) {
      const s = this.db.prepare('select role, origin, text, conversation_id c from messages where id=?').get(m.sourceMessageId) as { role: string; origin: string; text: string; c: string } | undefined;
      if (!s || s.role !== 'user' || s.origin !== 'owner') return { ok: false, why: 'Only something the owner said can be remembered.' };
      if (this.db.prepare('select incognito from conversations where id=?').pluck().get(s.c) === 1) return { ok: false, why: 'Nothing is remembered from a private chat.' };
      const q = norm(m.quote); if (q.length < 3 || !norm(s.text).includes(q)) return { ok: false, why: 'The quote is not in the owner\'s message.' };
      if (flipped(text, m.quote, s.text)) return { ok: false, why: 'The owner said "not" right before these words. Quote the whole sentence.' };
      if (!proven(text, this.owner(s.c))) return { ok: false, why: 'An address or number in it did not come from the owner.' };
      if (this.db.prepare('select 1 from memory_tombstones where source_msg=? and quote_hash in (?,?)').get(m.sourceMessageId, this.hash(m.quote), this.hash(text))) return { ok: false, why: 'The owner asked to forget this.' };
    }
    const same = (this.db.prepare("select id, text from memories where status='active'").all() as { id: string; text: string }[]).find((r) => norm(r.text) === norm(text));
    if (m.supersedes && m.supersedes !== same?.id && this.row(m.supersedes)?.status !== 'active') return { ok: false, why: 'The memory to replace is not there.' };
    if (same) { if (m.supersedes && m.supersedes !== same.id) this.db.prepare("update memories set status='superseded', valid_to=?, superseded_by=? where id=?").run(this.now(), same.id, m.supersedes); return { ok: true, id: same.id }; }
    const id = randomUUID(), t = this.now();
    this.db.transaction(() => {
      this.db.prepare("insert into memories(id,area,text,quote,source_msg,status,importance,pinned,valid_from,created,updated) values(?,?,?,?,?,'active',?,?,?,?,?)").run(id, m.area, text, m.quote.slice(0, 1000), m.sourceMessageId, Math.min(10, Math.max(1, Math.round(m.importance ?? 5))), m.pinned ? 1 : 0, t, t, t);
      if (m.supersedes) this.db.prepare("update memories set status='superseded', valid_to=?, superseded_by=? where id=?").run(t, id, m.supersedes);
    }).immediate(); this.made.set(id, m.supersedes); if (this.made.size > 200) this.made.delete(this.made.keys().next().value!); return { ok: true, id };
  }
  /** Everything the owner said in one chat, for the check above. */
  private owner(conversation: string): string { return (this.db.prepare("select text from messages where conversation_id=? and role='user' and origin='owner' order by ts desc limit 40").pluck().all(conversation) as string[]).join('\n;\n'); }
  /** The newest message of the owner in this chat that holds these words. */
  source(conversation: string, quote: string): string | undefined { const q = norm(quote); return q.length < 3 ? undefined : (this.db.prepare("select id, text from messages where conversation_id=? and role='user' and origin='owner' order by ts desc limit 40").all(conversation) as { id: string; text: string }[]).find((m) => norm(m.text).includes(q))?.id; }

  search(text: string, k: number): Memory[] {
    const m = query(text); if (!m) return []; const t = this.now();
    let rows = this.db.prepare("select m.* from mem_fts join memories m on m.rowid=mem_fts.rowid where mem_fts match ? and m.status='active' order by bm25(mem_fts,1.0,0.3) limit 40").all(m) as Row[];
    // Languages written without spaces: match pairs of letters instead.
    if (!rows.length && /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0e00-\u0e7f]/.test(text)) { const c = [...text.replace(/[^\p{L}]/gu, '')], pairs = [...new Set(c.slice(0, -1).map((x, i) => x + c[i + 1]))].slice(0, 12); if (pairs.length) rows = this.db.prepare(`select * from memories where status='active' and (${pairs.map(() => 'instr(text,?)>0').join(' or ')}) limit 40`).all(...pairs) as Row[]; }
    return rows.map((r, i) => ({ r, s: (1 / (60 + i)) * (0.5 + r.importance / 10) * (r.pinned ? 1.5 : 0.5 + 0.5 * 2 ** (-(t - (r.last_used ?? r.created)) / (90 * DAY))) })).sort((a, b) => b.s - a.s).slice(0, k).map((x) => pub(x.r));
  }
  used(ids: string[]): void { const st = this.db.prepare('update memories set uses=uses+1, last_used=? where id=?'), t = this.now(); this.db.transaction(() => { for (const id of ids) st.run(t, id); })(); }
  list(all = false): Memory[] { return (this.db.prepare(`select * from memories ${all ? '' : "where status='active'"} order by pinned desc, updated desc`).all() as Row[]).map(pub); }
  /** The owner's own edit. The old text stays as history until the memory is deleted. */
  edit(id: string, p: { text?: string; area?: MemoryArea; pinned?: boolean }): SaveResult {
    const r = this.row(id); if (!r || r.status === 'superseded') return { ok: false, why: 'That memory is gone.' }; const text = p.text?.trim() ?? r.text, t = this.now();
    if (text.length < 3 || text.length > 1000) return { ok: false, why: 'A memory needs 3 to 1000 characters.' }; if (secretish(text)) return { ok: false, why: 'This looks like a password, key or card number. Jarvis does not keep those.' };
    this.db.transaction(() => {
      if (text !== r.text) this.db.prepare("insert into memories(id,area,text,quote,source_msg,status,importance,pinned,valid_from,valid_to,superseded_by,created,updated) values(?,?,?,?,?,'superseded',?,0,?,?,?,?,?)").run(randomUUID(), r.area, r.text, r.quote, r.source_msg, r.importance, r.valid_from, t, id, r.created, t);
      this.db.prepare("update memories set text=?, area=?, pinned=?, status='active', updated=?, valid_from=?, quote=?, source_msg=? where id=?").run(text, p.area ?? r.area, (p.pinned ?? !!r.pinned) ? 1 : 0, t, text !== r.text ? t : r.valid_from, text !== r.text ? text : r.quote, text !== r.text ? BY_HAND : r.source_msg, id);
    }).immediate(); return { ok: true, id };
  }
  /** Every version of one memory: from any of them up to the newest and down to the oldest. */
  chain(id: string): Memory[] { return this.whole(id).map(pub); }
  private whole(id: string): Row[] {
    return this.db.prepare('with recursive c(id) as (select ? union select m.id from memories m join c on m.superseded_by=c.id union select m.superseded_by from memories m join c on m.id=c.id where m.superseded_by is not null) select * from memories where id in (select id from c)').all(id) as Row[];
  }
  private bury(r: Row, t: number): void {
    this.db.prepare('delete from memories where id=?').run(r.id); if (r.source_msg !== BY_HAND) for (const h of new Set([this.hash(r.quote), this.hash(r.text)])) this.db.prepare('insert into memory_tombstones values(?,?,?)').run(r.source_msg, h, t);
    this.db.prepare("update tool_calls set preview='(forgotten)', summary=null, undo=null where name in ('remember','forget') and instr(preview,?)>0").run(r.text); // the list of past actions showed the words too
  }
  /** Removes it with all its versions. It can be brought back for ten minutes, from memory only: nothing about it stays on disk. */
  forget(id: string): boolean {
    const rows = this.whole(id); if (!rows.length) return false; const t = this.now();
    this.db.transaction(() => { for (const r of rows) this.bury(r, t); this.db.exec("insert into mem_fts(mem_fts) values('optimize')"); }).immediate();
    for (const [k, b] of this.bin) if (t - b.at > 600_000) this.bin.delete(k); this.bin.set(id, { at: t, rows }); return true;
  }
  restore(id: string): boolean {
    const b = this.bin.get(id); if (!b || this.now() - b.at > 600_000) return false; this.bin.delete(id);
    this.db.transaction(() => { for (const r of b.rows) { this.db.prepare('insert into memories(id,area,text,quote,source_msg,status,importance,pinned,valid_from,valid_to,superseded_by,uses,last_used,created,updated) values(@id,@area,@text,@quote,@source_msg,@status,@importance,@pinned,@valid_from,@valid_to,@superseded_by,@uses,@last_used,@created,@updated)').run(r); this.db.prepare('delete from memory_tombstones where source_msg=? and quote_hash in (?,?)').run(r.source_msg, this.hash(r.quote), this.hash(r.text)); } }).immediate(); return true;
  }
  /** Undo of a fresh save: brings back what it replaced, and the same words are not learned again. `old` = what it replaced, when the caller kept that itself. */
  unsave(id: string, kept?: { old?: string }): boolean {
    if (!kept && !this.made.has(id)) return false; const old = kept ? kept.old : this.made.get(id), rows = this.whole(id), me = rows.find((r) => r.id === id); if (!me) return false; if (me.superseded_by) return false; // already replaced again: undo that one first
    this.db.transaction(() => { if (old) this.db.prepare("update memories set status='active', valid_to=null, superseded_by=null where id=? and superseded_by=?").run(old, id); for (const r of rows) if (r.superseded_by === id && r.id !== old) this.bury(r, this.now()); this.bury(me, this.now()); }).immediate(); this.made.delete(id); return true;
  }
  /** Lessons from corrections, newest first. */
  lessons(max: number): Memory[] { return (this.db.prepare("select * from memories where status='active' and area='corrections' order by updated desc, rowid desc limit ?").all(max) as Row[]).map(pub); }
  wipe(): number { const n = this.db.prepare('delete from memories').run().changes; this.db.exec("insert into mem_fts(mem_fts) values('optimize')"); this.bin.clear(); return n; }
  /** Small things nobody used for half a year leave the prompt. The owner still sees them. */
  fade(): number { const t = this.now(); return this.db.prepare("update memories set status='archived', valid_to=? where status='active' and pinned=0 and importance<=4 and coalesce(last_used,created)<?").run(t, t - 180 * DAY).changes; }
}
