import { randomUUID } from 'node:crypto';
import type { Contact, ContactDraft, ContactSave } from '../../shared/index.ts';
import type { Db } from '../core/db.ts';
import { proven, secretish } from '../memory/store.ts';

export const BY_HAND = 'owner-page';
const MAX = 300;
const fold = (s: string): string => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const namesOf = (c: Contact): string[] => [c.name, ...c.nicknames];
const digits = (s: string): string => s.replace(/[^\d+]/g, '');

type Row = { id: string; name: string; nicknames: string; phone: string | null; email: string | null; created: number; updated: number };
const pub = (r: Row): Contact => ({ id: r.id, name: r.name, nicknames: JSON.parse(r.nicknames) as string[], ...(r.phone ? { phone: r.phone } : {}), ...(r.email ? { email: r.email } : {}), created: r.created, updated: r.updated });

/** Contacts that fit `said`. Exact name or nickname wins. A first name counts only when it belongs to these people and nobody else is mixed in. */
export function fit(said: string, list: Contact[]): Contact[] {
  const q = fold(said.replace(/^(my|to)\s+/i, '')); if (q.length < 2) return [];
  const exact = list.filter((c) => namesOf(c).some((n) => fold(n) === q)); if (exact.length) return exact;
  return list.filter((c) => namesOf(c).some((n) => fold(n).split(' ')[0] === q));
}

const cleanName = (s: string): string => s.replace(/\s+/g, ' ').trim();
const cleanNicks = (list: string[] | undefined, name: string): string[] => [...new Set((list ?? []).map(cleanName).filter((n) => n && fold(n) !== fold(name)))].slice(0, 8);
const cleanPhone = (s: string | undefined): string | undefined => { if (!s?.trim()) return undefined; const d = digits(s); return d.replace(/\D/g, '').length >= 7 && d.replace(/\D/g, '').length <= 15 ? d : undefined; };
const cleanEmail = (s: string | undefined): string | undefined => { const e = s?.trim().toLowerCase(); return e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120 ? e : undefined; };

export class ContactStore {
  private db: Db; private now: () => number;
  constructor(db: Db, now: () => number = Date.now) { this.db = db; this.now = now; }
  list(): Contact[] { return (this.db.prepare('select * from contacts order by name collate nocase, created').all() as Row[]).map(pub); }
  get(id: string): Contact | undefined { const r = this.db.prepare('select * from contacts where id=?').get(id) as Row | undefined; return r && pub(r); }
  fit(said: string): Contact[] { return fit(said, this.list()); }
  /** The one contact that fits, or undefined when none or several do. */
  one(said: string): Contact | undefined { const hit = this.fit(said); return hit.length === 1 ? hit[0] : undefined; }

  /** Owner page: no quote. Chat: only the owner's words, and every number and address must be in those words. Outside text never reaches here as a source. */
  save(d: ContactDraft, o: { id?: string; sourceMessageId: string; quote?: string; conversationId?: string }): ContactSave {
    const name = cleanName(d.name); if (name.length < 1 || name.length > 80) return { ok: false, why: 'A contact needs a name of 1 to 80 characters.' };
    const nicknames = cleanNicks(d.nicknames, name); if (nicknames.some((n) => n.length > 40)) return { ok: false, why: 'Another name is too long.' };
    if (d.phone?.trim() && !cleanPhone(d.phone)) return { ok: false, why: 'That does not look like a phone number.' };
    if (d.email?.trim() && !cleanEmail(d.email)) return { ok: false, why: 'That does not look like an email address.' };
    const phone = cleanPhone(d.phone), email = cleanEmail(d.email);
    const blob = [name, ...nicknames, phone, email].filter(Boolean).join(' ');
    if (secretish(blob) || (o.quote && secretish(o.quote))) return { ok: false, why: 'This looks like a password, key or card number. Jarvis does not keep those.' };
    if (o.sourceMessageId !== BY_HAND) {
      const s = this.db.prepare('select role, origin, text, conversation_id c from messages where id=?').get(o.sourceMessageId) as { role: string; origin: string; text: string; c: string } | undefined;
      if (!s || s.role !== 'user' || s.origin !== 'owner') return { ok: false, why: 'Only something the owner said can become a contact.' };
      if (this.db.prepare('select incognito from conversations where id=?').pluck().get(s.c) === 1) return { ok: false, why: 'Nothing is saved from a private chat.' };
      const q = fold(o.quote ?? ''); if (q.length < 2 || !fold(s.text).includes(q)) return { ok: false, why: 'The quote is not in the owner\'s message.' };
      const said = (this.db.prepare("select text from messages where conversation_id=? and role='user' and origin='owner' order by ts desc limit 40").pluck().all(s.c) as string[]).join('\n;\n');
      if (!proven(blob, said)) return { ok: false, why: 'A number or address in it did not come from the owner.' };
    }
    const t = this.now();
    if (o.id) {
      if (!this.get(o.id)) return { ok: false, why: 'That contact is gone.' };
      this.db.prepare('update contacts set name=?, nicknames=?, phone=?, email=?, updated=? where id=?').run(name, JSON.stringify(nicknames), phone ?? null, email ?? null, t, o.id);
      return { ok: true, id: o.id, contact: this.get(o.id)! };
    }
    if ((this.db.prepare('select count(*) from contacts').pluck().get() as number) >= MAX) return { ok: false, why: 'The contact list is full.' };
    const same = this.list().find((c) => fold(c.name) === fold(name) && (c.phone ?? '') === (phone ?? '') && (c.email ?? '') === (email ?? ''));
    if (same) return { ok: true, id: same.id, contact: same };
    const id = randomUUID();
    this.db.prepare('insert into contacts(id,name,nicknames,phone,email,created,updated) values(?,?,?,?,?,?,?)').run(id, name, JSON.stringify(nicknames), phone ?? null, email ?? null, t, t);
    return { ok: true, id, contact: this.get(id)! };
  }
  forget(id: string): boolean { return this.db.prepare('delete from contacts where id=?').run(id).changes > 0; }
  emails(): string[] { return this.list().flatMap((c) => (c.email ? [c.email] : [])); }
}
