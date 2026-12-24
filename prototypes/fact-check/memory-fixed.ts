import { DatabaseSync } from 'node:sqlite'; import { randomUUID } from 'node:crypto';
const DAY = 864e5; const STOP = new Set('a an the is are was were be do does did i my me you your of to in on at for and or it its this that what which who whom when where why how with have has had can could would should will about tell please'.split(' '));
export const q = (s: string) => [...new Set(s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [])].filter(w => !STOP.has(w)).slice(0, 24).map(w => `"${w}"`).join(' OR '); // quoted: user text can never be FTS syntax
const SECRET = /\b(sk-[\w-]{16,}|gh[pousr]_\w{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,})\b|-----BEGIN [A-Z ]*PRIVATE KEY|\b(password|passcode|pin|cvv)\b\s*(is|:|=)/i;
export class Memory { db; now; constructor(db: DatabaseSync, now = () => Date.now()) { this.db = db; this.now = now; db.exec(`
  create table messages(id text primary key,session text,role text,origin text,text text,ts int);
  create table memories(id text primary key,area text,text text,quote text,source_msg text,status text,importance int,pinned int default 0,valid_from int,valid_to int,superseded_by text,uses int default 0,last_used int,created int,updated int,vec blob);
  create virtual table mem_fts using fts5(text,area,content='memories',content_rowid='rowid',tokenize='porter unicode61 remove_diacritics 2');
  create trigger m_i after insert on memories begin insert into mem_fts(rowid,text,area) values(new.rowid,new.text,new.area); end;
  create trigger m_d after delete on memories begin insert into mem_fts(mem_fts,rowid,text,area) values('delete',old.rowid,old.text,old.area); end;
  create trigger m_u after update of text,area on memories begin insert into mem_fts(mem_fts,rowid,text,area) values('delete',old.rowid,old.text,old.area); insert into mem_fts(rowid,text,area) values(new.rowid,new.text,new.area); end;
  create table memory_tombstones(source_msg text,quote_hash text,ts int);
  pragma secure_delete=on;`); }
  msg(role: string, origin: string, text: string) { const id = randomUUID(); this.db.prepare('insert into messages values(?,?,?,?,?,?)').run(id, 's', role, origin, text, this.now()); return id; }
  save(m: { area: string; text: string; quote: string; source: string; supersedes?: string; importance?: number; pinned?: boolean }) {
    const s = this.db.prepare('select * from messages where id=?').get(m.source) as any; if (!s || s.role !== 'user' || s.origin !== 'owner') return { ok: false, why: 'source is not an owner message' };
    const n = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); if (n(m.quote).length < 3 || !n(s.text).includes(n(m.quote))) return { ok: false, why: 'quote not in the message' }; const facts = (x: string) => x.toLowerCase().match(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\w|\d[\d ().-]*\d|\d/g) ?? []; const have = s.text.toLowerCase(); if (facts(m.text).some(f => !have.includes(f))) return { ok: false, why: 'an address or number is not from the owner' };
    const luhn = (x: string) => (x.match(/\d[\d -]{11,}\d/g) ?? []).some(c => { const d = c.replace(/\D/g, ''); let n = 0; [...d].reverse().forEach((c, i) => { let v = +c; if (i % 2 && (v *= 2) > 9) v -= 9; n += v; }); return n % 10 === 0; });
    if (SECRET.test(m.text) || SECRET.test(m.quote) || luhn(m.text) || luhn(m.quote)) return { ok: false, why: 'looks like a secret' };
    const id = randomUUID(), t = this.now(); this.db.exec('begin immediate'); this.db.prepare("insert into memories(id,area,text,quote,source_msg,status,importance,pinned,valid_from,created,updated) values(?,?,?,?,?,'active',?,?,?,?,?)").run(id, m.area, m.text, m.quote, m.source, m.importance ?? 5, m.pinned ? 1 : 0, t, t, t);
    if (m.supersedes) this.db.prepare("update memories set status='superseded',valid_to=?,superseded_by=? where id=?").run(t, id, m.supersedes); this.db.exec('commit'); return { ok: true, id }; }
  recall(text: string, k = 8) { const m = q(text); if (!m) return []; const rows = this.db.prepare(`select m.*,bm25(mem_fts,1.0,0.3) s from mem_fts join memories m on m.rowid=mem_fts.rowid where mem_fts match ? and m.status='active' order by s limit 40`).all(m) as any[];
    const t = this.now(); return rows.map((r, i) => ({ ...r, score: 1 / (60 + i) * (0.5 + r.importance / 10) * (r.pinned ? 1.5 : 0.5 + 0.5 * 2 ** (-(t - (r.last_used ?? r.created)) / (90 * DAY))) })).sort((a, b) => b.score - a.score).slice(0, k); }
  decay() { const t = this.now(); return this.db.prepare("update memories set status='archived',valid_to=? where status='active' and pinned=0 and importance<=4 and coalesce(last_used,created)<?").run(t, t - 180 * DAY).changes; }
  forget(id: string) { this.db.prepare('with recursive c(id) as (select ? union select m.id from memories m join c on m.superseded_by=c.id) delete from memories where id in (select id from c)').run(id); this.db.exec("insert into mem_fts(mem_fts) values('optimize')"); }
}
