import { DatabaseSync } from 'node:sqlite';
export function openDb(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
  CREATE TABLE IF NOT EXISTS mission(id TEXT PRIMARY KEY, goal TEXT, state TEXT, budget TEXT, spent TEXT, created INT, deadline INT);
  CREATE TABLE IF NOT EXISTS agent(id TEXT PRIMARY KEY, mission TEXT, parent TEXT, name TEXT, task TEXT, state TEXT, taint INT DEFAULT 0, priv INT DEFAULT 0, tokens INT DEFAULT 0, result TEXT);
  CREATE TABLE IF NOT EXISTS step(id TEXT PRIMARY KEY, mission TEXT, agent TEXT, key TEXT, effect TEXT, state TEXT, out TEXT, UNIQUE(mission, key));
  CREATE TABLE IF NOT EXISTS approval(id TEXT PRIMARY KEY, mission TEXT, agent TEXT, tool TEXT, args TEXT, hash TEXT, reason TEXT, state TEXT, created INT, expires INT, decided INT);
  CREATE TABLE IF NOT EXISTS skill(name TEXT, version INT, state TEXT, sha TEXT, manifest TEXT, approved_at INT, PRIMARY KEY(name, version));
  CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY, ts INT, actor TEXT, kind TEXT, body TEXT, prev TEXT, mac TEXT);
  CREATE TRIGGER IF NOT EXISTS audit_noupd BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'audit is append-only'); END;
  CREATE TRIGGER IF NOT EXISTS audit_nodel BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'audit is append-only'); END;`);
  return db;
}
export type Db = ReturnType<typeof openDb>;
