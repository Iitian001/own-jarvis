import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { proofText, type ProveAnswer } from '../../shared/index.ts';
import type { Db } from './db.ts';

const sha = (s: string | Buffer) => createHash('sha256').update(s).digest(), hash = (s: string | Buffer) => sha(s).toString('hex');
const sign = (secret: Buffer, text: string) => createHmac('sha256', secret).update(text).digest('hex'), eq = (a: string, b: string) => timingSafeEqual(sha(a), sha(b));
const DAYS = 30;

/**
 * One-time tickets open the page and give it a session key. The page keeps the key in its tab and sends it in a header: never in a cookie,
 * because browsers send cookies to every program on this computer, whatever its port.
 * After signing in, the page does not send the key either: it asks for a proof (shared/prove.ts) and then uses a pass made for this start of Jarvis.
 * `secret` = SHA-256 of the key, `id` = SHA-256 of the secret. The database holds the id, and the secret locked with a key from the system's store.
 */
export class Sessions {
  private db: Db; private lock: Buffer; private port: () => number; private readonly start = randomBytes(32).toString('base64url'); private tickets = new Map<string, number>(); private tries: number[] = []; private cache = new Map<string, number>();
  constructor(db: Db, lock: Buffer, port: () => number) { this.db = db; this.lock = lock; this.port = port; db.prepare('delete from auth_sessions where last_seen<?').run(Date.now() - DAYS * 864e5); }
  /** 256 random bits, works once, for 60 seconds. */
  ticket(ttlMs = 60_000): string { const t = randomBytes(32).toString('base64url'); this.tickets.set(hash(t), Date.now() + ttlMs); return t; }
  /** Returns a new session key, or why not. */
  pair(ticket: string): { key: string } | { error: 'slow down' | 'bad ticket' } {
    const now = Date.now(); this.tries = this.tries.filter((t) => t > now - 60_000);
    const h = Buffer.from(hash(ticket)); let ok = false;
    for (const [k, until] of this.tickets) { if (until < now) { this.tickets.delete(k); continue; } if (timingSafeEqual(Buffer.from(k), h)) { ok = true; this.tickets.delete(k); } }
    // Only wrong ones are counted, so nobody can keep the owner out by guessing.
    if (!ok) { if (this.tries.length >= 10) return { error: 'slow down' }; this.tries.push(now); return { error: 'bad ticket' }; }
    const key = randomBytes(32).toString('base64url'), secret = sha(key), id = hash(secret); this.db.prepare('insert into auth_sessions(token_hash,created,last_seen,sealed) values(?,?,?,?)').run(id, now, now, this.turn(id, secret).toString('base64')); return { key };
  }
  /** Locks and unlocks a secret: each id has its own mask, used for this one value only. */
  private turn(id: string, x: Buffer): Buffer { const m = createHmac('sha256', this.lock).update(id).digest(); return Buffer.from(x.map((b, i) => b ^ m[i]!)); }
  private secret(id: string): Buffer | undefined { const r = this.db.prepare('select sealed from auth_sessions where token_hash=? and last_seen>?').pluck().get(id, Date.now() - DAYS * 864e5) as string | null | undefined, s = r ? this.turn(id, Buffer.from(r, 'base64')) : undefined; return s && hash(s) === id ? s : undefined; }
  /** "I am the Jarvis you signed in to." Says nothing about the key, and nothing is changed by asking. */
  prove(id: string, nonce: string): ProveAnswer | undefined { const s = nonce.length >= 32 ? this.secret(id) : undefined; return s && { start: this.start, proof: sign(s, proofText.server(this.port(), nonce, this.start)) }; }
  /** The key itself (programs that just got it), or the pass a page made after our proof. A pass ends with this start of Jarvis. */
  valid(key: string | undefined): boolean {
    if (!key) return false; const h = hash(key), now = Date.now(), seen = this.cache.get(h); if (seen && now - seen < 60_000) return true;
    const dot = key.indexOf('.'), id = dot < 0 ? hash(sha(key)) : key.slice(0, dot), s = this.secret(id);
    const ok = !!s && (dot < 0 || eq(key.slice(dot + 1), sign(s, proofText.page(this.port(), this.start)))) && this.db.prepare('update auth_sessions set last_seen=? where token_hash=?').run(now, id).changes === 1;
    if (ok) this.cache.set(h, now); else this.cache.delete(h); return ok;
  }
  /** Signs every page out. */
  clear(): void { this.db.prepare('delete from auth_sessions').run(); this.cache.clear(); }
}
