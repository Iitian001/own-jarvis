import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { coreMigrations, type Migration } from './schema.ts';

export type Db = Database.Database;

export function openDb(file: string): Db {
  const db = new Database(file);
  db.pragma('journal_mode = WAL'); db.pragma('synchronous = NORMAL'); db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON'); db.pragma('secure_delete = ON');
  migrate(db, coreMigrations);
  return db;
}

export class AlreadyRunning extends Error { constructor() { super('Jarvis is already running with this data folder.'); this.name = 'AlreadyRunning'; } }
/** One Jarvis per data folder: two would close each other's questions and break the activity log. The system lets go of the lock when the program ends, also after a crash. */
export function lockFolder(dir: string): () => void {
  const l = new Database(path.join(dir, 'running.lock'), { timeout: 0 });
  try { l.pragma('journal_mode = memory'); l.exec('begin exclusive'); } catch (e) { l.close(); if (/^SQLITE_(BUSY|LOCKED)/.test((e as { code?: string }).code ?? '')) throw new AlreadyRunning(); throw e; }
  return () => { l.close(); };
}

/** Each migration runs once, whole or not at all. */
export function migrate(db: Db, list: Migration[]): string[] {
  db.exec('create table if not exists migrations(id text primary key, at int not null) without rowid');
  const done = new Set(db.prepare('select id from migrations').pluck().all() as string[]);
  const ran: string[] = [];
  for (const m of list) {
    if (done.has(m.id)) continue;
    db.transaction(() => { db.exec(m.sql); db.prepare('insert into migrations values(?,?)').run(m.id, Date.now()); }).immediate();
    ran.push(m.id);
  }
  return ran;
}

export const kv = {
  get: (db: Db, k: string): string | undefined => db.prepare('select v from kv where k=?').pluck().get(k) as string | undefined,
  set: (db: Db, k: string, v: string): void => { db.prepare('insert into kv values(?,?) on conflict(k) do update set v=excluded.v').run(k, v); },
};

/** One backup a day, last 7 kept. */
export async function backupDaily(db: Db, dataDir: string): Promise<string | null> {
  const dir = path.join(dataDir, 'backups'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `jarvis-${new Date().toISOString().slice(0, 10)}.sqlite`);
  if (fs.existsSync(file)) return null;
  await db.backup(file);
  for (const f of fs.readdirSync(dir).filter((f) => /^jarvis-\d{4}-\d\d-\d\d\.sqlite$/.test(f)).sort().slice(0, -7)) fs.rmSync(path.join(dir, f), { force: true });
  return file;
}
