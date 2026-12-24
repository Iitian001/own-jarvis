import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.ts';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const DAYS = 90;

/** One-time tickets open the page; a cookie keeps it open. The database only holds hashes. */
export class Sessions {
  private db: Db; private tickets = new Map<string, number>(); private tries: number[] = []; private cache = new Map<string, number>();
  constructor(db: Db) { this.db = db; db.prepare('delete from auth_sessions where last_seen<?').run(Date.now() - DAYS * 864e5); }
  /** 256 random bits, works once, for 60 seconds. */
  ticket(ttlMs = 60_000): string { const t = randomBytes(32).toString('base64url'); this.tickets.set(hash(t), Date.now() + ttlMs); return t; }
  /** Returns a new session token, or why not. */
  pair(ticket: string): { token: string } | { error: 'slow down' | 'bad ticket' } {
    const now = Date.now(); this.tries = this.tries.filter((t) => t > now - 60_000); if (this.tries.length >= 10) return { error: 'slow down' }; this.tries.push(now);
    const h = Buffer.from(hash(ticket)); let ok = false;
    for (const [k, until] of this.tickets) { if (until < now) { this.tickets.delete(k); continue; } if (timingSafeEqual(Buffer.from(k), h)) { ok = true; this.tickets.delete(k); } }
    if (!ok) return { error: 'bad ticket' };
    const token = randomBytes(32).toString('base64url'); this.db.prepare('insert into auth_sessions values(?,?,?)').run(hash(token), now, now); return { token };
  }
  valid(token: string | undefined): boolean {
    if (!token) return false; const h = hash(token), now = Date.now(), seen = this.cache.get(h); if (seen && now - seen < 60_000) return true;
    const ok = this.db.prepare('update auth_sessions set last_seen=? where token_hash=? and last_seen>?').run(now, h, now - DAYS * 864e5).changes === 1;
    if (ok) this.cache.set(h, now); else this.cache.delete(h); return ok;
  }
  /** Signs every page out. */
  clear(): void { this.db.prepare('delete from auth_sessions').run(); this.cache.clear(); }
}
