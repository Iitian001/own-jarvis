import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { autoAnswer, pairedPage, tempDir, testApp } from '../helpers.ts';

const home = fs.realpathSync(tempDir()); process.env.HOME = home; process.env.USERPROFILE = home; process.env.XDG_DATA_HOME = path.join(home, 'share');
const { default: tools } = await import('../../server/tools/module.ts');
const { moveAll, plan } = await import('../../server/tools/tidy.ts'), { plan: sortPlan } = await import('../../server/protocols/sort.ts');

const hands = (app: Awaited<ReturnType<typeof testApp>>, o: { untrusted?: boolean; origin?: 'owner' | 'agent' } = {}) => {
  const run = app.ctx.runs.create({ origin: o.origin ?? 'owner', conversationId: 'c' }); if (o.untrusted) run.mark({ untrusted: true });
  let n = 0; const tag = Math.random().toString(36).slice(2);
  return Object.assign(async (name: string, input: unknown) => { const id = `${tag}${++n}`, r = await run.exec({ callId: id, name, input }); return { ...r, id, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') }; }, { run });
};

test('find files by name in the usual folders, then the name list answers the next search', async () => {
  const docs = path.join(home, 'Documents'), down = path.join(home, 'Downloads'), secret = path.join(docs, '.ssh');
  fs.mkdirSync(docs, { recursive: true }); fs.mkdirSync(down, { recursive: true }); fs.mkdirSync(secret, { recursive: true });
  fs.writeFileSync(path.join(docs, 'quarterly report.txt'), 'hello'); fs.writeFileSync(path.join(docs, 'notes.md'), 'x'); fs.writeFileSync(path.join(secret, 'id_rsa'), 'no');
  for (let i = 0; i < 400; i++) fs.writeFileSync(path.join(docs, `bulk-${i}.txt`), 'n');
  const app = await testApp([tools]); try {
    const go = hands(app), first = await go('find_files', { name: 'quarterly report' });
    assert.equal(first.ok, true, first.text); assert.match(first.text, /quarterly report\.txt/); assert.doesNotMatch(first.text, /id_rsa/);
    let second = await go('find_files', { name: 'quarterly report' });
    for (let i = 0; i < 40 && !/"how":"index"/.test(second.text); i++) { await new Promise((r) => setTimeout(r, 50)); second = await go('find_files', { name: 'quarterly report' }); }
    assert.equal(second.ok, true, second.text); assert.match(second.text, /quarterly report\.txt/); assert.match(second.text, /"how":"index"/);
    assert.match((await go('find_files', { containing: 'hello' })).text, /quarterly report/);
    const p = await pairedPage(app), api = await p.api<{ files: { path: string }[]; how: string }>('GET', '/api/files/find?name=quarterly');
    assert.equal(api.status, 200); assert.ok(api.body.files.some((f) => f.path.endsWith('quarterly report.txt')));
  } finally { await app.close(); }
});

test('Downloads tidy asks first, never deletes, keeps Undo, and outside text cannot start it', async () => {
  const down = path.join(home, 'Downloads'); fs.mkdirSync(down, { recursive: true });
  const pdf = path.join(down, 'bill.pdf'), pic = path.join(down, 'photo.jpg'), exe = path.join(down, 'setup.exe'), keep = path.join(down, 'stay');
  fs.writeFileSync(pdf, 'pdf'); fs.writeFileSync(pic, 'img'); fs.writeFileSync(exe, 'mz'); fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, 'old.txt'), 'keep');
  const app = await testApp([tools]); app.core.settings.ownerPatch({ asks: { few: false } }); try {
    const p = await pairedPage(app), preview = await p.api<{ moves: { from: string }[]; left: string[] }>('GET', '/api/files/tidy');
    assert.equal(preview.status, 200); assert.ok(preview.body.moves.some((m) => m.from === pdf)); assert.ok(preview.body.left.includes('setup.exe') || preview.body.left.includes('stay'));
    app.core.safety.setMode('auto', 60);
    const no = autoAnswer(app, false), go = hands(app);
    assert.equal((await go('tidy_downloads', {})).refused, 'owner'); assert.equal(no.length, 1); assert.match(no[0]!.preview, /Nothing is deleted/); assert.ok(fs.existsSync(pdf)); no.off();
    const yes = autoAnswer(app, true), did = await go('tidy_downloads', {});
    assert.equal(did.ok, true, did.text); assert.ok(!fs.existsSync(pdf)); assert.ok(fs.existsSync(path.join(down, 'Documents', 'bill.pdf'))); assert.ok(fs.existsSync(path.join(down, 'Pictures', 'photo.jpg')));
    assert.ok(fs.existsSync(exe), 'a program is left in place'); assert.ok(fs.existsSync(path.join(keep, 'old.txt')), 'a folder is left in place');
    assert.equal((await app.core.runs.undo(did.id)).ok, true); assert.ok(fs.existsSync(pdf)); assert.ok(!fs.existsSync(path.join(down, 'Documents', 'bill.pdf')));
    const dirty = hands(app, { untrusted: true });
    const blocked = await dirty('tidy_downloads', {}); assert.equal(blocked.ok, false); assert.match(blocked.text, /Outside text cannot start a Downloads tidy/); assert.ok(fs.existsSync(pdf));
    const agent = hands(app, { origin: 'agent' }); assert.equal((await agent('tidy_downloads', {})).ok, false); assert.ok(fs.existsSync(pdf));
    yes.off(); app.core.safety.setMode('ask');
  } finally { await app.close(); }
});

const loose = (names: string[]): string => { const down = path.join(home, 'Downloads'); fs.rmSync(down, { recursive: true, force: true }); fs.mkdirSync(down, { recursive: true }); for (const n of names) fs.writeFileSync(path.join(down, n), n); return down; };
test('a link named like a type folder is never used: nothing leaves Downloads', async () => {
  const down = loose(['a.pdf', 'b.jpg']), away = fs.realpathSync(tempDir()); fs.symlinkSync(away, path.join(down, 'Documents'), 'junction');
  assert.deepEqual(plan(down, () => false, Infinity).map((m) => m.to), [path.join('Pictures', 'b.jpg')]);
  const did = await moveAll(down, [{ from: 'a.pdf', to: path.join('Documents', 'a.pdf'), kind: 'Documents' }], new AbortController().signal); // the link came after the question
  assert.equal(did.left, 1); assert.deepEqual(fs.readdirSync(away), []); assert.ok(fs.existsSync(path.join(down, 'a.pdf')));
  const app = await testApp([tools]); try {
    const yes = autoAnswer(app, true), r = await hands(app)('tidy_downloads', {}); yes.off(); assert.equal(r.ok, true, r.text); assert.deepEqual(fs.readdirSync(away), []); assert.ok(fs.existsSync(path.join(down, 'a.pdf'))); assert.ok(fs.existsSync(path.join(down, 'Pictures', 'b.jpg')));
  } finally { await app.close(); }
});
test('one file that does not go does not lose Undo, and an Undo stopped halfway can be finished', async () => {
  const down = loose(['a.pdf', 'b.jpg', 'c.zip']), app = await testApp([tools]), real = fs.promises.rename; try {
    fs.promises.rename = (async (a: string, b: string) => { if (String(a).endsWith('b.jpg')) throw new Error('EBUSY'); return real(a, b); }) as typeof real;
    const yes = autoAnswer(app, true), did = await hands(app)('tidy_downloads', {}); yes.off(); fs.promises.rename = real;
    assert.equal(did.ok, true, did.text); assert.match(did.text, /1 file stayed/); assert.ok(fs.existsSync(path.join(down, 'b.jpg'))); assert.ok(!fs.existsSync(path.join(down, 'Pictures')), 'no empty folder is left');
    fs.writeFileSync(path.join(down, 'a.pdf'), 'another'); const half = await app.core.runs.undo(did.id); assert.equal(half.ok, false); assert.match(half.why ?? '', /1 file went back.*a\.pdf/s); assert.ok(fs.existsSync(path.join(down, 'c.zip')));
    fs.rmSync(path.join(down, 'a.pdf')); assert.deepEqual(await app.core.runs.undo(did.id), { ok: true }); assert.equal(fs.readFileSync(path.join(down, 'a.pdf'), 'utf8'), 'a.pdf'); assert.deepEqual(fs.readdirSync(down).sort(), ['a.pdf', 'b.jpg', 'c.zip']);
  } finally { fs.promises.rename = real; await app.close(); }
});
test('both ways to tidy use the same folders, and programs stay', () => {
  const down = loose(['setup.exe', 'x.msi', 'go.bat', 'app.lnk', 'm.docm', 'a.pdf', 's.xlsx', 'p.pptx', 'z.7z', 'q.xyz']), l = plan(down, () => false, Infinity);
  assert.deepEqual(l.map((m) => `${m.kind}/${m.from}`).sort(), ['Archives/z.7z', 'Documents/a.pdf', 'Other/q.xyz', 'Presentations/p.pptx', 'Spreadsheets/s.xlsx']); assert.equal(sortPlan, plan);
});
