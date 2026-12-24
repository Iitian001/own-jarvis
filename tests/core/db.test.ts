import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { backupDaily, migrate, openDb } from '../../server/core/db.ts';
import { coreMigrations } from '../../server/core/schema.ts';
import { tempDir } from '../helpers.ts';

test('the whole schema is made once, survives reopening, and a failed step leaves nothing behind', async () => {
  const dir = tempDir(), file = path.join(dir, 'a b ü.sqlite'); let db = openDb(file); assert.deepEqual(migrate(db, coreMigrations), []);
  const names = db.prepare("select name from sqlite_master where type='table'").pluck().all() as string[]; for (const t of ['runs', 'approvals', 'audit', 'messages', 'memories', 'jobs', 'missions', 'skills', 'providers', 'mcp_servers', 'macros']) assert.ok(names.includes(t), t);
  assert.throws(() => migrate(db, [{ id: 'x-1', sql: 'create table half(a); create table half(a);' }])); assert.equal(db.prepare("select 1 from sqlite_master where name='half'").get(), undefined); assert.deepEqual(migrate(db, [{ id: 'x-1', sql: 'create table half(a)' }]), ['x-1']); db.close();
  db = openDb(file); assert.equal(db.prepare('select count(*) from migrations').pluck().get(), coreMigrations.length + 1); assert.equal(db.pragma('journal_mode', { simple: true }), 'wal'); assert.ok(await backupDaily(db, dir)); assert.equal(await backupDaily(db, dir), null); db.close(); fs.rmSync(dir, { recursive: true });
});
test('full-text search follows inserts, edits and deletes', () => {
  const dir = tempDir(), db = openDb(path.join(dir, 'x.sqlite')); const find = (q: string) => db.prepare('select m.text from mem_fts join memories m on m.rowid=mem_fts.rowid where mem_fts match ?').pluck().all(q);
  db.prepare("insert into memories(id,area,text,quote,source_msg,valid_from,created,updated) values('a','about','Allergic to nuts','q','m',0,0,0)").run(); assert.equal(find('nut').length, 1); db.exec("update memories set text='Likes tea'"); assert.equal(find('nut').length, 0); assert.equal(find('tea').length, 1); db.exec('delete from memories'); assert.equal(find('tea').length, 0); db.close(); fs.rmSync(dir, { recursive: true });
});
