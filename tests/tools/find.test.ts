import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { autoAnswer, pairedPage, tempDir, testApp } from '../helpers.ts';

const home = fs.realpathSync(tempDir()); process.env.HOME = home; process.env.USERPROFILE = home; process.env.XDG_DATA_HOME = path.join(home, 'share');
const { default: tools } = await import('../../server/tools/module.ts');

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
  const app = await testApp([tools]); try {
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
