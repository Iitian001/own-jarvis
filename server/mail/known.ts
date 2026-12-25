import { MAIL_PROVIDERS } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import type { Accounts } from './accounts.ts';

const PUBLIC = new Set(MAIL_PROVIDERS.flatMap((p) => p.domains));
/** The same picture to a quick eye: rn and m, l and 1, o and 0. */
const shape = (s: string): string => s.toLowerCase().replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/cl/g, 'd').replace(/0/g, 'o').replace(/[1i|]/g, 'l').replace(/5/g, 's').replace(/[-_.]/g, '');
/** At most one letter more, less, other or swapped. */
function oneOff(a: string, b: string): boolean { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)); }
const label = (d: string): string => { const l = d.split('.'); return l.at(l.length > 2 && l.at(-2)!.length <= 3 && l.at(-1)!.length === 2 ? -3 : -2) ?? ''; };
const under = (a: string, b: string): boolean => a === b || a.endsWith('.' + b) || b.endsWith('.' + a);
/** Could the owner take `a` for `b`? */
export function alike(a: string, b: string): boolean {
  const [la = '', da = ''] = a.toLowerCase().split('@'), [lb = '', db = ''] = b.toLowerCase().split('@'); if (la === lb && da === db) return false;
  const local = la === lb || shape(la) === shape(lb) || (Math.min(la.length, lb.length) >= 3 && oneOff(la, lb)); if (under(da, db)) return local && la !== lb;
  const own = label(db), domain = shape(da) === shape(db) || (Math.min(da.length, db.length) >= 8 && oneOff(da, db)) || (own.length >= 4 && label(da) === own); return PUBLIC.has(db) ? (domain && local) || da.includes(db) : domain || (own.length >= 5 && da.slice(0, da.lastIndexOf('.')).includes(own));
}

/** Whom the owner writes to: his own addresses, where mail went before, and what he wrote or keeps in his memory. */
export class Known {
  private ctx: ModuleContext; private acc: Accounts; private cache?: { at: number; list: string[] };
  constructor(ctx: ModuleContext, acc: Accounts) { this.ctx = ctx; this.acc = acc; }
  /** Did the owner write this address himself, keep it in his memory, or has mail gone there before? */
  has(address: string): boolean {
    const a = address.toLowerCase(), db = this.ctx.db, esc = `%${a.replace(/[\\%_]/g, '\\$&')}%`, has = (t: string) => new RegExp(`(?<![\\w.+-])${a.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![\\w-]|\\.\\w)`, 'i').test(t);
    if (this.acc.list().some((x) => x.address.toLowerCase() === a)) return true;
    if ((db.prepare("select text from messages where role='user' and origin='owner' and text like ? escape '\\' order by ts desc limit 20").pluck().all(esc) as string[]).some(has)) return true;
    if ((db.prepare("select to_all from mail_out where state='sent' and to_all like ? escape '\\' limit 20").pluck().all(esc) as string[]).some(has)) return true;
    try { if ((this.ctx.services.tryGet('contacts')?.emails() ?? []).some((e) => e === a)) return true; } catch { /* contacts part missing */ }
    try { return (this.ctx.services.tryGet('memory')?.recall(address, 8) ?? []).some((m) => has(m.text)); } catch { return false; }
  }
  private list(): string[] {
    if (this.cache && Date.now() - this.cache.at < 5000) return this.cache.list; const db = this.ctx.db, out = new Set(this.acc.list().map((a) => a.address.toLowerCase())), from = (l: string[]) => { for (const t of l) for (const m of t.slice(0, 20_000).matchAll(/[\w.+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,6}/gi)) if (out.size < 800) out.add(m[0].toLowerCase().replace(/\.+$/, '')); };
    from(db.prepare("select to_all from mail_out where state='sent' order by at desc limit 500").pluck().all() as string[]); from(db.prepare("select text from messages where role='user' and origin='owner' and text like '%@%' order by ts desc limit 300").pluck().all() as string[]); try { for (const e of this.ctx.services.tryGet('contacts')?.emails() ?? []) if (out.size < 800) out.add(e); } catch { /* contacts part missing */ } this.cache = { at: Date.now(), list: [...out] }; return this.cache.list;
  }
  /** A known address that this one could be taken for. `writing`: also a slip inside the same domain. */
  twin(address: string, writing = false): string | undefined { const a = address.toLowerCase(), l = this.list(), d = a.split('@')[1]; return l.includes(a) ? undefined : l.find((b) => (writing || b.split('@')[1] !== d) && alike(a, b)); }
}
