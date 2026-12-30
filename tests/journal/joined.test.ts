/** The journal sees the newer ways too (Office, desktop chats, posters, downloads, contacts), and keeps the texts in them out. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { JournalRow } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import contacts from '../../server/contacts/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { improveModule } from '../../server/improve/module.ts';
import journal, { flushJournal } from '../../server/journal/module.ts';
import { asked, whole } from '../../server/journal/words.ts';
import { mediaModule } from '../../server/media/module.ts';
import poster from '../../server/poster/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { rig as brainRig } from '../brain/rig.ts';
import { autoAnswer, tempDir } from '../helpers.ts';
import { FakePaint } from '../poster/fake-paint.ts';
import { FakeDesk, type Ctl } from '../screen/fake-desk.ts';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(9000, 7)]), real = http.get, home = tempDir(), old = [process.env.HOME, process.env.USERPROFILE]; let server: http.Server;
before(async () => {
  process.env.HOME = process.env.USERPROFILE = home; server = http.createServer((q, r) => { if (q.url!.startsWith('/slow')) { r.writeHead(200, { 'content-length': 1e6 }); r.write(JPG); } else r.end(JPG); }).listen(0, '127.0.0.1'); await new Promise((ok) => server.once('listening', ok)); const { port } = server.address() as { port: number };
  (http as { get: unknown }).get = (u: URL | string, o: object, f: never) => (u instanceof URL && u.hostname === 'files.example.org' ? real(u, { ...o, port, lookup: (_h: string, x: { all?: boolean }, cb: (...a: unknown[]) => void) => (x.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) } as never, f) : real(u, o, f)); syncBuiltinESMExports();
});
after(() => { (http as { get: unknown }).get = real; syncBuiltinESMExports(); server.closeAllConnections(); server.close(); [process.env.HOME, process.env.USERPROFILE] = old as [string, string]; fs.rmSync(home, { recursive: true, force: true }); });

async function rig(d: FakeDesk = new FakeDesk(), files = 'pic') {
  let x!: ModuleContext; const media = mediaModule({ seed: 0, look: async () => [1, 2, 3].map((n) => ({ kind: 'picture' as const, title: `Burning sky ${n}`, author: 'Asha', licence: 'CC BY 4.0', page: `https://commons.wikimedia.org/wiki/File:${n}.jpg`, from: 'Wikimedia Commons', urls: [`http://files.example.org/${files}-${n}.jpg`], width: 2000, height: 1200, text: 'burning sky', plus: 0 })) });
  const r = await brainRig({ extra: [screenModule({ hands: (c) => { x = c; return d; } }), tools, fastlane, journal, contacts, media, poster, improveModule({ starter: false })] }), c = controlOf(r.app.ctx.services)!; await c.start(); await c.desktop.apps(); if (!(d instanceof FakePaint)) c.pageWaitMs = 700; let n = 0;
  const { shareTools } = await import('../../server/tools/shared.ts'), p = shareTools.get(x)!.places as unknown as { usual: Record<string, string>; cached: undefined }; for (const k of ['Pictures', 'Videos', 'Documents']) p.usual[k.toLowerCase()] = path.join(home, k); p.cached = undefined;
  const say = async (text: string): Promise<JournalRow> => { const id = `n${++n}`, from = r.s.events.length, mine = (e: { conversationId: string }) => e.conversationId === id && r.s.events.indexOf(e as never) >= from; r.s.send({ type: 'chat.send', conversationId: id, text }); for (const end = Date.now() + 200_000; !r.s.events.some((e) => (e.type === 'lane' || e.type === 'turn.end') && mine(e as never)); await new Promise((ok) => setTimeout(ok, 20))) assert.ok(Date.now() < end, `no answer to: ${text}`); // two waitFor would leave a timer of minutes behind
    const rows = (await r.page.api<JournalRow[]>('GET', '/api/journal')).body, row = rows.find((y) => y.conversationId === id); assert.ok(row, `no line for: ${text}`); return row; };
  /** Everything that is kept: lines, notes and ideas for Improve. */
  const kept = (): string => { flushJournal(r.app.db); return JSON.stringify(['journal', 'journal_days', 'improve_notes', 'improve_ideas'].map((t) => r.app.db.prepare(`select * from ${t}`).all())); };
  return { ...r, d, x, say, kept };
}
const clean = (all: string, ...words: string[]): void => { for (const w of words) { const i = all.toLowerCase().indexOf(w.toLowerCase()); assert.ok(i < 0, `${w} is in the journal: …${all.slice(Math.max(0, i - 300), i + 60)}…`); } };

test('sentences for Word, Excel, desktop chats, posters and contacts: what was wanted stays, the text does not', () => {
  for (const s of ['type Marzipan Quokka in word', 'word type Marzipan Quokka', 'microsoft word, write Marzipan Quokka', 'in microsoft word: type Marzipan Quokka', 'into word write Marzipan', 'write Marzipan into the document', 'put Marzipan in B4', 'put marzipan in cell b4 in excel', 'excel put Marzipan in B4', 'in excel: enter Marzipan in B4', 'open excel and put Marzipan in B4', 'cell b4 = Marzipan', 'add Marzipan to my word document', 'add Marzipan at the end of the word document', 'append Marzipan in word', 'run the vba Marzipan', 'set B4 to Marzipan', 'put =SUM(MARZIPAN!A1:A9) in C1 in excel', 'run macro Marzipan', 'run the macro called Marzipan in excel', 'start the Marzipan macro',
    'message Alex on teams saying Marzipan', 'message Alex on teams Marzipan', 'teams message Alex Marzipan', 'send Alex on teams Marzipan', 'open teams and message Alex Marzipan', 'ping Alex on teams Marzipan', "Priya's email is priya@marzipan.in, save it", 'paint me ek poster banao Marzipan', 'पेंट में पोस्टर बनाओ: Marzipan', 'telegram Priya that Marzipan', 'send Priya on whatsapp: Marzipan',
    'make a poster in paint: THE LAST MARZIPAN', 'make a poster in paint called Marzipan Town', 'make a poster titled Marzipan in paint', 'make a poster in paint "MARZIPAN"', 'make a poster in paint titled X with the second line Marzipan', 'make a poster in paint, heading Hello, tagline Marzipan', 'paint me poster banao jisme likha ho Marzipan', 'save Priya, her mail is priya@marzipan.in', 'add contact Priya +91 98765 43210 priya@marzipan.in', 'download this: https://x.example/marzipan.jpg?tok=Marzipan'])
    { const t = asked(s); assert.doesNotMatch(t, /marzipan|quokka|98765/i, `${s} -> ${t}`); assert.ok(!whole(t) || /^download/.test(t), t); }
  assert.equal(asked('put 90000 in B4 in excel'), 'put […] in B4 in excel'); assert.equal(asked('teams message Alex see you'), 'teams message Alex […]'); assert.equal(asked('add the text "Hazel at the end" at the start of my latest video'), 'add the text […] at the start of my latest video'); assert.equal(asked('add the title Marzipan at the end'), 'add the title […] at the end'); assert.equal(asked('make a poster in paint: NO TOMORROW'), 'make a poster in paint: […]');
  for (const s of ['go to B4 in excel', 'set the font size to 14 in word', 'make it bold in word', 'set the volume to 40', 'put Chrome on the left', 'add milk to the list', 'watch a video about excel macros', 'make 3 doomsday posters in paint', 'make a poster in paint from my picture burning sky', 'download 3 pictures of a burning sky', 'open them', 'tidy my downloads', 'what arrived', 'open teams and mute my microphone', 'paint me ek poster banao', 'poster banao paint me']) assert.equal(asked(s), s);
});

test('more ways to say a text: none of them is kept', () => {
  for (const s of ['teams Alex the layoffs begin marzipan', 'teams: Alex, Marzipan', 'teams Alex Marzipan', 'B4 mein Marzipan daalo', 'B4 me Marzipan bharo', 'B4 mein 98765 daalo', 'excel B4 mein Marzipan daalo', 'excel mein B4 mein Marzipan daalo', 'excel me B4 me Marzipan likho', 'excel cell B4: Marzipan', 'cell B4: Marzipan', 'in b4 of excel Marzipan', 'put Marzipan into excel', 'append Marzipan to the document', 'append Marzipan to this file', 'replace the text with Marzipan', 'replace everything with Marzipan', 'fill name = Marzipan', 'teams par Alex ko Marzipan bhejo', 'Rahul ko Marzipan bhejo', 'reply Marzipan to Rahul', 'make a poster Marzipan', 'paint a poster Marzipan in paint']) assert.doesNotMatch(asked(s), /marzipan|98765/i, `${s} -> ${asked(s)}`);
  assert.equal(asked('B4 mein 90000 daalo'), 'B4 mein […] daalo'); assert.equal(asked('Rahul ko Marzipan bhejo'), 'Rahul ko […] bhejo');
  for (const s of ['teams kholo', 'teams par jao', 'teams call mute karo', 'teams meeting settings', 'replace the battery icon', 'B4 pe jao', 'append it to the list']) assert.equal(asked(s), s);
});
test('reminders, lists, notes, things to remember and translations: the order stays, the words do not', () => {
  for (const s of ['remind me in 20 minutes to call Marzipan', 'remind me to call Marzipan at 5', 'mujhe kal 7 baje Marzipan ko call karna yaad dilana', 'add Marzipan and Quokka to my shopping list', 'shopping list me Marzipan add karo', 'make a note that Marzipan comes', 'note karo ki Marzipan aayega', 'yaad rakhna ki meri car Marzipan par hai', 'send an email to Priya saying Marzipan', 'Priya ko mail karo ki Marzipan late hai', 'translate Marzipan is good to Hindi', 'how do you say Marzipan in Hindi', 'Marzipan ko Hindi me translate karo']) { const t = asked(s); assert.doesNotMatch(t, /marzipan|quokka/i, `${s} -> ${t}`); assert.ok(!whole(t), t); }
  assert.equal(asked('remind me in 20 minutes to call the bank'), 'remind me in 20 minutes to […]'); assert.equal(asked('add milk to my shopping list'), 'add […] to my shopping list'); assert.equal(asked('how do you say thank you in French'), 'how do you say […] in French');
  for (const s of ["what's on my shopping list", 'what is 18 percent of 2450', 'undo that', 'put everything back', 'set a timer for 5 minutes', 'show my reminders']) assert.equal(asked(s), s);
});
test('Word and Excel: a line for each, without the text, also when it did not work', async () => {
  const r = await rig(); try {
    const { d } = r, doc: Ctl = { ...d.edit('Document', ''), role: 'document', aid: 'Document' }; d.win('winword.exe', 'Quokka plans - Word', [doc]);
    let x = await r.say('type Marzipan pudding in word'); assert.equal(x.result, 'done', JSON.stringify(x)); assert.equal(doc.value, 'Marzipan pudding'); assert.equal(x.text, 'type […] in word'); assert.ok(x.steps.length && x.apps.some((a) => /word/.test(a)), JSON.stringify(x));
    doc.value = ''; const keep = d.do.bind(d); d.do = async (s, m) => { const y = await keep(s, m); doc.value = 'Marzipan spoiled'; return y; }; x = await r.say('type Hazelnut soup in word'); d.do = keep; assert.equal(x.result, 'failed', JSON.stringify(x)); assert.match(x.reason, /Word document/); assert.doesNotMatch(x.reason, /\[…\]/, 'its own sentence stays readable');
    const bar: Ctl = { ...d.edit('Formula Bar', ''), aid: 'FormulaBar' }, box: Ctl = { ...d.edit('Name Box', 'A1'), aid: 'NameBox' }; d.win('excel.exe', 'Quokka pay - Excel', [box, bar]);
    x = await r.say('put Pistachio in B4 in excel'); assert.equal(x.text, 'put […] in B4 in excel'); assert.equal(x.result, 'done', JSON.stringify(x)); assert.ok(x.steps.length > 2 && x.apps.includes('excel'));
    x = await r.say('run macro Cardamom'); assert.equal(x.result, 'refused', JSON.stringify(x)); assert.match(x.reason, /do not run macros/);
    clean(r.kept(), 'Marzipan', 'pudding', 'Hazelnut', 'Quokka', 'Pistachio', 'Cardamom');
  } finally { await r.end(); }
});

test('a desktop chat: who and how it went stay, the message does not, in none of the three ways it can end', async () => {
  const d = new FakeDesk(); d.apps = ['WhatsApp', 'Microsoft Teams'].map((name) => ({ name, target: 'app:' + name })); const r = await rig(d); try {
    let open = '', draft = '', stuck = false; const sent: string[] = [], put = (c: Ctl, box: [number, number, number, number]): Ctl => { c.box = box; return c; };
    const draw = (): Ctl[] => { const box = put(d.edit('Type a message', draft), [280, 520, 360, 36]); box.onSet = () => { draft = box.value ?? ''; }; const s = d.edit('Search', ''); put(s, [16, 16, 240, 30]);
      return [s, put(d.btn('Alex', () => { open = 'Alex'; w.ctl = draw(); }, 'treeitem'), [16, 60, 240, 44]), ...(open ? [put(d.btn(open, () => {}, 'text', 0), [280, 16, 200, 24]), put(d.btn('Alex: the Zanzibar secret', () => {}, 'text', 0), [280, 80, 360, 40])] : []), box, put(d.btn('Send', () => { if (stuck) return; sent.push(draft); draft = ''; w.ctl = draw(); }), [650, 520, 70, 36])]; };
    const w = d.win('ms-teams.exe', 'Microsoft Teams', []); w.ctl = draw();
    let q = autoAnswer(r.app, true), x = await r.say('message Alex on teams saying Marzipan at noon'); q.off(); assert.deepEqual(sent, ['Marzipan at noon'], JSON.stringify(x)); assert.equal(x.result, 'done'); assert.match(x.text, /^message Alex .*\[…\]$/); assert.ok(x.steps.some((s) => s.on === 'owner')); assert.ok(x.waited >= 0);
    q = autoAnswer(r.app, false); x = await r.say('message Alex on teams saying Hazelnut later'); q.off(); assert.equal(x.result, 'no', JSON.stringify(x)); draft = ''; w.ctl = draw();
    stuck = true; q = autoAnswer(r.app, true); x = await r.say('message Alex on teams saying Pistachio now'); q.off(); assert.ok(x.steps.length, JSON.stringify(x));
    clean(r.kept(), 'Marzipan', 'Hazelnut', 'Pistachio', 'Zanzibar');
  } finally { await r.end(); }
});

test('a poster, a download and a contact: seen, never called slow for the minutes they need, and "stopped" is not "failed"', { timeout: 240_000 }, async () => {
  const r = await rig(new FakePaint(true)); try {
    let x = await r.say('make a poster in paint: THE LAST MARZIPAN'); assert.equal(x.result, 'done', JSON.stringify(x)); assert.equal(x.way, 'recipe'); assert.equal(x.text, 'make a poster in paint: […]'); assert.ok(x.ms > 3000 && !x.slow, JSON.stringify([x.ms, x.slow])); assert.ok(x.apps.some((a) => /paint/.test(a)) && x.steps.length);
    setTimeout(() => { (r.d as FakePaint).escEsc(); }, 2500); x = await r.say('make a doomsday poster in paint called Hazelnut'); assert.equal(x.result, 'stopped', JSON.stringify(x));
    x = await r.say('download 2 pictures of a burning sky'); assert.equal(x.result, 'done', JSON.stringify(x)); assert.equal(x.text, 'download 2 pictures of a burning sky'); assert.ok(x.steps.some((s) => s.on === 'tool'));
    x = await r.say('download a video from youtube'); assert.equal(x.result, 'refused', JSON.stringify(x));
    r.plan.script([{ toolCalls: [{ name: 'find_tools', args: { query: 'save a contact' } }] }, { toolCalls: [{ name: 'save_contact', args: { name: 'Priya', phone: '+91 98765 43210', email: 'priya@pistachio.in', quote: 'Priya is +91 98765 43210, priya@pistachio.in' } }] }, { text: 'Saved Priya, +91 98765 43210.' }]); x = await r.say('Save this contact please: Priya is +91 98765 43210, priya@pistachio.in'); assert.equal(x.way, 'chat'); assert.equal(x.result, 'done', JSON.stringify(x)); assert.ok(x.steps.some((s) => s.on === 'tool' && s.ok), JSON.stringify(x));
    clean(r.kept(), 'MARZIPAN', 'Hazelnut', '98765', 'pistachio');
  } finally { await r.end(); }
});

test('Stop in the middle of a download is "stopped"', async () => {
  const r = await rig(new FakeDesk(), 'slow'); try { setTimeout(() => { r.s.send({ type: 'chat.send', conversationId: 'other', text: 'stop' }); }, 1500); const x = await r.say('download 2 pictures of a burning sky'); assert.equal(x.result, 'stopped', JSON.stringify(x)); } finally { await r.end(); }
});
