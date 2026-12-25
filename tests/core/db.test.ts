import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import Database from 'better-sqlite3';
import { backupDaily, lockFolder, migrate, openDb } from '../../server/core/db.ts';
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

test('before a new version changes the database, a whole copy of the old one is made; a new database needs none, and 3 stay', () => {
  const dir = tempDir(), file = path.join(dir, 'jarvis.sqlite'), to = path.join(dir, 'backups'), l = () => (fs.existsSync(to) ? fs.readdirSync(to).filter((f) => f.startsWith('before-update-')).sort() : []); let db = openDb(file); migrate(db, [{ id: 'part-1', sql: 'create table part(a)' }]); db.exec("insert into part values('mine')"); db.close(); assert.deepEqual(l(), []);
  db = openDb(file); migrate(db, [{ id: 'part-1', sql: '' }]); assert.deepEqual(l(), [], 'nothing changes, so no copy'); db.close();
  for (let n = 2; n < 7; n++) { db = openDb(file); migrate(db, [{ id: `part-${n}`, sql: n === 2 ? 'drop table part' : 'select 1' }, { id: `other-${n}`, sql: '' }]); db.close(); if (n === 2) { assert.equal(l().length, 1); const old = new Database(path.join(to, l()[0]!)); assert.equal(old.prepare('select a from part').pluck().get(), 'mine'); old.close(); } } assert.equal(l().length, 3); assert.ok(!fs.readdirSync(to).some((f) => f.endsWith('.part')));
});

/** Two starts at the same instant could both be told "somebody else has it", and then no Jarvis started at all. */
test('the folder lock: another start that only asked for a moment does not keep Jarvis out, one that runs does', async () => {
  const dir = tempDir(), hold = (ms: number) => new Promise<Worker>((ok) => { const w = new Worker(`const D = require('better-sqlite3'), { parentPort } = require('node:worker_threads'), l = new D(${JSON.stringify(path.join(dir, 'running.lock'))}); l.exec('begin exclusive'); parentPort.postMessage('held'); setTimeout(() => l.close(), ${ms});`, { eval: true }); w.once('message', () => ok(w)); });
  const short = await hold(40), free = lockFolder(dir); free(); await short.terminate();
  const long = await hold(5000); assert.throws(() => lockFolder(dir), /already running/); await long.terminate();
});
