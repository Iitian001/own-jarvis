/** The database after a crash, a full disk or another program that wrote into it. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { backupDaily } from '../../server/core/db.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';

const say = (app: Awaited<ReturnType<typeof testApp>>, id: string) => app.db.prepare("insert into conversations(id,title,created,updated) values(?,?,0,0)").run(id, id), chats = (app: Awaited<ReturnType<typeof testApp>>) => app.db.prepare('select id from conversations order by id').pluck().all(), storage = (app: Awaited<ReturnType<typeof testApp>>) => app.core.health.list().find((h) => h.part === 'storage')!;
const file = (dir: string) => path.join(dir, 'jarvis.sqlite'), backups = (dir: string) => fs.readdirSync(path.join(dir, 'backups'));
const spoil = (f: string) => { const b = fs.readFileSync(f); for (let at = 4096; at + 4096 <= b.length; at += 8192) b.fill(0x5a, at, at + 4096); fs.writeFileSync(f, b); };

test('killed in the middle of writing, several times: the database is whole and the activity log is intact', async () => {
  const dir = tempDir(); for (let i = 0; i < 3; i++) {
    const p = spawn(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, 'crash-child.ts'), dir], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((ok, no) => { p.stdout.once('data', ok); p.once('exit', () => no(new Error('the child ended by itself'))); }); await new Promise((r) => setTimeout(r, 60 + i * 90)); const gone = new Promise((r) => p.once('exit', r)); p.kill('SIGKILL'); await gone;
    const app = await testApp([], dir); try { assert.equal(app.db.pragma('integrity_check', { simple: true }), 'ok'); const v = app.core.audit.verify(); assert.deepEqual([v.ok, v.rows > 10], [true, true], v.why); assert.equal(storage(app).status, 'ok'); } finally { await app.stop(); }
  } fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
test('a damaged database: the newest good copy comes back, the damaged file is kept, the owner is told, and "always allow" is asked again', async () => {
  for (const how of ['pages', 'text', 'empty'] as const) {
    const dir = tempDir(); let app = await testApp([], dir); say(app, 'kept'); app.core.gate.grant('some_tool', null); await backupDaily(app.db, dir); say(app, 'later'); await app.stop();
    const good = path.join(dir, 'backups', backups(dir)[0]!); fs.copyFileSync(good, path.join(dir, 'backups', 'jarvis-2999-01-01.sqlite')); spoil(path.join(dir, 'backups', 'jarvis-2999-01-01.sqlite')); // a copy that is damaged too
    if (how === 'pages') spoil(file(dir)); else fs.writeFileSync(file(dir), how === 'text' ? 'this is not a database, somebody saved a letter here '.repeat(200) : '');
    app = await testApp([], dir); try {
      assert.deepEqual(chats(app), ['kept'], how); assert.deepEqual(app.core.gate.grants(), []); assert.equal(storage(app).status, 'broken'); assert.match(storage(app).detail ?? '', /damaged.*put back.*kept/s); assert.ok(fs.readdirSync(dir).some((f) => f.includes('.damaged-'))); assert.equal(app.core.audit.verify().ok, true); assert.equal((await (await pairedPage(app)).api('GET', '/api/state')).status, 200);
    } finally { await app.stop(); }
    app = await testApp([], dir); assert.equal(storage(app).status, 'ok', 'only told once'); assert.deepEqual(chats(app), ['kept']); await app.close();
  }
});
test('damaged and no copy at all: Jarvis still starts, and says so', async () => {
  const dir = tempDir(); let app = await testApp([], dir); say(app, 'x'); await app.stop(); fs.writeFileSync(file(dir), 'nonsense '.repeat(1000)); app = await testApp([], dir); try { assert.deepEqual(chats(app), []); assert.match(storage(app).detail ?? '', /starts empty/); } finally { await app.close(); }
});
test('a crash while the daily copy is made leaves no half copy with a good name, and a damaged database makes none', async () => {
  const app = await testApp([]); try {
    say(app, 'x'); const real = app.db.backup.bind(app.db); let half: string[] = []; app.db.backup = (async (to: string) => { fs.writeFileSync(to, 'half'); half = backups(app.dir); throw new Error('the power went out'); }) as never; await assert.rejects(backupDaily(app.db, app.dir), /power/); assert.ok(half.length); assert.deepEqual(half.filter((f) => f.endsWith('.sqlite')), []);
    app.db.backup = (async (to: string) => { await real(to); spoil(to); }) as never; await assert.rejects(backupDaily(app.db, app.dir), /damaged|malformed/); assert.deepEqual(backups(app.dir).filter((f) => f.endsWith('.sqlite')), []);
    app.db.backup = real as never; assert.ok(await backupDaily(app.db, app.dir), 'the next try works'); assert.deepEqual(backups(app.dir).length, 1);
  } finally { await app.close(); }
});
test('settings that cannot be read fall back to the safe ones instead of stopping Jarvis', async () => {
  const dir = tempDir(); let app = await testApp([], dir); app.core.settings.ownerPatch({ background: { enabled: true } as never }); app.db.prepare("update settings set value='{\"enabled\":tr' where section='background'").run(); await app.stop();
  app = await testApp([], dir); try { assert.equal(app.core.settings.get().background.enabled, false); } finally { await app.close(); }
});
