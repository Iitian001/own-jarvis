/** Holes found when somebody tried to get private words into the journal, and what must be gone after a delete. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import type { JournalNumbers, JournalReport, JournalRow } from '../../shared/index.ts';
import { migrate } from '../../server/core/db.ts';
import { coreMigrations } from '../../server/core/schema.ts';
import fastlane from '../../server/fastlane/module.ts';
import { improveModule } from '../../server/improve/module.ts';
import { Book, DAY, dayOf } from '../../server/journal/book.ts';
import journal, { flushJournal } from '../../server/journal/module.ts';
import { maskLog } from '../../server/journal/report.ts';
import { asked, mask, reasonOf } from '../../server/journal/words.ts';
import protocols from '../../server/protocols/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { rig as brainRig } from '../brain/rig.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

const row = (o: Partial<JournalRow> = {}): JournalRow => { const ts = o.ts ?? Date.now(); return { id: Math.random().toString(36).slice(2), ts, day: dayOf(ts), source: 'typed', own: true, text: 'open notepad', way: 'instant', result: 'done', reason: '', fault: '', ms: 100, waited: 0, slow: false, steps: [], apps: [], version: 'v1', ...o }; };
async function rig() {
  const d = new FakeDesk(), r = await brainRig({ extra: [screenModule({ hands: () => d }), fastlane, protocols, journal, improveModule({ starter: false })] }), c = controlOf(r.app.ctx.services)!; await c.start(); await c.desktop.apps(); c.pageWaitMs = 300; let n = 0;
  const say = async (text: string, o: { id?: string; incognito?: boolean; voice?: boolean } = {}) => { const id = o.id ?? `h${++n}`, from = r.s.events.length; r.s.send({ type: 'chat.send', conversationId: id, text, source: o.voice ? 'voice' : 'typed', ...(o.incognito ? { incognito: true } : {}) }); const mine = (e: { conversationId: string }) => e.conversationId === id && r.s.events.indexOf(e as never) >= from; await Promise.race([r.s.waitFor('lane', mine), r.s.waitFor('turn.end', mine)]); return id; };
  const db = r.app.db, all = (): string => { flushJournal(db); return JSON.stringify(['journal', 'improve_notes', 'improve_ideas'].map((t) => db.prepare(`select * from ${t}`).all())); }; return { ...r, d, say, db, all, rows: async () => (await r.page.api<JournalRow[]>('GET', '/api/journal')).body };
}

test('passwords in front of the word, spelled out, in Hindi writing', () => {
  for (const [t, bad] of [['swordfish is my password', 'swordf'], ['blue whale is the wifi password', 'whale'], ['use swordfish as password', 'swordf'], ['put blue horse in the password box', 'horse'], ['swordfish mera password hai', 'swordf'], ['नीलगाय मेरा पासवर्ड है', 'नीलगाय'], ['my pwd is swordfish', 'swordf'], ['my gmail login is ravi swordfish', 'swordf'], ['the combination is four eight two one', 'eight'], ['my wifi is bluewhale and it is the password', 'whale'], ['call nine eight seven six five four three two one zero', 'seven'], ['mera pin chaar paanch chhe saat', 'paanch'], ['call ९८७६५४३२१०', '९८'], ['the pin is ४८२१', '४८'], ['ssh key is abcdef', 'abcdef'], ['the code 9921', '9921'], ['my door code tulip', 'tulip']] as const) assert.ok(!asked(t).includes(bad), `${t} => ${asked(t)}`);
  assert.equal(asked('what is my password'), 'what is my password'); assert.equal(asked('the wifi is slow'), 'the wifi is slow'); assert.equal(asked('turn the volume to twenty five'), 'turn the volume to twenty five');
});
test('messages said in other ways', () => {
  for (const t of ['write to Priya I am ill', 'let Priya know I am ill', 'inform Priya that I am ill', 'ask my doctor if I am ill', 'make a note I am ill', 'draft an email to Ravi telling him I am ill', 'copy I am ill to the clipboard', 'translate I am ill to Hindi', 'save this: I am ill', 'write my mother is ill', 'open notepad and write the doctor says I am ill', 'type this is why I am ill', 'write a big ill day', 'type into the box I am ill', 'type in the search box ill', 'Priya ko main bahut ill hoon bhej do']) assert.ok(!/\bill\b/.test(asked(t)), `${t} => ${asked(t)}`);
  for (const t of ['प्रिया को मैसेज करो कि मैं बीमार हूँ', 'नोटपैड में लिखो मैं बीमार हूँ']) assert.ok(!asked(t).includes('बीमार'), asked(t)); for (const t of ['make a new note in notepad', 'write a letter', 'write me a short poem about the sea', 'write it down', 'type this in Word', 'write code for a game', 'translate this to Hindi', 'copy it to the clipboard', 'ask me later']) assert.equal(asked(t), t);
});
test('very long and broken sentences are quick', () => {
  for (const s of ['a', 'a.', 'fill ', 'x likho ', '(', 'login ', '"', 'send ', '1 ', '\ud800', 'one ', 'ko x y z ', 'use a as ']) { const long = s.repeat(200_000 / s.length), t = performance.now(); asked(long); mask(long); reasonOf(long, 'x'); maskLog(long, '/x', mask); const ms = performance.now() - t; assert.ok(ms < 700, `${JSON.stringify(s)}: ${Math.round(ms)} ms`); }
});
test('masking: more names, numbers and folders', () => {
  for (const [t, bad] of [['RAHUL_SHARMA called', 'RAHUL'], ['EKTAA called', 'EKTAA'], ['RahulError', 'Rahul'], ['call ९८७६५४३२१०', '९८'], ['0x1234567890123456', '1234567'], ['nine eight seven six five', 'seven'], ['राहुल शर्मा', 'राहुल']] as const) assert.ok(!mask(t).includes(bad), `${t} => ${mask(t)}`); assert.equal(mask('TypeError and ENOENT and ERR_NETWORK'), 'TypeError and ENOENT and ERR_NETWORK');
  assert.ok(!/Rahul|tax/.test(maskLog('cannot open D:\\server\\Rahul\\tax', 'C:\\Jarvis', mask))); assert.match(maskLog('at x (/opt/other/server/core/app.ts:3:1)', '/x', mask), /server\/core\/app\.ts:3:1/);
  assert.equal(reasonOf('Switch to my doctor letter - Notepad', 'open notepad', { step: true }), 'Switch to […] - Notepad'); assert.ok(!/test|doctor/.test(reasonOf('Press "The doctor sent your test"', 'x')));
});
test('typed words do not come back through steps, reasons, windows, or what was heard last', async () => {
  const r = await rig(); try {
    r.d.win('notepad.exe', 'my doctor letter - Notepad', [r.d.edit('Text editor')]); r.d.front!.focus = r.d.front!.ctl[0]!.id; await r.say('open calculator'); await r.say('open notepad and write my new job is bad');
    r.app.ctx.services.get('journal').spoken({ text: 'orange elephant', ms: 100, engine: 'w' }); r.plan.script([{ text: 'ok' }]); await r.say('my password is orange elephant', { voice: true });
    const s = r.all(); for (const w of ['doctor', 'letter', 'job', 'elephant', 'orange']) assert.ok(!s.includes(w), `${w}: ${s}`);
  } finally { await r.end(); }
});
test('the bare answer to "what should I write" or "what is the code" is not kept', async () => {
  const r = await rig(); try {
    r.plan.script([{ text: 'Sure. What should I write to her?' }, { text: 'Fine.' }, { text: 'It is sunny. Do you want more?' }, { text: 'Fine.' }]); const id = await r.say('please help me with my sister'); await r.say('happy anniversary old elephant', { id }); let l = await r.rows(); assert.equal(l[0]!.text, '[…]', JSON.stringify(l[0])); assert.ok(!r.all().includes('elephant'));
    const b = await r.say('please tell me how the weather is'); await r.say('explain the wind to me', { id: b }); l = await r.rows(); assert.equal(l[0]!.text, 'explain the wind to me');
  } finally { await r.end(); }
});
test('several tasks at once: one line, and none from a private chat', async () => {
  const r = await rig(); try {
    await r.say('open calculator, open paint and set the volume to 20', { incognito: true, id: 'hush' }); assert.equal((await r.rows()).length, 0, 'several orders in one breath, private: ' + r.all());
    await r.say('open notepad, calculator, paint and the storage settings', { incognito: true, id: 'hush' }); assert.ok(r.s.events.some((e) => e.type === 'protocol.run'), 'it ran as several tasks'); assert.equal((await r.rows()).length, 0, r.all());
    await r.say('open notepad, calculator, paint and the storage settings'); const l = await r.rows(); assert.equal(l.length, 1, JSON.stringify(l)); assert.equal(l[0]!.way, 'protocol'); assert.ok(l[0]!.steps.length >= 3);
  } finally { await r.end(); }
});
test('deleted is gone: from the line before, the notes, the ideas and the reports; the rest stays', async () => {
  const r = await rig(); try {
    const b = new Book(r.db), t = Date.now(), note = r.db.prepare("insert into improve_notes(key,kind,text,n,ms,first,last) values(?,'slow',?,3,9,?,?)"), idea = r.db.prepare("insert into improve_ideas(id,key,created,title,why,kind,words,goal,times,was,state) values(?,?,?,'t','w','note',?,null,1,null,?)");
    b.add(row({ id: 'a', ts: t - 5000, text: 'hide windows', result: 'failed', again: 'repeated', againText: 'quokka mode' })); b.add(row({ id: 'b', ts: t - 3000, text: 'quokka mode' })); b.add(row({ id: 'c', ts: t - DAY, text: 'mute' }));
    note.run('slow:quokka mode', 'quokka mode', t, t); note.run('slow:from before', 'from before', t, t); idea.run('i1', 'heard:quokka mode', t, 'quokka mode', 'dropped'); idea.run('i2', 'heard:hide windows', t, 'hide windows', 'open');
    const report = async (plain: boolean) => (await r.page.api<JournalReport>('POST', '/api/journal/report', { plain })).body, p = await report(true); assert.match(p.text, /quokka/); const x = (await r.page.api<{ deleted: number; reports: number }>('POST', '/api/journal/delete', { id: 'b' })).body; assert.deepEqual(x, { deleted: 1, reports: 1 }); assert.ok(!fs.existsSync(p.path));
    const s = r.all(); assert.ok(!s.includes('quokka'), s); assert.ok(s.includes('from before'), 'a note that has nothing to do with it stays'); assert.ok(s.includes('hide windows')); assert.ok(!(await report(true)).text.includes('quokka'));
    const id = await r.say('open paint'); flushJournal(r.db); assert.equal((await r.page.api('DELETE', `/api/conversations/${id}`)).status, 200); assert.ok(!r.all().includes('open paint')); await r.page.api('POST', '/api/journal/delete', { all: true }); assert.equal(r.all(), '[[],[],[]]'); assert.deepEqual(fs.readdirSync(path.join(r.app.config.dataDir, 'reports')), []);
  } finally { await r.end(); }
});
test('several lines of the same moment are all shown, page after page; thousands stay quick', async () => {
  const app = await testApp([journal]); try {
    const b = new Book(app.db), t = Date.now(); app.db.transaction(() => { for (let i = 0; i < 9000; i++) b.add(row({ id: `n${i}`, ts: t - (i < 250 ? 0 : i * 1000), text: `open thing ${i % 700}`, result: i % 3 ? 'done' : 'failed' })); })(); const page = await pairedPage(app), seen = new Set<string>(); let last: JournalRow | undefined;
    for (let i = 0; i < 4; i++) { const l = (await page.api<JournalRow[]>('GET', `/api/journal?limit=100${last ? `&before=${last.ts}&last=${last.id}` : ''}`)).body; for (const x of l) seen.add(x.id); last = l.at(-1); } assert.equal(seen.size, 400);
    const time = async (f: () => Promise<unknown>) => { const s = performance.now(); await f(); return performance.now() - s; }, n = await time(() => page.api<JournalNumbers>('GET', '/api/journal/numbers')), q = await time(() => page.api('GET', '/api/journal?q=thing')), rep = await time(() => page.api('POST', '/api/journal/report', {})); console.log(`# 9000 lines: numbers ${Math.round(n)} ms, search ${Math.round(q)} ms, report ${Math.round(rep)} ms`); assert.ok(n < 1000 && q < 1000 && rep < 8000);
  } finally { await app.close(); }
});
test('a deleted line of a crash does not come back with the next start', async () => {
  const dir = tempDir(); let a = await testApp([journal], dir); a.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run(); a.db.prepare("insert into runs(id,conversation_id,origin,title,status,started) values('r1','c1','owner','compare two phones','running',?)").run(Date.now()); await a.stop();
  a = await testApp([journal], dir); new Book(a.db).remove({ all: true }); await a.stop(); a = await testApp([journal], dir); try { assert.equal(new Book(a.db).size(), 0); } finally { await a.close(); }
});
test('a real old database: everything in it is still there', () => {
  const dir = tempDir(), db = new Database(path.join(dir, 'old.sqlite')); try {
    db.pragma('foreign_keys = ON'); migrate(db, coreMigrations.filter((m) => m.id !== 'journal-1')); db.prepare("insert into conversations(id,title,created,updated) values('c1','old talk',1,1)").run(); for (let i = 0; i < 500; i++) db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'c1','user','owner','hello',?)").run(`m${i}`, i);
    assert.deepEqual(migrate(db, coreMigrations), ['journal-1']); assert.equal(db.prepare('select count(*) from messages').pluck().get(), 500); assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  } finally { db.close(); fs.rmSync(dir, { recursive: true }); }
});
