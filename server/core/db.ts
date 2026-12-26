import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { coreMigrations, type Migration } from './schema.ts';

export type Db = Database.Database;

export function openDb(file: string): Db {
  const db = new Database(file);
  try {
    db.pragma('journal_mode = WAL'); db.pragma('synchronous = NORMAL'); db.pragma('busy_timeout = 5000');
    db.pragma('foreign_keys = ON'); db.pragma('secure_delete = ON');
    migrate(db, coreMigrations); return db;
  } catch (e) { db.close(); throw e; }
}

const BACKUP = /^jarvis-\d{4}-\d\d-\d\d\.sqlite$/, broken = (e: unknown): boolean => /^SQLITE_(CORRUPT|NOTADB)/.test((e as { code?: string } | null)?.code ?? '');
/** Is the file whole? A few thousandths of a second for a normal one. */
const whole = (db: Db): boolean => db.pragma('quick_check(1)', { simple: true }) === 'ok';
const tried = (file: string): Db | undefined => { let db: Db | undefined; try { db = openDb(file); if (whole(db)) return db; db.close(); return undefined; } catch (e) { db?.close(); if (broken(e)) return undefined; throw e; } };
/**
 * Opens the database. A damaged one (the disk failed, or another program wrote into it) is put aside, never deleted, and the newest good daily copy takes its place.
 * "Always allow" does not come back with an old copy: the owner may have taken it away since.
 */
export function openOrRestore(file: string, dataDir: string): { db: Db; /** for the owner, when something was lost */ note?: string } {
  const dir = path.join(dataDir, 'backups'), copies = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => BACKUP.test(f)).sort().reverse() : [], size = fs.statSync(file, { throwIfNoEntry: false })?.size, empty = size === 0 && copies.length > 0;
  const good = empty ? undefined : tried(file); if (good) return { db: good };
  const aside = `${file}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`; for (const x of ['', '-wal', '-shm']) if (fs.existsSync(file + x)) fs.renameSync(file + x, aside + x);
  for (const c of copies) {
    fs.copyFileSync(path.join(dir, c), file); const db = tried(file); if (db) { db.exec('delete from grants'); return { db, note: `The database was damaged. I put back the copy of ${c.slice(7, 17)}; what came after that day is missing. The damaged file is kept: ${aside}` }; }
    for (const x of ['', '-wal', '-shm']) fs.rmSync(file + x, { force: true });
  }
  return { db: openDb(file), note: `The database was damaged and there was no good copy, so Jarvis starts empty. The damaged file is kept: ${aside}` };
}

export class AlreadyRunning extends Error { constructor() { super('Jarvis is already running with this data folder.'); this.name = 'AlreadyRunning'; } }
/** One Jarvis per data folder: two would close each other's questions and break the activity log. The system lets go of the lock when the program ends, also after a crash. */
export function lockFolder(dir: string): () => void {
  // Two that ask at the same instant can both be told "busy", and then nobody would start. So ask a few times, at uneven moments; a Jarvis that really runs never lets go.
  for (let left = 8; ; left--) {
    const l = new Database(path.join(dir, 'running.lock'), { timeout: 0 });
    try { l.pragma('journal_mode = memory'); l.exec('begin exclusive'); return () => { l.close(); }; } catch (e) { l.close(); if (!/^SQLITE_(BUSY|LOCKED)/.test((e as { code?: string }).code ?? '')) throw e; if (!left) throw new AlreadyRunning(); }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 + Math.random() * 45);
  }
}

const begun = new WeakSet<Db>(), copied = new WeakSet<Db>();
/** A new version is about to change the owner's database. The daily copy comes a minute after the start, so this one is made first: the newest 3 stay. */
function beforeUpdate(db: Db): void {
  if (copied.has(db) || db.memory) return; copied.add(db); const dir = path.join(path.dirname(db.name), 'backups'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `before-update-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`), part = `${file}.part`; db.prepare('vacuum into ?').run(part); fs.renameSync(part, file);
  for (const f of fs.readdirSync(dir).filter((f) => /^before-update-.*\.sqlite$/.test(f)).sort().slice(0, -3)) fs.rmSync(path.join(dir, f), { force: true });
}
/** Each migration runs once, whole or not at all. */
export function migrate(db: Db, list: Migration[]): string[] {
  db.exec('create table if not exists migrations(id text primary key, at int not null) without rowid');
  const done = new Set(db.prepare('select id from migrations').pluck().all() as string[]);
  const ran: string[] = []; if (!done.size) begun.add(db); // a new database: there is nothing to keep
  if (!begun.has(db) && list.some((m) => !done.has(m.id))) beforeUpdate(db);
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
  // Under another name until it is complete and checked: a crash half-way must not leave something that looks like a good copy, and a damaged one must not push out the good ones.
  const part = `${file}.part`; fs.rmSync(part, { force: true }); await db.backup(part);
  const c = new Database(part); let ok = false; try { c.pragma('journal_mode = delete'); ok = whole(c); } finally { c.close(); } if (!ok) { fs.rmSync(part, { force: true }); throw new Error('The daily copy of the database is damaged, so I did not keep it.'); } fs.renameSync(part, file);
  for (const f of fs.readdirSync(dir).filter((f) => BACKUP.test(f)).sort().slice(0, -7)) fs.rmSync(path.join(dir, f), { force: true });
  return file;
}
