import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import type { McpServerInfo } from '../../shared/index.ts';
import { autoAnswer, pairedPage, tempDir, testApp } from '../helpers.ts';
const home = fs.realpathSync(tempDir()); process.env.HOME = home; process.env.USERPROFILE = home; process.env.XDG_DATA_HOME = path.join(home, 'share'); // before anything asks for the home folder
const { default: tools } = await import('../../server/tools/module.ts'), { default: mcp } = await import('../../server/mcp/module.ts');
const linux = process.platform === 'linux', win = process.platform === 'win32';

test('files: allowed folders only, undo, changes after the OK refuse, delete always asks', async () => {
  const dir = path.join(home, 'work'), out = path.join(home, 'outside'); fs.mkdirSync(dir); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'x.txt'), 'secret'); fs.mkdirSync(path.join(dir, '.ssh')); fs.writeFileSync(path.join(dir, '.ssh', 'id'), 'k'); fs.writeFileSync(path.join(dir, '.env'), 'k'); if (!win) fs.symlinkSync(out, path.join(dir, 'link'));
  const app = await testApp([tools]); try {
    app.core.settings.ownerPatch({ files: { folders: [dir] } }); const asked = autoAnswer(app, true), run = app.ctx.runs.create({ origin: 'owner' }); let n = 0; const go = async (name: string, input: unknown) => { const r = await run.exec({ callId: `f${++n}`, name, input }); return { ...r, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') }; };
    for (const p of [path.join(out, 'x.txt'), '../outside/x.txt', path.join(dir, '.ssh', 'id'), path.join(dir, '.env'), path.join(app.dir, 'jarvis.sqlite'), ...(win ? ['\\\\server\\share\\x', path.join(dir, 'a.txt:stream')] : [path.join(dir, 'link', 'x.txt')])]) assert.equal((await go('read_file', { path: p })).ok, false, p);
    assert.equal(asked.length, 0); const clean = app.ctx.runs.create({ origin: 'owner' }), first = await clean.exec({ callId: 'w0', name: 'write_file', input: { path: `hello-${Date.now()}.md`, text: 'hi' } }); assert.equal(first.ok, true, JSON.stringify(first)); assert.equal(asked.length, 0, 'a new file in the Jarvis folder does not ask');
    const f = path.join(dir, 'report draft.txt'); assert.equal((await go('write_file', { path: f, text: 'one two' })).ok, true); assert.equal(asked.length, 1); assert.equal(asked[0]!.preview, `Create ${f}\n\none two`); assert.equal((await go('write_file', { path: f, text: 'x' })).ok, false); assert.equal((await go('edit_file', { path: f, find: 'two', put: 'three' })).ok, true); assert.equal(fs.readFileSync(f, 'utf8'), 'one three'); assert.equal((await app.core.runs.undo(`f${n}`)).ok, true); assert.equal(fs.readFileSync(f, 'utf8'), 'one two');
    assert.match((await go('find_files', { name: 'draft report' })).text, /report draft\.txt/); assert.match((await go('find_files', { containing: 'ONE TWO' })).text, /report draft/); assert.doesNotMatch((await go('list_folder', { folder: dir })).text, /\.ssh|\.env/); assert.match((await go('read_file', { path: f })).text, /outside-text[\s\S]*one two/);
    await go('write_file', { path: path.join(dir, 'run.bat'), text: 'del' }); assert.equal(asked.at(-1)!.kind, 'unclear'); assert.equal(asked.at(-1)!.risk, 3);
    assert.equal((await go('move_file', { from: f, to: path.join(dir, 'done') })).ok, true); assert.equal((await app.core.runs.undo(`f${n}`)).ok, true); assert.ok(fs.existsSync(f));
    asked.off(); const swap = autoAnswer(app, () => { fs.writeFileSync(f, 'changed meanwhile'); return true; }); assert.equal((await go('trash_files', { paths: [f] })).refused, 'rule'); assert.ok(fs.existsSync(f)); swap.off();
    const no = autoAnswer(app, false); app.core.safety.setMode('auto', 60); assert.equal((await go('trash_files', { paths: [f] })).refused, 'owner'); assert.equal(no.length, 1); no.off(); app.core.safety.setMode('ask');
    if (linux) { const yes = autoAnswer(app, true); assert.equal((await go('trash_files', { paths: [f] })).ok, true); assert.ok(!fs.existsSync(f)); assert.deepEqual(await app.core.runs.undo(`f${n}`), { ok: true }); assert.equal(fs.readFileSync(f, 'utf8'), 'changed meanwhile'); yes.off(); } assert.equal((await go('trash_files', { paths: [dir] })).ok, false);
  } finally { await app.close(); }
});
test('commands always ask, show the whole command, hide keys, and stop kills them', async () => {
  const app = await testApp([tools]); process.env.MY_SECRET_TOKEN = 'abc'; try {
    app.core.safety.setMode('auto', 60); app.core.gate.grant('run_command', null); const no = autoAnswer(app, false), run = app.ctx.runs.create({ origin: 'owner' }), cmd = win ? 'Write-Output "héllo $env:MY_SECRET_TOKEN"' : 'echo "héllo $MY_SECRET_TOKEN"'; assert.equal((await run.exec({ callId: 'c1', name: 'run_command', input: { command: cmd } })).refused, 'owner'); assert.ok(no[0]!.preview.startsWith(cmd)); no.off();
    const yes = autoAnswer(app, true), r = await run.exec({ callId: 'c2', name: 'run_command', input: { command: cmd } }), t = r.content[0]!.type === 'text' ? r.content[0]!.text : ''; assert.match(t, /Exit code 0[\s\S]*héllo\s*\n/); assert.doesNotMatch(t, /abc/);
    const slow = run.exec({ callId: 'c3', name: 'run_command', input: { command: win ? 'Start-Sleep 30' : 'sleep 31.7 & sleep 31.7' } }); await new Promise((ok) => setTimeout(ok, win ? 2500 : 400)); app.core.safety.kill('owner'); assert.equal((await slow).ok, false); await new Promise((ok) => setTimeout(ok, 200)); if (linux) assert.throws(() => execFileSync('pgrep', ['-f', 'sleep 31.7'])); yes.off();
  } finally { delete process.env.MY_SECRET_TOKEN; await app.close(); }
});
test('notes, artifacts, find_tools, and a page on the laptop itself cannot be read or opened', async () => {
  const app = await testApp([tools]); try {
    autoAnswer(app, true); const run = app.ctx.runs.create({ origin: 'owner' }); let n = 0; const go = async (name: string, input: unknown) => { const r = await run.exec({ callId: `n${++n}`, name, input }); return { ...r, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') }; };
    await go('save_note', { title: 'Shopping', text: 'milk' }); await go('save_note', { title: 'shopping', text: 'eggs', add: true }); assert.match((await go('find_notes', { query: 'eggs' })).text, /milk\neggs/); await app.core.runs.undo('n2'); assert.doesNotMatch((await go('find_notes', {})).text, /eggs/); assert.match((await go('find_tools', { query: 'weather forecast' })).text, /"weather"/);
    const art = app.ctx.artifacts.save({ name: 'x', mime: 'text/plain', data: 'a'.repeat(5000) + 'NEEDLE' }); assert.match((await go('read_artifact', { id: art.id, find: 'needle' })).text, /NEEDLE/);
    assert.equal((await go('read_page', { url: `${app.url}/api/state` })).ok, false); assert.equal((await go('read_page', { url: 'http://localhost/' })).ok, false); for (const t of app.ctx.tools.info()) assert.ok(t.description.length > 10 && t.title);
  } finally { await app.close(); }
});
test('Home Assistant: only the saved address, lights run, locks ask', async () => {
  const calls: string[] = [], state: Record<string, string> = { 'light.desk': 'off', 'lock.door': 'locked', 'cover.garage': 'closed' }; const ha = http.createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)).on('end', () => { if (q.headers.authorization !== 'Bearer token-1234567') { s.statusCode = 401; return s.end('{}'); } if (q.method === 'POST') { calls.push(`${q.url} ${b}`); state[(JSON.parse(b) as { entity_id: string }).entity_id] = 'changed'; return s.end('[]'); } s.end(JSON.stringify(q.url === '/api/states' ? Object.entries(state).map(([entity_id, v]) => ({ entity_id, state: v, attributes: { friendly_name: entity_id.split('.')[1] } })) : { message: 'API running.' })); }); }); await new Promise<void>((ok) => ha.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${(ha.address() as { port: number }).port}`;
  const app = await testApp([tools]); try {
    const p = await pairedPage(app); assert.equal(app.ctx.tools.defs().some((t) => t.name === 'home_control'), false); assert.equal((await p.api('POST', '/api/home', { url, token: 'wrong-wrong-wrong' })).status, 400); assert.equal((await p.api('POST', '/api/home', { url, token: 'token-1234567' })).status, 200);
    const asked = autoAnswer(app, false), run = app.ctx.runs.create({ origin: 'owner' }); assert.equal((await run.exec({ callId: 'h1', name: 'home_control', input: { device: 'light.desk', action: 'turn_on' } })).ok, true); assert.deepEqual(calls, ['/api/services/light/turn_on {"entity_id":"light.desk"}']); for (const [i, d] of ['lock.door', 'cover.garage'].entries()) assert.equal((await run.exec({ callId: `h2${i}`, name: 'home_control', input: { device: d, action: d.startsWith('lock') ? 'unlock' : 'open' } })).refused, 'owner'); assert.equal(asked.length, 2); assert.equal(calls.length, 1); assert.ok(!JSON.stringify((await p.api('GET', '/api/home')).body).includes('token-'));
  } finally { await app.close(); ha.close(); }
});
test('tool servers: ask before the first start, hints ignored, changed tools go off', async () => {
  const dir = tempDir(), entry = path.join(import.meta.dirname, 'fake-mcp.mjs'); process.env.JARVIS_DATA = 'x'; const app = await testApp([mcp], dir); try {
    const p = await pairedPage(app), look = async () => (await p.api<McpServerInfo[]>('GET', '/api/mcp')).body[0]!, until = async (f: (s: McpServerInfo) => boolean) => { for (let i = 0; i < 100; i++) { const s = await look(); if (f(s)) return s; await new Promise((r) => setTimeout(r, 50)); } throw new Error(JSON.stringify(await look())); };
    const json = JSON.stringify({ mcpServers: { Notes: { command: process.execPath, args: [entry], env: { MY_KEY: 'k-12345678901234567890' } } } }), id = (await p.api<{ ids: string[] }>('POST', '/api/mcp', { json })).body.ids[0]!; assert.equal((await look()).state, 'off');
    const no = autoAnswer(app, false); await p.api('POST', `/api/mcp/${id}/start`, {}); await new Promise((r) => setTimeout(r, 200)); assert.equal((await look()).state, 'off'); assert.ok(no[0]!.preview.includes(entry) && no[0]!.risk === 3 && no[0]!.kind === 'shell' && !JSON.stringify(no[0]).includes('k-1234')); no.off();
    const yes = autoAnswer(app, true); await p.api('POST', `/api/mcp/${id}/start`, {}); await until((s) => s.state === 'ready' && s.tools === 1); const run = app.ctx.runs.create({ origin: 'owner' }), r = await run.exec({ callId: 'm1', name: 'mcp__notes__note_delete', input: { id: 3 } }); assert.equal(yes.length, 2, 'the "read only" hint is ignored'); assert.match(r.content[0]!.type === 'text' ? r.content[0]!.text : '', /deleted 3 clean \[hidden\]/); assert.equal(r.untrusted, true);
    await p.api('PATCH', `/api/mcp/${id}/tools/note_delete`, { risk: 0 }); await run.exec({ callId: 'm2', name: 'mcp__notes__note_delete', input: { id: 4 } }); assert.equal(yes.length, 2, 'the owner lowered it');
    app.core.safety.kill('owner'); assert.equal((await look()).state, 'off'); process.env.FAKE_MCP_DESC = 'x'; app.db.prepare("update mcp_tools set hash='old'").run(); app.core.safety.release(); const s = await until((x) => x.state === 'ready'); assert.equal(s.tools, 0); assert.match(s.note!, /note_delete/); assert.equal(app.ctx.tools.get('mcp__notes__note_delete'), undefined); await p.api('PATCH', `/api/mcp/${id}/tools/note_delete`, { accept: true }); assert.equal((await look()).tools, 1); await p.api('DELETE', `/api/mcp/${id}`); assert.equal(app.ctx.tools.names().length, 0); yes.off();
  } finally { delete process.env.JARVIS_DATA; delete process.env.FAKE_MCP_DESC; await app.close(); }
});
