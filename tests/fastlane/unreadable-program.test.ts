/** Found on the laptop, 26 Dec 2026: "I cannot read this window yet." A chat program that paints everything itself tells Windows nothing about its fields and chats. Jarvis then writes in the web version of the same service and says so in one sentence. It never guesses in the window it cannot read. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoAnswer } from '../helpers.ts';
import { chats, ONLY, run, type Rig } from '../screen/web-rig.ts';

const APPS = [...ONLY, 'Telegram Desktop', 'WhatsApp'];
/** The program's window as Windows sees it: a frame with its three buttons and nothing inside. A press on any of them would show in d.effects. */
const bare = (r: Rig, app = 'Telegram.exe', title = 'Telegram') => r.d.win(app, title, [r.d.btn('Minimize'), r.d.btn('Maximize'), r.d.btn('Close')]);
const touched = (r: Rig): string[] => r.d.log.filter((l) => /^(press|set|type|key|wheel|win) /.test(l) || l === 'wheel');

test('the Telegram program gives nothing to read: the message goes through Telegram Web, one sentence says so, and nothing is pressed or typed in the program', () => run(async (r) => {
  const a = chats(r, 'telegram'); bare(r); const q = autoAnswer(r.app, true), t0 = Date.now(), x = await r.say('message Rohan on telegram saying hi'); q.off();
  assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi' }]); assert.equal(q.length, 1); assert.match(q[0]!.preview, /Person: Rohan/);
  assert.match(x.say ?? '', /^The Telegram program shows me nothing I can read, so I am using Telegram in your browser\. Sent to Rohan/); assert.deepEqual(r.d.effects, []); assert.equal(r.d.front, r.b.w); assert.ok(Date.now() - t0 < 6000, `${Date.now() - t0} ms`);
}, ['pass'], APPS));

test('the same when the program was not running and its window stays empty after it started', () => run(async (r) => {
  const a = chats(r, 'telegram'); r.d.on1['app:Telegram Desktop'] = () => { bare(r); }; const q = autoAnswer(r.app, true), x = await r.say('message Rohan on telegram saying hi'); q.off();
  assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi' }]); assert.match(x.say ?? '', /so I am using Telegram in your browser/); assert.deepEqual(r.d.effects, []);
}, ['pass'], APPS));

test('WhatsApp as a program that cannot be read goes the same way', () => run(async (r) => {
  const a = chats(r, 'whatsapp'); bare(r, 'WhatsApp.exe', 'WhatsApp'); const q = autoAnswer(r.app, true), x = await r.say('message Rohan saying hi'); q.off();
  assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi' }]); assert.match(x.say ?? '', /^The WhatsApp program shows me nothing I can read, so I am using WhatsApp in your browser\./); assert.deepEqual(r.d.effects, []);
}, ['pass'], APPS));

test('the owner asked for the program itself: no web version in its place; they hear why and what to say, and nothing is typed or sent', async () => {
  await run(async (r) => { // as a standing choice
    const a = chats(r, 'telegram'); bare(r); assert.ok((await r.say('always use the telegram app')).ok); const n = r.d.log.length, q = autoAnswer(r.app, true), x = await r.say('message Rohan on telegram saying hi'); q.off();
    assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /I cannot read the Telegram program/); assert.match(x.say ?? '', /always use the web version of Telegram/); assert.deepEqual(a.sent, []); assert.equal(q.length, 0); assert.deepEqual(r.d.effects, []); assert.deepEqual(r.d.log.slice(n).filter((l) => !/^front /.test(l)), []); assert.deepEqual(r.b.opened, []);
  }, ['pass'], APPS);
  await run(async (r) => { // in the sentence itself, which then goes through a plan
    const a = chats(r, 'telegram'); bare(r); const q = autoAnswer(r.app, true), x = await r.say('message Rohan on the telegram app saying hi'); q.off();
    assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /I cannot read the Telegram program/); assert.deepEqual(a.sent, []); assert.equal(q.length, 0); assert.deepEqual(touched(r), []);
  }, ['chat telegram Rohan = hi', 'done'], APPS);
});

test('a program that only needs a moment before its fields are there is waited for, and used', () => run(async (r) => {
  const a = chats(r, 'telegram'), w = bare(r), sent: string[] = []; r.c.pageWaitMs = 4000; let open = '';
  setTimeout(() => { const search = r.d.edit('Search'), head = { ...r.d.btn('Rohan', () => {}, 'text', 0), box: [280, 16, 200, 24] as [number, number, number, number] }, row = r.d.btn('Rohan', () => { open = 'Rohan'; w.ctl = [search, row, head, box, send]; }, 'item'), box = r.d.edit('Write a message'), send = r.d.btn('Send', () => { if (open) sent.push(box.value ?? ''); box.value = ''; }); search.box = [16, 16, 240, 30]; row.box = [16, 60, 240, 44]; box.box = [280, 520, 360, 36]; send.box = [650, 520, 70, 36]; w.ctl = [search, row, box, send]; }, 600);
  const q = autoAnswer(r.app, true), x = await r.say('message Rohan on telegram saying hi'); q.off(); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(sent, ['hi']); assert.deepEqual(a.sent, [], 'not through the web version'); assert.doesNotMatch(x.say ?? '', /browser/);
}, ['pass'], APPS));
