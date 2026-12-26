// Which sentences start a project or the council without a model, what agents may write, and what a yes is for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, readAnswer, safePath } from '../../server/workshop/files.ts';
import { faults } from '../../server/workshop/check.ts';
import { goodChecks, lines, share } from '../../server/workshop/flow.ts';
import { folderName, hear, near, splitArgs } from '../../server/workshop/words.ts';

test('clear sentences are understood at once', () => {
  for (const t of ['Build me a website for my shop', 'make a small game', 'Jarvis, please write a program that renames my photos by date', 'create a landing page for my band', 'can you make me a snake game?', 'build an app that counts my water glasses']) assert.equal(hear(t)?.do, 'build', t);
  assert.deepEqual(hear('Ask the council whether I should buy a house'), { do: 'council', question: 'Whether I should buy a house' }); assert.deepEqual(hear('ask the council: should I learn Rust or Go?'), { do: 'council', question: 'should I learn Rust or Go?' });
});
test('everything that could mean something else goes to the thinking part', () => {
  for (const t of ['make a folder for my website', 'make a game folder', 'create a shortcut to the game', 'write a script for my wedding speech', 'make a list of websites about cats', 'make it blue', 'make the website blue', 'write an email about the new website', 'open the website', 'create a program for the school concert', 'ask the council', 'make a reminder to call the game shop', 'how do I build a website?', "don't build a website"]) assert.equal(hear(t), undefined, t);
  assert.ok(near('create a program for the school concert', [], false)); assert.ok(near('change the colour to blue', [], true)); assert.ok(!near('change the colour to blue', [], false)); assert.ok(near('open the flower shop', ['Flower Shop'], false)); assert.ok(!near('open youtube', ['Flower Shop'], true)); assert.ok(near('open it', [], true));
});
test('agents write only their own plain files', async () => {
  for (const p of ['../x.js', 'C:\\x.js', '/etc/x.js', 'a.exe', 'run.bat', 'con.js', '.env', 'node_modules/a.js', 'package.json', 'a/../../b.js']) assert.throws(() => safePath(p), Error, p);
  assert.deepEqual(share([{ name: 'A', task: 'a', files: ['a.js', '../b.js'] }, { name: 'B', task: 'b', files: ['A.js', 'b.css'] }, { name: 'C', task: 'c', files: ['c.css'] }], 2).map((p) => p.files), [['a.js'], ['b.css', 'c.css']]);
  const r = apply({ 'a.js': 'let x = 1;\n' }, readAnswer('=== FILE: b.js ===\nb\n=== EDIT: a.js ===\n--- OLD ---\nx = 1\n--- NEW ---\nx = 2\n=== END ==='), { only: ['a.js'] }); assert.equal(r.files['a.js'], 'let x = 2;\n'); assert.equal(r.files['b.js'], undefined); assert.match(r.problems[0]!, /another agent/);
  const k = { name: 'x', files: [{ path: 'ok/a b.jpg', text: '', modified: null }], args: [], exit: 0, prints: [], after: [], gone: [] }; assert.equal(goodChecks([k, { ...k, files: [{ path: '../../x', text: '', modified: null }] }, { ...k, gone: ['/etc/passwd'] }]).length, 1);
  assert.match((await faults({ 'index.html': '<script src="https://x.example/a.js"></script><script type="module" src="a.js"></script><img src="no.svg"><a href="https://ok.example">x</a>', 'a.js': 'let = ;' }, { kind: 'page', entry: 'index.html' })).join('\n'), /internet[\s\S]*no\.svg[\s\S]*module[\s\S]*a\.js has a mistake/);
});
test('the question about a change shows every line', () => { const t = lines('a.txt', Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n'), Array.from({ length: 30 }, (_, i) => (i === 20 ? 'new' : `l${i}`)).join('\n')); assert.match(t, /- l20\n\+ new/); assert.match(t, /lines as before/); assert.match(lines('b', null, 'x\ny'), /new file\)\n\+ x\n\+ y/); });
test('names and options', () => { assert.equal(folderName('Con'), 'Project'); assert.equal(folderName('My "Shop": <best>/..'), 'My Shop best'); assert.deepEqual(splitArgs('--go --name "a b" \'c d\''), ['--go', '--name', 'a b', 'c d']); });
test('Hindi names stay whole; line ends stay as they were; a damaged record or text hides nothing else', async () => {
  const { default: fs } = await import('node:fs'), { default: path } = await import('node:path'), { default: Database } = await import('better-sqlite3'), { tempDir } = await import('../helpers.ts'), { apply, Records, Versions } = await import('../../server/workshop/files.ts');
  assert.equal(folderName('मेरी दुकान'), 'मेरी दुकान'); assert.equal(apply({ 'a.txt': 'x\r\ny\r\n' }, { files: [{ path: 'a.txt', text: 'x\nz\n' }], edits: [], wrong: [], cut: false }).files['a.txt'], 'x\r\nz\r\n');
  const db = new Database(':memory:'); db.exec("create table projects(id text primary key, updated integer, data text); insert into projects values('bad',2,'{oh'),('good',1,'{\"id\":\"good\"}')"); const l = new Records<{ id: string }>(db as never, 'projects'); assert.deepEqual([l.all().map((x) => x.id), l.get('bad')], [['good'], undefined]);
  const v = new Versions(tempDir()), h = v.keep({ a: 'hello' }).a!, f = path.join((v as unknown as { dir: string }).dir, h.slice(0, 2), h); fs.writeFileSync(f, ''); assert.throws(() => v.text(h), /missing or damaged/); v.keep({ a: 'hello' }); assert.equal(v.text(h), 'hello');
});

test('something for Paint is a picture, not a project', () => { for (const t of ['make a poster for my web page in paint', 'create a website banner in MS Paint', 'design a landing page picture with Microsoft Paint', 'make a game poster in paint']) assert.equal(hear(t), undefined, t); assert.equal(hear('build me a website for my paint shop')?.do, 'build'); });
