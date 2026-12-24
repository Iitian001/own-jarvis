import { createHmac } from 'node:crypto'; import type { Db } from './db.ts';
const redact = (s: string) => s.replace(/(sk-[A-Za-z0-9_-]{6})[A-Za-z0-9_-]+/g, '$1…').replace(/(Bearer\s+)[\w.~+/-]+=*/gi, '$1…');
export class Audit {
  db: Db; key: Buffer; on: (e: any) => void;
  constructor(db: Db, key: Buffer, on: (e: any) => void = () => {}) { this.db = db; this.key = key; this.on = on; }
  mac(seq: number, ts: number, actor: string, kind: string, body: string, prev: string) { return createHmac('sha256', this.key).update(JSON.stringify([seq, ts, actor, kind, body, prev])).digest('hex'); }
  add(actor: string, kind: string, body: unknown) {
    const last = this.db.prepare('SELECT seq, mac FROM audit ORDER BY seq DESC LIMIT 1').get() as any; const seq = (last?.seq ?? 0) + 1, prev = last?.mac ?? 'genesis', ts = Date.now(), b = redact(JSON.stringify(body));
    const mac = this.mac(seq, ts, actor, kind, b, prev);
    this.db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?,?)').run(seq, ts, actor, kind, b, prev, mac);
    this.db.prepare("INSERT INTO kv VALUES('audit_head',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify({ seq, mac: createHmac('sha256', this.key).update('head' + seq + mac).digest('hex') }));
    this.on({ seq, ts, actor, kind, body }); return seq;
  }
  verify(): { ok: boolean; at?: number; why?: string; n: number } {
    let prev = 'genesis', n = 0, lastMac = '';
    for (const r of this.db.prepare('SELECT * FROM audit ORDER BY seq').all() as any[]) {
      if (r.seq !== n + 1) return { ok: false, at: n + 1, why: 'missing row', n };
      if (r.prev !== prev || r.mac !== this.mac(r.seq, r.ts, r.actor, r.kind, r.body, r.prev)) return { ok: false, at: r.seq, why: 'altered row', n };
      prev = lastMac = r.mac; n++;
    }
    const h = this.db.prepare("SELECT v FROM kv WHERE k='audit_head'").get() as any;
    if (h && JSON.parse(h.v).mac !== createHmac('sha256', this.key).update('head' + n + lastMac).digest('hex')) return { ok: false, at: n + 1, why: 'tail truncated', n };
    return { ok: true, n };
  }
}
