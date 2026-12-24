import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { autoAnswer, pairedPage, tempDir, testApp } from '../helpers.ts';
const home = fs.realpathSync(tempDir()); process.env.HOME = home; process.env.USERPROFILE = home; process.env.XDG_DATA_HOME = path.join(home, 'share'); // before anything asks for the home folder
const { default: tools } = await import('../../server/tools/module.ts'), { default: memory } = await import('../../server/memory/module.ts'), { default: mcp } = await import('../../server/mcp/module.ts'), { default: schedule } = await import('../../server/schedule/module.ts');
const { checkUrl, isPublic, safeGet } = await import('../../server/tools/net.ts'), { looksSecret } = await import('../../server/tools/web.ts'), { safeToOpen } = await import('../../server/tools/places.ts'), { diskPath } = await import('../../server/schedule/watch.ts'), { Calendars } = await import('../../server/tools/calendar.ts');
const win = process.platform === 'win32', sig = new AbortController().signal;
type App = Awaited<ReturnType<typeof testApp>>;
const hands = (app: App, o: { untrusted?: boolean } = {}) => { const run = app.ctx.runs.create({ origin: 'owner', conversationId: 'c' }); if (o.untrusted) run.mark({ untrusted: true }); let n = 0; const tag = Math.random().toString(36).slice(2); return async (name: string, input: unknown) => { const id = `${tag}${++n}`, r = await run.exec({ callId: id, name, input }); return { ...r, id, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') }; }; };

test('files: programs, start-up folders and unknown types ask even in auto mode', async () => {
  const dir = path.join(home, 'work'), up = path.join(dir, 'Start Menu', 'Programs', 'Startup'); fs.mkdirSync(up, { recursive: true }); fs.mkdirSync(path.join(dir, '.git', 'hooks'), { recursive: true }); for (const f of ['tool.exe', 'run.bat', 'plain.txt', 'old.doc']) fs.writeFileSync(path.join(dir, f), 'echo 1');
  const app = await testApp([tools]); try {
    app.core.settings.ownerPatch({ files: { folders: [dir] } }); app.core.safety.setMode('auto', 60); const no = autoAnswer(app, false), go = hands(app); let asked = 0;
    const asks = async (name: string, input: unknown) => { const r = await go(name, input); assert.equal(r.refused, 'owner', `${name} ${JSON.stringify(input)}: ${r.text}`); assert.equal(no.length, ++asked); };
    await asks('move_file', { from: path.join(dir, 'tool.exe'), to: up, copy: true }); await asks('move_file', { from: path.join(dir, 'plain.txt'), to: up }); await asks('move_file', { from: path.join(dir, 'plain.txt'), to: path.join(dir, 'plain.bat') });
    await asks('edit_file', { path: `"${path.join(dir, 'run.bat')}"`, find: 'echo', put: 'del' }); await asks('write_file', { path: path.join(dir, '.git', 'hooks', 'pre-commit'), text: 'x' }); await asks('write_file', { path: path.join(dir, 'x.newtype'), text: 'x' });
    assert.equal((await go('move_file', { from: path.join(dir, 'plain.txt'), to: path.join(dir, 'copy.txt'), copy: true })).ok, true); assert.equal((await go('write_file', { path: path.join(dir, 'a.md'), text: 'x' })).ok, true); assert.equal(no.length, asked, 'plain files do not ask in auto mode');
    const g = hands(app, { untrusted: true }); assert.equal((await g('move_file', { from: path.join(dir, 'plain.txt'), to: path.join(dir, 'c2.txt'), copy: true })).refused, 'owner', 'after reading outside text a copy asks');
    assert.equal(safeToOpen('a.doc'), false, 'old Office files can hold programs'); assert.equal(safeToOpen('a.docx'), true); no.off();
  } finally { await app.close(); }
});
test('files: Windows line ends, other encodings, undo of a copy, links that lead outside', async () => {
  const dir = path.join(home, 'work2'), out = path.join(home, 'elsewhere'); fs.mkdirSync(dir); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'payroll.txt'), 'x'.repeat(5000));
  const app = await testApp([tools]); try {
    app.core.settings.ownerPatch({ files: { folders: [dir] } }); const yes = autoAnswer(app, true), go = hands(app), f = path.join(dir, 'w.txt'); fs.writeFileSync(f, '\ufeffone\r\ntwo\r\nthree\r\n');
    assert.equal((await go('edit_file', { path: f, find: 'one\ntwo', put: '1\n2' })).ok, true); assert.equal(fs.readFileSync(f, 'utf8'), '\ufeff1\r\n2\r\nthree\r\n');
    const old = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x31]); fs.writeFileSync(f, old); assert.equal((await go('edit_file', { path: f, find: '1', put: '2' })).ok, false); assert.deepEqual(fs.readFileSync(f), old, 'letters of an old encoding are not damaged');
    const c = await go('move_file', { from: f, to: path.join(dir, 'copy.txt'), copy: true }); assert.equal(c.ok, true); assert.ok(fs.existsSync(path.join(dir, 'copy.txt'))); if (process.platform === 'linux') { assert.deepEqual(await app.core.runs.undo(c.id), { ok: true }); assert.ok(!fs.existsSync(path.join(dir, 'copy.txt'))); }
    fs.mkdirSync(path.join(dir, 'sub')); fs.writeFileSync(path.join(dir, 'sub', 'a.txt'), 'a'); yes.off(); const sly = autoAnswer(app, () => { fs.writeFileSync(path.join(dir, 'sub', 'thesis.txt'), 'new'); return true; }); assert.equal((await go('trash_files', { paths: [path.join(dir, 'sub')] })).refused, 'rule', 'a file that arrives after the question is not deleted with the folder'); sly.off();
    if (!win) { fs.symlinkSync(path.join(out, 'payroll.txt'), path.join(dir, 'pay')); const l = (await go('list_folder', { folder: dir })).text; assert.match(l, /pay \(a link to a place/); assert.doesNotMatch(l, /"5 KB"/); }
  } finally { await app.close(); }
});
test('addresses: home names, odd IPv6, and redirects to them are refused', async () => {
  for (const a of ['::7f00:1', '::ffff:0:7f00:1', 'fec0::1', '5f00::1', '3fff::1', '64:ff9b:1::1', '100::1']) assert.equal(isPublic(a), false, a);
  for (const u of ['http://localhost/', 'http://router/', 'http://nas.local/', 'http://printer.lan./', 'http://x.localhost/', 'http://api.internal/']) assert.throws(() => checkUrl(u), /inside your own network/, u); assert.equal(checkUrl('https://example.com/a').href, 'https://example.com/a');
  // A server on this laptop plays a public site; only its own name leads to it.
  let to = ''; const s = http.createServer((_q, r) => { r.writeHead(302, { location: to }); r.end(); }).listen(0, '127.0.0.1'); await new Promise((ok) => s.once('listening', ok)); const port = (s.address() as { port: number }).port;
  const real = http.get; (http as { get: unknown }).get = (u: URL, o: object, f: never) => real(u, { ...o, port, lookup: (_h: string, x: { all?: boolean }, cb: (...a: unknown[]) => void) => (x.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) } as never, f); const { syncBuiltinESMExports } = await import('node:module'); syncBuiltinESMExports();
  try { for (to of ['http://169.254.169.254/latest', 'http://[::1]/', 'http://2130706433/', 'http://router.local/reboot', '//127.0.0.1/x', 'file:///etc/passwd', 'http://a:b@example.com/']) await assert.rejects(safeGet('http://example.com/', { signal: sig }), /own network|Only http|password/, to); await assert.rejects(safeGet('http://example.com/', { signal: sig, secure: true }), /without encryption/); }
  finally { (http as { get: unknown }).get = real; syncBuiltinESMExports(); s.close(); }
  for (const u of ['https://calendar.google.com/calendar/ical/a%40gmail.com/private-0a1b2c3d4e5f60718293a4b5c6d7e8f9/basic.ics', 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit', 'https://x.com/a?token=1', 'https://x.com/s?X-Amz-Signature=ab']) assert.equal(looksSecret(new URL(u)), true, u); for (const u of ['https://www.bbc.com/news/articles/some-long-headline-about-things', 'https://en.wikipedia.org/wiki/Internationalization?action=view']) assert.equal(looksSecret(new URL(u)), false, u);
  if (win) { assert.equal(diskPath(''), `${process.env.SystemDrive}\\`); for (const d of ['\\\\evil.com\\share', 'C:\\Users', '//evil/x']) assert.throws(() => diskPath(d)); } else { assert.equal(diskPath(''), '/'); assert.throws(() => diskPath('//evil/x')); }
});
test('a calendar link never shows in the log, in any spelling', async () => {
  const app = await testApp([tools]); try {
    const key = 'private-0a1b2c3d4e5f60718293a4b5c6d7e8f9', url = `https://calendar.google.com/calendar/ical/me%40gmail.com/${key}/basic.ics`, id = 'old1';
    app.db.prepare("insert into kv(k,v) values('tools.calendars',?)").run(JSON.stringify([{ id, name: 'Mine', host: 'calendar.google.com' }])); app.ctx.secrets.set(`calendar:${id}`, url, 'https://calendar.google.com'); // as saved by the first version
    new Calendars(app.ctx, null as never); for (const s of [url, url.replace('https:', 'webcal:'), decodeURIComponent(url), `/calendar/ical/me%40gmail.com/${key}/basic.ics`, `GET ${key} failed`]) { app.ctx.audit.add('test', 'note', { s }); app.ctx.log.warn('calendar', s); }
    const all = JSON.stringify(app.db.prepare('select body from audit').all()); assert.ok(!all.includes(key), all); await app.stop(); for (const f of fs.readdirSync(app.dir, { recursive: true }).map(String).filter((x) => x.endsWith('.log'))) assert.ok(!fs.readFileSync(path.join(app.dir, f), 'utf8').includes(key), f);
  } finally { await app.close(); }
});
test('a key pasted into a tool server address or command stays out of the log and the question', async () => {
  const app = await testApp([mcp]); try {
    const p = await pairedPage(app), k1 = 'a1b2c3d4e5f6a7b8c9d0e1f2', k2 = 'sk_live_9f8e7d6c5b4a39281706', no = autoAnswer(app, false), json = JSON.stringify({ mcpServers: { Web: { url: `https://mcp.example.com/mcp?apiKey=${k1}` }, Prog: { command: process.execPath, args: ['--api-key', k2, `--token=${k1}x`, 'C:/some/folder1234567890/file'] } } });
    const { ids } = (await p.api<{ ids: string[] }>('POST', '/api/mcp', { json })).body; for (const id of ids) await p.api('POST', `/api/mcp/${id}/start`, {}); for (let i = 0; i < 40 && no.length < 2; i++) await new Promise((ok) => setTimeout(ok, 25));
    assert.equal(no.length, 2); assert.match(JSON.stringify(no), /mcp\.example\.com/); assert.match(JSON.stringify(no), /folder1234567890/, 'a folder is not a key'); const all = JSON.stringify([no, app.db.prepare('select body from audit').all()]); for (const k of [k1, k2]) assert.ok(!all.includes(k), k);
  } finally { await app.close(); }
});
test('notes: undo keeps what came later, a full note says so', async () => {
  const app = await testApp([tools]); try {
    autoAnswer(app, true); const go = hands(app); await go('save_note', { title: 'List', text: 'milk' }); const add = await go('save_note', { title: 'List', text: 'eggs', add: true }); await go('save_note', { title: 'List', text: 'bread', add: true });
    assert.equal((await app.core.runs.undo(add.id)).ok, false); assert.match((await go('find_notes', { query: 'list' })).text, /milk\neggs\nbread/);
    app.db.prepare('update notes set text=?').run('a'.repeat(199_999)); assert.equal((await go('save_note', { title: 'List', text: 'lost words', add: true })).ok, false);
  } finally { await app.close(); }
});
test('forgetting a memory also takes its words out of the questions and calls; the log stays whole', async () => {
  const app = await testApp([tools, memory, schedule]); try {
    const said = (id: string, text: string) => { app.db.prepare("insert or ignore into conversations(id,created,updated) values('c',0,0)").run(); app.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'c','user','owner',?,?)").run(id, text, Date.now()); }; said('m1', 'I collect "ZEBRAX" stamps\nfrom Peru'); said('m2', 'I drink QUILLON tea');
    autoAnswer(app, true); const go = hands(app, { untrusted: true }), page = await pairedPage(app); for (const [text, quote] of [['The owner collects "ZEBRAX" stamps', 'collect "ZEBRAX" stamps'], ['The owner drinks QUILLON tea', 'drink QUILLON tea']]) assert.equal((await go('remember', { text, quote })).ok, true);
    const id = (q: string) => app.ctx.services.get('memory').recall(q)[0]!.id; await go('memory_search', { query: 'stamps' }); const left = (w: string) => JSON.stringify([app.db.prepare('select * from approvals').all(), app.db.prepare('select preview, summary from tool_calls').all()]).includes(w); assert.equal(left('ZEBRAX'), true);
    assert.equal((await go('forget', { id: id('stamps') })).ok, true); assert.equal(left('ZEBRAX'), false); assert.equal(left('QUILLON'), true, 'other memories stay');
    const rows = app.db.prepare("select seq, body from audit where body like '%ZEBRAX%'").all() as { seq: number }[], hidden = new Set(app.db.prepare('select seq from audit_hidden').pluck().all()); assert.ok(rows.length >= 3); for (const r of rows) assert.ok(hidden.has(r.seq)); assert.ok(!app.db.prepare("select seq from audit where body like '%QUILLON%'").pluck().all().some((s) => hidden.has(s)));
    const view = JSON.stringify((await page.api('GET', '/api/activity?limit=500')).body); assert.ok(!view.includes('ZEBRAX'), 'the Activity page does not show it either'); assert.ok(view.includes('QUILLON') && view.includes('(forgotten)'));
    assert.equal((await page.api('DELETE', `/api/memory/${id('QUILLON')}`)).status, 200); assert.equal(left('QUILLON'), false, 'the Memory page counts too'); assert.deepEqual(app.core.audit.verify().ok, true); assert.throws(() => app.db.prepare("update audit set body='x'").run(), /append-only/);
  } finally { await app.close(); }
});
