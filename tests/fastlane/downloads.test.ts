/** The file that was downloaded last: opened, moved, renamed, taken back. With real files in a folder of the test. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { direct, type Want } from '../../server/fastlane/direct-words.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import tools from '../../server/tools/module.ts';
import { rig as brainRig } from '../brain/rig.ts';
import { autoAnswer, tempDir } from '../helpers.ts';

const is = (s: string, w: Want | undefined): void => assert.deepEqual(direct(s), w, s);
test('the last download, and what is done with it, in English and Hinglish', () => {
  for (const s of ['open the last download', 'Open the latest downloaded file.', 'open what I just downloaded', 'last download kholo', 'jo abhi download hua wo kholo']) is(s, { do: 'latest', open: true }); is('what did I just download', { do: 'latest', open: false });
  for (const s of ['move it to Pictures', 'put it in my pictures folder', 'isko Pictures me daalo', 'move that picture to the pictures folder']) is(s, { do: 'moveIt', to: 'Pictures' });
  is('rename it to Red Mountain', { do: 'renameIt', name: 'Red Mountain' }); is('call it red mountain', { do: 'renameIt', name: 'red mountain' }); is('iska naam laal pahad rakho', { do: 'renameIt', name: 'laal pahad' });
  for (const s of ['move it to the left', 'rename it to ../../evil', 'rename it to a\\b', 'move it to Pictures and open YouTube', 'call it a day', 'open the downloads', 'delete the last download', 'put it on the shopping list']) assert.ok(!['latest', 'moveIt', 'renameIt'].includes(direct(s)?.do ?? ''), s);
});

const PATH = process.env.PATH, home = tempDir(), old = [process.env.HOME, process.env.USERPROFILE]; before(() => { process.env.HOME = process.env.USERPROFILE = home; for (const f of ['Desktop', 'Documents', 'Downloads', 'Pictures']) fs.mkdirSync(path.join(home, f)); fs.mkdirSync(path.join(home, 'bin')); fs.writeFileSync(path.join(home, 'bin', 'xdg-open'), '#!/bin/sh\nexit 0\n', { mode: 0o755 }); process.env.DISPLAY ??= ':99'; process.env.PATH = `${path.join(home, 'bin')}${path.delimiter}${PATH}`; });
after(() => { process.env.PATH = PATH; [process.env.HOME, process.env.USERPROFILE] = old as [string, string]; fs.rmSync(home, { recursive: true, force: true }); });
test('it is found by its time, renamed with its kind kept, moved, and put back', { timeout: 60_000 }, async () => {
  const r = await brainRig({ extra: [tools, fastlane] }), say = async (text: string) => { const from = r.s.events.length; r.s.send({ type: 'chat.send', conversationId: 'c1', text }); return (await r.s.waitFor('lane', (x) => r.s.events.indexOf(x as never) >= from, 20_000)).result as { ok: boolean; say: string; why?: string }; };
  const put = (n: string, ago: number): void => { const f = path.join(home, 'Downloads', n); fs.writeFileSync(f, 'made up'); fs.utimesSync(f, Date.now() / 1000 - ago, Date.now() / 1000 - ago); }, q = autoAnswer(r.app, (a) => !/setup\.exe/.test(a.preview));
  try {
    put('old.pdf', 5000); put('mountain-1234.jpg', 20); let x = await say('what did I just download'); assert.equal(x.say, 'The last download is mountain-1234.jpg.');
    x = await say('rename it to red mountain'); assert.ok(x.ok, x.say); assert.deepEqual(fs.readdirSync(path.join(home, 'Downloads')).sort(), ['old.pdf', 'red mountain.jpg']);
    x = await say('move it to Pictures'); assert.ok(x.ok, x.say); assert.deepEqual(fs.readdirSync(path.join(home, 'Pictures')), ['red mountain.jpg']); assert.equal(x.say, 'It is in Pictures now.'); x = await say('undo that'); assert.ok(x.ok, x.say); assert.deepEqual(fs.readdirSync(path.join(home, 'Pictures')), []); assert.ok(q.length <= 2, 'one question for each change'); q.length = 0;
    put('setup.exe', 1); x = await say('open the last download'); assert.equal(q.length, 1, 'a program that came from the internet is never started without a question'); assert.equal(x.ok, false); assert.equal(x.why, 'no');
    put('film.mp4.crdownload', 0); x = await say('open the last download'); assert.match(x.say, /not finished/);
  } finally { await r.end(); }
});
test('"rename it" right after a download in the browser means that file; an old one, a half one or two at once is no guess', { timeout: 60_000 }, async () => {
  let ctx!: ModuleContext; const r = await brainRig({ extra: [tools, fastlane, defineModule({ id: 'peek', register(c) { ctx = c; } })] }), n = (): number => ctx.db.prepare('select count(*) from tool_calls where name=?').pluck().get('move_file') as number, q = autoAnswer(r.app, true), dir = path.join(home, 'Downloads'), signal = new AbortController().signal, say = (text: string) => ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c2', source: 'typed', signal }) as unknown as Promise<{ handled: boolean; ok?: boolean; say?: string }>;
  const only = (...l: [string, number][]): void => { for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f)); for (const [f, ago] of l) { fs.writeFileSync(path.join(dir, f), 'made up'); const t = Date.now() / 1000 - ago; fs.utimesSync(path.join(dir, f), t, t); } };
  ctx.db.prepare("insert or ignore into conversations(id,title,created,updated) values('c2','t',0,0)").run();
  try {
    for (const l of [[], [['clip-1.mp4', 900]], [['a.mp4', 5], ['b.mp4', 8]], [['c.mp4.crdownload', 1], ['d.mp4', 30]]] as [string, number][][]) { only(...l); assert.equal((await say('rename it to big waterfall')).handled, false, JSON.stringify(l)); } assert.equal(n(), 0); assert.equal(q.length, 0);
    only(['clip-1.mp4', 20], ['old.mp4', 4000]); r.app.core.settings.ownerPatch({ asks: { few: false } }); const x = await say('rename it to big waterfall'); assert.ok(x.ok, x.say); assert.deepEqual(fs.readdirSync(dir).sort(), ['big waterfall.mp4', 'old.mp4']); assert.equal(q.length, 1, 'the question names the file'); assert.match(q[0]!.preview, /clip-1\.mp4/); r.app.core.settings.ownerPatch({ asks: { few: true } }); assert.ok((await say('move it to Documents')).ok); assert.equal(q.length, 1, 'the owner chose fewer questions: Undo puts it back'); assert.ok(fs.existsSync(path.join(home, 'Documents', 'big waterfall.mp4')));
  } finally { q.off(); await r.end(); }
});
