import { Entry } from '@napi-rs/keyring';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { kv, type Db } from './db.ts';

type Backend = 'windows-credential-manager' | 'mac-keychain' | 'file';
/** Common key and token shapes, for text that never went through set(). */
const SHAPES: [RegExp, string][] = [
  [/\b(sk-[A-Za-z0-9_-]{4})[A-Za-z0-9_-]{8,}/g, '$1[hidden]'], [/\b(gh[pousr]_)\w{20,}/g, '$1[hidden]'], [/\bAKIA[0-9A-Z]{16}\b/g, '[hidden]'],
  [/\b(xox[abprs]-)[\w-]{8,}/g, '$1[hidden]'], [/(Bearer\s+)[\w.~+/-]{12,}=*/gi, '$1[hidden]'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[hidden]'],
];

/** Signed tokens: three long parts with dots, the first one starts with eyJ. Read part by part, because one pattern for all of it takes minutes on a page full of "eyJ-eyJ-eyJ". */
const tokens = (s: string): string => (!s.includes('eyJ') ? s : s.replace(/[\w.-]{29,}/g, (w) => {
  if (!w.includes('eyJ')) return w; const p = w.split('.'), out: string[] = [];
  for (let i = 0; i < p.length; i++) { const at = i + 2 < p.length && p[i + 1]!.length >= 8 && p[i + 2]!.length >= 8 ? p[i]!.search(/\beyJ[\w-]{8}/) : -1; if (at < 0) out.push(p[i]!); else { out.push(p[i]!.slice(0, at) + '[hidden]'); i += 2; } } return out.join('.');
}));

/** Keys and tokens known by their shape. For places that do not have the saved ones, such as "npm run report". */
export const hideShapes = (s: string): string => { for (const [re, to] of SHAPES) s = s.replace(re, to); return tokens(s); };

/** JSON text without secrets. Each text is cleaned by itself first: cleaned as one piece, a key with a quote in it stays, and a cut-off key can take the closing quotes with it. */
export function cleanJson(v: unknown, redact: (s: string) => string): string {
  const walk = (x: unknown): unknown => (typeof x === 'string' ? redact(x) : Array.isArray(x) ? x.map(walk) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [redact(k), walk(y)])) : x);
  const s = JSON.stringify(walk(JSON.parse(JSON.stringify(v ?? null)))), t = redact(s); try { JSON.parse(t); return t; } catch { return s; }
}

/** One master key in the system's own store; every secret is AES-256-GCM in SQLite, tied to its name and binding (such as a provider's origin). */
export class Secrets {
  private db: Db; private key: Buffer; private known = new Set<string>();
  readonly backend: Backend; readonly note: string;

  constructor(db: Db, config: Config) {
    this.db = db;
    const file = path.join(config.dataDir, 'master.key');
    const wanted = kv.get(db, 'keystore') as Backend | undefined;
    const native: Backend | null = process.env.JARVIS_KEYSTORE === 'file' ? null : process.platform === 'win32' ? 'windows-credential-manager' : process.platform === 'darwin' ? 'mac-keychain' : null;
    const account = createHash('sha256').update(config.dataDir).digest('hex').slice(0, 24);
    let key: Buffer | undefined, backend: Backend = 'file', why = '';
    if (native && wanted !== 'file') {
      try {
        const entry = new Entry('Jarvis', account); const old = entry.getPassword();
        if (old) key = Buffer.from(old, 'base64');
        else if (wanted === native) throw new Error('KEY_LOST');
        else { const k = randomBytes(32).toString('base64'); entry.setPassword(k); if (entry.getPassword() !== k) throw new Error('did not keep the key'); key = Buffer.from(k, 'base64'); }
        backend = native;
      } catch (e) {
        if (wanted === native) throw new Error('Jarvis cannot read its key from the system store. Saved sign-ins cannot be opened. Unlock the system store, or delete the row "keystore" and sign in again.', { cause: e });
        why = ' The system store did not work here.';
      }
    }
    if (!key) {
      if (fs.existsSync(file)) key = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64');
      else { key = randomBytes(32); fs.writeFileSync(file, key.toString('base64'), { mode: 0o600, flag: 'wx' }); }
    }
    if (key.length !== 32) throw new Error('The saved key is damaged.');
    kv.set(db, 'keystore', backend);
    this.key = key; this.backend = backend;
    this.note = backend === 'file' ? `Keys are encrypted, but the key that opens them is a file in the Jarvis folder. Any program running as you could read it.${why}`
      : backend === 'mac-keychain' ? 'Keys are encrypted. The key that opens them is in your Mac keychain.' : 'Keys are encrypted. The key that opens them is in Windows Credential Manager.';
    for (const n of this.names()) { const v = this.get(n); if (v) this.remember(v); }
  }
  /** A separate key for another purpose (for example the audit log). */
  derive(purpose: string): Buffer { return createHmac('sha256', this.key).update('jarvis:' + purpose).digest(); }

  set(name: string, value: string, binding = ''): void {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.key, iv); c.setAAD(Buffer.from(name + '\0' + binding));
    const data = Buffer.concat([c.update(value, 'utf8'), c.final()]), now = Date.now();
    this.db.prepare('insert into secrets values(@name,@binding,@iv,@tag,@data,@now,@now) on conflict(name) do update set binding=excluded.binding, iv=excluded.iv, tag=excluded.tag, data=excluded.data, updated=excluded.updated').run({ name, binding, iv, tag: c.getAuthTag(), data, now });
    this.remember(value);
  }
  /** Undefined when missing, or when `binding` is not the one it was saved with. */
  get(name: string, binding?: string): string | undefined {
    const r = this.db.prepare('select * from secrets where name=?').get(name) as { binding: string; iv: Buffer; tag: Buffer; data: Buffer } | undefined;
    if (!r || (binding !== undefined && r.binding !== binding)) return undefined;
    try { const d = createDecipheriv('aes-256-gcm', this.key, r.iv); d.setAAD(Buffer.from(name + '\0' + r.binding)); d.setAuthTag(r.tag); return Buffer.concat([d.update(r.data), d.final()]).toString('utf8'); } catch { return undefined; }
  }
  has(name: string): boolean { return !!this.db.prepare('select 1 from secrets where name=?').get(name); }
  delete(name: string): boolean { return this.db.prepare('delete from secrets where name=?').run(name).changes === 1; }
  names(): string[] { return this.db.prepare('select name from secrets order by name').pluck().all() as string[]; }

  private remember(v: string): void {
    if (v.length >= 8) this.known.add(v);
    try { const j: unknown = JSON.parse(v); if (j && typeof j === 'object') for (const x of Object.values(j)) if (typeof x === 'string' && x.length >= 20) this.known.add(x); } catch { /* not JSON */ }
  }
  /** Use on anything that goes to a log, the audit, a model or the page. */
  redact(s: string): string {
    for (const k of this.known) if (s.includes(k)) s = s.replaceAll(k, '[hidden]');
    return hideShapes(s);
  }
}
