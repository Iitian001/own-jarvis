import { createHmac } from 'node:crypto';
import type { AuditRow } from '../../shared/index.ts';
import { kv, type Db } from './db.ts';
import { cleanJson } from './secrets.ts';

type Row = { seq: number; ts: number; actor: string; kind: string; run_id: string | null; tool: string | null; body: string; prev: string; mac: string };
const MAX = 8000;

/** Append-only log. Each row is sealed with a key and chained to the row before, so edits, gaps and a cut-off end all show. */
export class Audit {
  private db: Db; private key: Buffer; private redact: (s: string) => string; private seq = 0; private last = 'start';
  constructor(db: Db, key: Buffer, redact: (s: string) => string) {
    this.db = db; this.key = key; this.redact = redact;
    const r = db.prepare('select seq, mac from audit order by seq desc limit 1').get() as Row | undefined;
    if (r) { this.seq = r.seq; this.last = r.mac; }
  }
  private mac(r: Omit<Row, 'mac'>): string { return createHmac('sha256', this.key).update(JSON.stringify([r.seq, r.ts, r.actor, r.kind, r.run_id, r.tool, r.body, r.prev])).digest('hex'); }
  private head(seq: number, mac: string): string { return createHmac('sha256', this.key).update(`head:${seq}:${mac}`).digest('hex'); }

  add(actor: string, kind: string, body: unknown, ref: { runId?: string; tool?: string } = {}): number {
    if (!this.db.open) return this.seq; // Jarvis has closed. The gate lets nothing new run then; work that ends this late has no line.
    let text = cleanJson(body, this.redact);
    if (text.length > MAX) text = JSON.stringify({ cut: true, start: text.slice(0, MAX) });
    const r = { seq: this.seq + 1, ts: Date.now(), actor, kind, run_id: ref.runId ?? null, tool: ref.tool ?? null, body: text, prev: this.last };
    const mac = this.mac(r);
    const write = () => {
      this.db.prepare('insert into audit values(@seq,@ts,@actor,@kind,@run_id,@tool,@body,@prev,@mac)').run({ ...r, mac });
      kv.set(this.db, 'audit_head', JSON.stringify({ seq: r.seq, seal: this.head(r.seq, mac) }));
    };
    if (this.db.inTransaction) write(); else this.db.transaction(write).immediate();
    this.seq = r.seq; this.last = mac;
    return r.seq;
  }
  list(o: { limit?: number; before?: number; runId?: string } = {}): AuditRow[] {
    // Rows are never changed; what the owner asked to forget (server/tools/forgotten.ts) is left out here.
    const gone = this.db.prepare("select 1 from sqlite_master where name='audit_hidden'").get() ? 'seq in (select seq from audit_hidden)' : '0';
    const rows = this.db.prepare(`select *, ${gone} as gone from audit where seq < @before and (@run is null or run_id = @run) order by seq desc limit @limit`).all({ before: o.before ?? Number.MAX_SAFE_INTEGER, run: o.runId ?? null, limit: Math.min(o.limit ?? 200, 1000) }) as (Row & { gone: number })[];
    const read = (r: Row): unknown => { try { return JSON.parse(r.body) as unknown; } catch { return { text: r.body }; } }; // a row an older version saved badly must not hide the whole log
    return rows.map((r) => ({ seq: r.seq, ts: r.ts, actor: r.actor, kind: r.kind, runId: r.run_id ?? undefined, tool: r.tool ?? undefined, body: r.gone ? { ...(/^(ask|approved|denied)$/.test(r.kind) ? { id: (read(r) as { id?: string }).id } : {}), preview: '(forgotten)', args: '(forgotten)' } : read(r) }));
  }
  verify(): { ok: boolean; rows: number; at?: number; why?: string } {
    let prev = 'start', n = 0;
    for (const r of this.db.prepare('select * from audit order by seq').iterate() as IterableIterator<Row>) {
      if (r.seq !== n + 1) return { ok: false, rows: n, at: n + 1, why: 'a row is missing' };
      if (r.prev !== prev || r.mac !== this.mac(r)) return { ok: false, rows: n, at: r.seq, why: 'a row was changed' };
      prev = r.mac; n++;
    }
    const h = kv.get(this.db, 'audit_head');
    if (h ? (JSON.parse(h) as { seal: string }).seal !== this.head(n, prev) : n > 0) return { ok: false, rows: n, at: n + 1, why: 'rows are missing at the end' };
    return { ok: true, rows: n };
  }
}
