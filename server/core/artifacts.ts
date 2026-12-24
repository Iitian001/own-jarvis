import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db.ts';

export type Artifact = { id: string; name: string; mime: string; bytes: number; untrusted: boolean; private: boolean; created: number; runId?: string };
type Row = { id: string; run_id: string | null; name: string; mime: string; file: string; bytes: number; untrusted: number; private: number; created: number };

/** Files Jarvis makes or keeps for itself: long tool results, pictures, reports. */
export class Artifacts {
  private db: Db; private dir: string;
  constructor(db: Db, dir: string) { this.db = db; this.dir = dir; }
  save(o: { name: string; mime: string; data: string | Uint8Array; runId?: string; untrusted?: boolean; private?: boolean }): Artifact {
    const id = randomUUID().slice(0, 13), buf = typeof o.data === 'string' ? Buffer.from(o.data) : Buffer.from(o.data), now = Date.now();
    fs.writeFileSync(path.join(this.dir, id), buf, { mode: 0o600 });
    this.db.prepare('insert into artifacts values(?,?,?,?,?,?,?,?,?)').run(id, o.runId ?? null, o.name, o.mime, id, buf.length, o.untrusted ? 1 : 0, o.private ? 1 : 0, now);
    return { id, name: o.name, mime: o.mime, bytes: buf.length, untrusted: !!o.untrusted, private: !!o.private, created: now, runId: o.runId };
  }
  info(id: string): Artifact | undefined { const r = this.db.prepare('select * from artifacts where id=?').get(id) as Row | undefined; return r && { id: r.id, name: r.name, mime: r.mime, bytes: r.bytes, untrusted: !!r.untrusted, private: !!r.private, created: r.created, runId: r.run_id ?? undefined }; }
  read(id: string): Buffer | undefined { const r = this.db.prepare('select file from artifacts where id=?').pluck().get(id) as string | undefined; if (!r) return undefined; try { return fs.readFileSync(path.join(this.dir, r)); } catch { return undefined; } }
}
