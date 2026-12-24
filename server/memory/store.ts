import { createHash, randomUUID } from 'node:crypto';
import type { Memory, MemoryArea, NewMemory, SaveResult } from '../../shared/index.ts';
import type { Db } from '../core/db.ts';

const DAY = 864e5, STOP = new Set('a an the is are was were be do does did i my me you your of to in on at for and or it its this that what which who whom when where why how with have has had can could would should will about tell please'.split(' '));
const words = (s: string): string[] => [...new Set(s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => !STOP.has(w)).slice(0, 24);
/** Every word is quoted, so nobody's text can become search syntax. */
export const query = (s: string): string => words(s).map((w) => `"${w}"`).join(' OR ');
export const norm = (x: string): string => x.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const SECRET = /\b(sk-[\w-]{16,}|gh[pousr]_\w{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,})\b|-----BEGIN [A-Z ]*PRIVATE KEY|\b(password|passcode|passwort|contraseña|pin( code| number)?|cvv|cvc|otp|2fa code|security code|api key)\b\s*(is|=|:|are|was)/i;
/** Card numbers, found by their checksum. */
const card = (x: string): boolean => (x.match(/\d[\d -]{11,}\d/g) ?? []).some((c) => { const d = c.replace(/\D/g, ''); if (d.length < 13 || d.length > 19) return false; let n = 0; [...d].reverse().forEach((ch, i) => { let v = +ch; if (i % 2 && (v *= 2) > 9) v -= 9; n += v; }); return n % 10 === 0; });
export const secretish = (x: string): boolean => SECRET.test(x) || card(x);
/** Addresses and numbers. A memory may only contain those the owner wrote. */
const exact = (x: string): string[] => x.toLowerCase().match(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\w|\d[\d ().-]*\d|\d/g) ?? [];

type Row = { id: string; area: MemoryArea; text: string; quote: string; source_msg: string; status: Memory['status']; importance: number; pinned: number; valid_from: number; valid_to: number | null; superseded_by: string | null; uses: number; last_used: number | null; created: number; updated: number };
const pub = (r: Row): Memory => ({ id: r.id, area: r.area, text: r.text, quote: r.quote, sourceMessageId: r.source_msg, status: r.status, importance: r.importance, pinned: !!r.pinned, created: r.created, updated: r.updated, ...(r.last_used ? { lastUsed: r.last_used } : {}), ...(r.superseded_by ? { supersededBy: r.superseded_by } : {}) });
/** The source of memories the owner typed on the Memory page. */
export const BY_HAND = 'owner-page';

export class MemoryStore {
  private db: Db; private now: () => number; private bin = new Map<string, { at: number; rows: Row[] }>();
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
      const said = this.owner(s.c); if (exact(text).some((f) => !said.includes(f.trim()))) return { ok: false, why: 'An address or number in it did not come from the owner.' };
      if (this.db.prepare('select 1 from memory_tombstones where source_msg=? and quote_hash in (?,?)').get(m.sourceMessageId, this.hash(m.quote), this.hash(text))) return { ok: false, why: 'The owner asked to forget this.' };
    }
    const same = (this.db.prepare("select id, text from memories where status='active'").all() as { id: string; text: string }[]).find((r) => norm(r.text) === norm(text)); if (same) return { ok: true, id: same.id };
    if (m.supersedes && this.row(m.supersedes)?.status !== 'active') return { ok: false, why: 'The memory to replace is not there.' };
    const id = randomUUID(), t = this.now();
    this.db.transaction(() => {
      this.db.prepare("insert into memories(id,area,text,quote,source_msg,status,importance,pinned,valid_from,created,updated) values(?,?,?,?,?,'active',?,?,?,?,?)").run(id, m.area, text, m.quote.slice(0, 1000), m.sourceMessageId, Math.min(10, Math.max(1, Math.round(m.importance ?? 5))), m.pinned ? 1 : 0, t, t, t);
      if (m.supersedes) this.db.prepare("update memories set status='superseded', valid_to=?, superseded_by=? where id=?").run(t, id, m.supersedes);
    }).immediate(); return { ok: true, id };
  }
  /** Everything the owner said in one chat, for the check above. */
  private owner(conversation: string): string { return (this.db.prepare("select text from messages where conversation_id=? and role='user' and origin='owner' order by ts desc limit 40").pluck().all(conversation) as string[]).join('\n').toLowerCase(); }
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
  /** Removes it with all its older versions. It can be brought back for ten minutes, from memory only: nothing about it stays on disk. */
  forget(id: string): boolean {
    const rows = this.db.prepare('with recursive c(id) as (select ? union select m.id from memories m join c on m.superseded_by=c.id) select * from memories where id in (select id from c)').all(id) as Row[]; if (!rows.length) return false; const t = this.now();
    this.db.transaction(() => { for (const r of rows) { this.db.prepare('delete from memories where id=?').run(r.id); if (r.source_msg !== BY_HAND) for (const h of new Set([this.hash(r.quote), this.hash(r.text)])) this.db.prepare('insert into memory_tombstones values(?,?,?)').run(r.source_msg, h, t); } this.db.exec("insert into mem_fts(mem_fts) values('optimize')"); }).immediate();
    for (const [k, b] of this.bin) if (t - b.at > 600_000) this.bin.delete(k); this.bin.set(id, { at: t, rows }); return true;
  }
  restore(id: string): boolean {
    const b = this.bin.get(id); if (!b || this.now() - b.at > 600_000) return false; this.bin.delete(id);
    this.db.transaction(() => { for (const r of b.rows) { this.db.prepare('insert into memories(id,area,text,quote,source_msg,status,importance,pinned,valid_from,valid_to,superseded_by,uses,last_used,created,updated) values(@id,@area,@text,@quote,@source_msg,@status,@importance,@pinned,@valid_from,@valid_to,@superseded_by,@uses,@last_used,@created,@updated)').run(r); this.db.prepare('delete from memory_tombstones where source_msg=? and quote_hash in (?,?)').run(r.source_msg, this.hash(r.quote), this.hash(r.text)); } }).immediate(); return true;
  }
  /** Undo of a fresh save: also brings back what it replaced. */
  unsave(id: string): void { this.db.transaction(() => { this.db.prepare("update memories set status='active', valid_to=null, superseded_by=null where superseded_by=?").run(id); this.db.prepare('delete from memories where id=?').run(id); }).immediate(); }
  wipe(): number { const n = this.db.prepare('delete from memories').run().changes; this.db.exec("insert into mem_fts(mem_fts) values('optimize')"); this.bin.clear(); return n; }
  /** Small things nobody used for half a year leave the prompt. The owner still sees them. */
  fade(): number { const t = this.now(); return this.db.prepare("update memories set status='archived', valid_to=? where status='active' and pinned=0 and importance<=4 and coalesce(last_used,created)<?").run(t, t - 180 * DAY).changes; }
}
