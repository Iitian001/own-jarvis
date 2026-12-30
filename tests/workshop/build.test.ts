// A whole project with a practice AI: planned, written side by side, tried, repaired, changed, undone. A program asks before its first run. A folder of the owner changes only after a yes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { ProjectDetail } from '../../shared/index.ts';
import type { Seen, Step } from '../fake-model/server.ts';
import { tempDir, autoAnswer, pairedPage, testApp } from '../helpers.ts';

const home = tempDir(); process.env.HOME = process.env.USERPROFILE = home; delete process.env.OneDrive; for (const d of ['Documents', 'Pictures']) fs.mkdirSync(path.join(home, d), { recursive: true });
if (fs.existsSync('/opt/pw-browsers/chromium')) process.env.JARVIS_CHECK_BROWSER ??= '/opt/pw-browsers/chromium';
const { FakeModel } = await import('../fake-model/server.ts'), { parts, wireBrain, until } = await import('../swarm/kit.ts'), swarm = (await import('../../server/swarm/module.ts')).default, workshop = (await import('../../server/workshop/module.ts')).default, { closeLaptop } = await import('../../server/tools/os/os.ts');

const systemOf = (r: Seen) => String((r.body as { messages: { content: unknown }[] }).messages[0]?.content), role = (r: Seen): string => { const s = systemOf(r); return s.startsWith('You plan small') ? 'plan' : s.startsWith('You plan a change to a project') ? 'replan' : s.startsWith('You write one part') ? 'write' : s.startsWith('Something in') ? 'mend' : s.startsWith('You see a picture') ? 'eyes' : s.startsWith('You explain a folder') ? 'read' : s.startsWith('You plan a change to an existing') ? 'folderplan' : s.startsWith('You change files') ? 'folderwrite' : '?'; };
const j = (x: unknown): Step => ({ chunks: [JSON.stringify(x)] }), file = (p: string, t: string) => `=== FILE: ${p} ===\n${t}\n`, END = '=== END ===', base = { cannot: null, page_checks: [], program_checks: [], drop_checks: [], open: [] as string[] };
const PAGE = { ...base, title: 'Tiny Counter', kind: 'page', summary: 'A page that counts.', entry: 'index.html', contract: '#n shows the number, #up adds one', parts: [{ name: 'Page', task: 'the page', files: ['index.html', 'style.css'] }, { name: 'Logic', task: 'the logic', files: ['app.js'] }], page_checks: [{ name: 'Counts up', steps: [{ do: 'click', where: '#up', text: '' }, { do: 'see', where: '#n', text: '1' }] }], how: 'Press the button.', open: ['The name of the shop'] };
const HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Counter</title><link rel="stylesheet" href="style.css"></head><body><h1>Counter</h1><p id="n">0</p><button id="up">Up</button><script src="app.js"></script></body></html>', GOOD = "let n = 0; document.querySelector('#up').addEventListener('click', () => { n += 1; document.querySelector('#n').textContent = String(n); });";
async function shop(answer: (r: Seen, role: string) => Step) {
  const fake = await new FakeModel().start(); fake.script((r: Seen) => answer(r, role(r))); const app = await testApp([parts({ pages: [], saved: [], slowPageMs: 0 }, () => wireBrain(() => fake.url)), swarm, workshop]), page = await pairedPage(app);
  const call = async <T>(m: 'GET' | 'POST', p: string, b?: unknown): Promise<T> => { const r = await page.api<T>(m, p, b); assert.equal(r.status, 200, `${m} ${p}: ${JSON.stringify(r.body)}`); return r.body; };
  const idle = async (id: string): Promise<ProjectDetail> => { for (const t = Date.now(); Date.now() - t < 60_000;) { const p = await call<ProjectDetail>('GET', `/api/workshop/${id}`); if (!p.busy || p.busy.state === 'needs-owner') return p; await new Promise((r) => setTimeout(r, 100)); } throw new Error('it takes too long'); };
  return { fake, app, page, call, idle, end: async () => { await app.close(); await fake.stop(); closeLaptop(); /* or the file never ends on Windows */ } };
}

test('a page is written side by side, tried in a real browser, repaired, changed and undone', async () => {
  let writing = 0, most = 0; const s = await shop((r, w) => {
    if (w === 'plan') return j(PAGE); if (w === 'eyes') return j({ ok: true, problems: [] }); if (w === 'mend') return { chunks: [`=== EDIT: app.js ===\n--- OLD ---\nn += 2\n--- NEW ---\nn += 1\n${END}`] };
    if (w === 'replan') fs.appendFileSync(path.join(home, 'Documents', 'Jarvis Projects', 'Tiny Counter', 'index.html'), '<!-- by hand -->'); // the owner, in the middle of the work
    if (w === 'replan') return j({ ...PAGE, title: 'Tiny Counter', summary: 'It is blue now.', parts: [{ name: 'Colour', task: 'make it blue', files: ['style.css'] }], page_checks: [] });
    if (/YOUR TASK \(Colour\)/.test(r.text)) return { chunks: [`=== EDIT: style.css ===\n--- OLD ---\ncolor: red\n--- NEW ---\ncolor: blue\n${END}`] };
    writing++; most = Math.max(most, writing); setTimeout(() => { writing--; }, 250); return { chunks: [...(/YOUR TASK \(Page\)/.test(r.text) ? [file('index.html', HTML), file('style.css', 'body { color: red; }')] : [file('app.js', GOOD.replace('n += 1', 'n += 2'))]), END], gapMs: 100 };
  });
  try {
    const { id } = await s.call<{ id: string }>('POST', '/api/workshop', { words: 'Build me a page that counts' }), p = await s.idle(id), r = p.rounds[0]!;
    assert.equal(r.state, 'done', JSON.stringify(r)); assert.equal(most, 2, 'at the same time'); assert.equal(p.dir, path.join(fs.realpathSync(home), 'Documents', 'Jarvis Projects', 'Tiny Counter')); assert.deepEqual(r.checks.map((c) => [c.name, c.ok]).at(-1), ['Counts up', true]); assert.ok(p.picture); assert.match(fs.readFileSync(path.join(p.dir, 'app.js'), 'utf8'), /n \+= 1/); assert.equal(s.fake.requests.filter((x) => role(x) === 'mend').length, 1);
    fs.writeFileSync(path.join(p.dir, 'note.txt'), 'mine'); // the owner's own file must survive everything
    await s.call('POST', `/api/workshop/${id}/change`, { words: 'change the colour to blue' }); const q = await s.idle(id), css = path.join(p.dir, 'style.css'); assert.equal(q.rounds[0]!.state, 'done', JSON.stringify(q.rounds[0])); assert.match(fs.readFileSync(css, 'utf8'), /blue/); assert.ok(q.rounds[1]!.own);
    const c = await s.call<{ changes: { path: string }[] }>('GET', `/api/workshop/${id}/changes/${q.version}`); assert.deepEqual(c.changes.map((x) => x.path), ['style.css']);
    await s.call('POST', `/api/workshop/${id}/back`, { version: q.rounds[0]!.from }); assert.match(fs.readFileSync(css, 'utf8'), /red/); assert.equal(fs.readFileSync(path.join(p.dir, 'note.txt'), 'utf8'), 'mine'); await s.call('POST', `/api/workshop/${id}/back`, { version: q.version }); assert.match(fs.readFileSync(css, 'utf8'), /blue/);
    const hand = q.rounds.find((x) => x.own && /index\.html yourself/.test(x.words)); assert.ok(hand, 'his own change is kept'); await s.call('POST', `/api/workshop/${id}/back`, { version: hand.version }); assert.match(fs.readFileSync(path.join(p.dir, 'index.html'), 'utf8'), /by hand/);
    s.app.core.safety.setMode('locked'); assert.equal((await s.page.api('POST', `/api/workshop/${id}/change`, { words: 'make it green' })).status, 409, 'locked means only looking'); s.app.core.safety.setMode('ask');
    assert.equal((await s.page.api('GET', `/api/workshop/${id}/file?path=${encodeURIComponent('../../../secret')}`)).status, 409);
  } finally { await s.end(); }
});
test('a program asks once before its tests, and every time before it works on real files', async () => {
  const CODE = "import fs from 'node:fs'; const go = process.argv.includes('--go'); for (const f of fs.readdirSync('.').filter((x) => x.endsWith('.jpg'))) { const to = fs.statSync(f).mtime.toISOString().slice(0, 10) + '.jpg'; console.log(f, '->', to); if (go && !fs.existsSync(to)) fs.renameSync(f, to); }", k = { files: [{ path: 'a.jpg', text: 'x', modified: '2024-05-01T10:00:00' }], exit: 0, prints: ['2024-05-01'] };
  const s = await shop((_r, w) => (w === 'plan' ? j({ ...base, title: 'Photo Names', kind: 'program', summary: 'Renames photos.', entry: 'main.mjs', contract: 'one file', parts: [{ name: 'Program', task: 'all', files: ['main.mjs'] }], program_checks: [{ ...k, name: 'Only shows', args: [], after: [{ path: 'a.jpg', has: '' }], gone: [] }, { ...k, name: 'Renames', args: ['--go'], after: [{ path: '2024-05-01.jpg', has: 'x' }], gone: ['a.jpg'] }], how: 'Use --go.' }) : { chunks: [file('main.mjs', CODE), END] }));
  try {
    const asked = autoAnswer(s.app, true), { id } = await s.call<{ id: string }>('POST', '/api/workshop', { words: 'write a program that renames my photos by date' }), p = await s.idle(id); assert.equal(p.rounds[0]!.state, 'done', JSON.stringify(p.rounds[0])); assert.equal(asked.length, 1); assert.equal(asked[0]!.kind, 'shell'); assert.match(asked[0]!.preview, /made-up files[\s\S]*could do on this computer/); assert.equal(p.rounds[0]!.checks.length, 3);
    const pics = path.join(home, 'Pictures', 'Trip'); fs.mkdirSync(pics); fs.writeFileSync(path.join(pics, 'b.jpg'), 'y'); await s.call('POST', `/api/workshop/${id}/start`, { args: '--go', folder: pics }); await until(() => !fs.existsSync(path.join(pics, 'b.jpg')), 15_000); assert.equal(asked.length, 2); assert.ok(asked[1]!.preview.includes(fs.realpathSync(pics)) && /--go/.test(asked[1]!.preview)); assert.match(asked[1]!.preview, /closed Windows box|rule of Node/); let d = await s.idle(id); for (let i = 0; !d.last && i < 50; i++) { await new Promise((r) => setTimeout(r, 100)); d = await s.idle(id); } assert.ok(d.last?.ok, JSON.stringify(d.last));
    asked.off(); const no = autoAnswer(s.app, false); fs.writeFileSync(path.join(pics, 'c.jpg'), 'z'); await s.call('POST', `/api/workshop/${id}/start`, { args: '--go', folder: pics }); await until(() => no.length === 1); await new Promise((r) => setTimeout(r, 500)); assert.ok(fs.existsSync(path.join(pics, 'c.jpg')), 'no means no');
  } finally { await s.end(); }
});
test('a folder of the owner: read, explained, changed only after a yes to every line, and undone', async () => {
  const dir = path.join(home, 'Documents', 'old-tool'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'tool.py'), 'print("hello")\r\nprint("bye")\r\n'); fs.writeFileSync(path.join(dir, '.env'), 'KEY=SECRET-9');
  const s = await shop((_r, w) => (w === 'read' ? j({ name: 'Old tool', what: 'It greets.', parts: [{ path: 'tool.py', what: 'All of it.' }], start: 'python tool.py', watch_out: [], ideas: [] }) : w === 'folderplan' ? j({ title: 'Greeting', cannot: null, summary: 'A friendlier greeting.', contract: '', parts: [{ name: 'Edit', task: 'change the greeting', files: ['tool.py'] }], open: [] }) : { chunks: [`=== EDIT: tool.py ===\n--- OLD ---\nprint("hello")\n--- NEW ---\nprint("good day")\n${END}`] }));
  try {
    const { id } = await s.call<{ id: string }>('POST', '/api/workshop', { folder: 'Documents/old-tool' }), p = await s.idle(id); assert.equal(p.kind, 'folder'); assert.equal(p.rounds[0]!.state, 'done', JSON.stringify(p.rounds[0])); assert.ok(!s.fake.requests.some((r) => r.text.includes('SECRET-9')));
    const no = autoAnswer(s.app, false); await s.call('POST', `/api/workshop/${id}/change`, { words: 'greet more politely' }); assert.equal((await s.idle(id)).rounds[0]!.state, 'refused'); assert.match(fs.readFileSync(path.join(dir, 'tool.py'), 'utf8'), /hello/); assert.match(no[0]!.preview, /- print\("hello"\)[\s\S]*\+ print\("good day"\)/); no.off();
    const yes = autoAnswer(s.app, true); await s.call('POST', `/api/workshop/${id}/change`, { words: 'greet more politely' }); const q = await s.idle(id); assert.equal(q.rounds[0]!.state, 'done', JSON.stringify(q.rounds[0])); assert.equal(fs.readFileSync(path.join(dir, 'tool.py'), 'utf8'), 'print("good day")\r\nprint("bye")\r\n'); yes.off();
    const noUndo = autoAnswer(s.app, false); await s.call('POST', `/api/workshop/${id}/back`, { version: 0 }); assert.equal(fs.readFileSync(path.join(dir, 'tool.py'), 'utf8'), 'print("good day")\r\nprint("bye")\r\n', 'undo of his folder waits for a yes'); noUndo.off();
    autoAnswer(s.app, true); await s.call('POST', `/api/workshop/${id}/back`, { version: 0 }); assert.equal(fs.readFileSync(path.join(dir, 'tool.py'), 'utf8'), 'print("hello")\r\nprint("bye")\r\n'); assert.equal((await s.page.api('POST', '/api/workshop', { folder: 'Documents' })).status, 409, 'not everything at once');
  } finally { await s.end(); }
});
test('a reached limit keeps what is there and goes on; Stop keeps it too', async () => {
  let full = true; const s = await shop((r, w) => (w === 'plan' ? j(PAGE) : w === 'eyes' ? j({ ok: true, problems: [] }) : /YOUR TASK \(Page\)/.test(r.text) ? { chunks: [file('index.html', HTML), file('style.css', 'body { color: red; }'), END] } : full ? { error: { status: 429, message: 'usage limit reached' } } as Step : { chunks: [file('app.js', GOOD), END], gapMs: 1 }));
  try {
    const { id } = await s.call<{ id: string }>('POST', '/api/workshop', { words: 'Build me a page that counts' }), p = await s.idle(id); assert.equal(p.busy?.state, 'needs-owner'); assert.ok(p.files.some((f) => f.path === 'index.html')); full = false; const n = s.fake.requests.filter((r) => role(r) === 'plan').length;
    await s.call('POST', `/api/workshop/${id}`, { do: 'go' }); await until(() => s.fake.requests.some((r) => role(r) === 'eyes'), 30_000); const q = await s.idle(id); assert.equal(q.rounds[0]!.state, 'done', JSON.stringify(q.rounds[0])); assert.equal(s.fake.requests.filter((r) => role(r) === 'plan').length, n, 'planned once'); assert.equal(q.rounds.length, 1);
    s.fake.script((r: Seen) => (role(r) === 'replan' ? j({ ...PAGE, page_checks: [] }) : { chunks: Array.from({ length: 300 }, () => 'x '), gapMs: 50 })); await s.call('POST', `/api/workshop/${id}/change`, { words: 'make it bigger' }); await until(() => s.fake.requests.filter((r) => role(r) === 'write').length > 4); await s.call('POST', `/api/workshop/${id}`, { do: 'stop' }); await new Promise((r) => setTimeout(r, 400)); const e = await s.idle(id); assert.equal(e.rounds[0]!.state, 'stopped', JSON.stringify(e.rounds[0])); assert.match(fs.readFileSync(path.join(q.dir, 'app.js'), 'utf8'), /n \+= 1/);
  } finally { await s.end(); }
});
test('a page that loads lib/three.js gets it, and the agents never see its text', async (t) => {
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Room</title></head><body><canvas id="c" style="width:300px;height:200px"></canvas><p id="n">wait</p><script src="lib/three.js"></script><script src="app.js"></script></body></html>';
  const app = "const s = THREE.stage(document.querySelector('#c')); if (s) { s.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1), THREE.surface('wood', '#8a5a34'))); s.redraw(); } THREE.scrolled(document.body, () => {}); document.querySelector('#n').textContent = Object.keys(THREE.textures('stone', '#888888')).join(' ');";
  const s = await shop((r, w) => (w === 'plan' ? j({ ...PAGE, title: 'Small Room', page_checks: [{ name: 'Surfaces are calculated', steps: [{ do: 'see', where: '#n', text: 'map roughnessMap normalMap' }] }] }) : w === 'eyes' ? j({ ok: true, problems: [] }) : { chunks: [/YOUR TASK \(Page\)/.test(r.text) ? file('index.html', html) + file('lib/three.js', 'window.THREE = {};') : file('app.js', app), END] }));
  try {
    const { id } = await s.call<{ id: string }>('POST', '/api/workshop', { words: 'Build me a room in 3D' }), p = await s.idle(id); if (/WebGL context could not be created/.test(JSON.stringify(p.rounds[0]))) return t.skip('the browser of this computer cannot draw in 3D'); assert.equal(p.rounds[0]!.state, 'done', JSON.stringify(p.rounds[0])); assert.match(fs.readFileSync(path.join(p.dir, 'lib', 'three.js'), 'utf8').slice(0, 60), /three\.js, MIT/); assert.ok(!s.fake.requests.some((r) => r.text.includes('threejs.org')));
  } finally { await s.end(); }
});
