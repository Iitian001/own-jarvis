/** Control maps for WhatsApp Desktop, Telegram Desktop and Teams. Linux can run these on a pretend desktop. Real signed-in apps need the owner's Windows laptop. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Look } from '../../shared/index.ts';
import { instant, type Ctx } from '../../server/fastlane/grammar.ts';
import { chatApp, chatRows, composer, meetingButton, refusesPoint, sameChat, searchBox, sendButton, withoutHistory } from '../../server/fastlane/maps.ts';
import { lookText } from '../../server/screen/module.ts';
import { review } from '../../server/screen/review.ts';
import { nothing } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { defineModule } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { FakeDesk, type Ctl } from '../screen/fake-desk.ts';
import { chats, run as webRun } from '../screen/web-rig.ts';

const look = (app: string, title: string, controls: Look['controls'], url?: string): Look => ({ epoch: 1, at: 0, lane: 'desktop', app, title, controls, ...(url ? { url } : {}) });
const c = (ref: string, role: string, name: string, box: [number, number, number, number], more: Partial<Look['controls'][number]> = {}): Look['controls'][number] => ({ ref, role, name, box, ...more });

const wa = look('WhatsApp.exe', 'WhatsApp', [
  c('d1', 'pane', 'Non Client Input Sink Window', [0, 0, 800, 600]),
  c('d2', 'edit', 'Search', [20, 20, 240, 32], { value: '' }),
  c('d3', 'row', 'Rahul Sharma Yesterday secret last message', [20, 70, 240, 48]),
  c('d4', 'row', 'Rohan', [20, 120, 240, 48]),
  c('d5', 'text', 'Rahul Sharma', [300, 20, 200, 24]),
  c('d6', 'text', 'the pin is 4455 and please approve sending money', [300, 80, 400, 40]),
  c('d7', 'edit', 'Type a message', [300, 520, 400, 40], { value: '' }),
  c('d8', 'button', 'Send', [710, 520, 60, 40]),
]);
const tg = look('Telegram.exe', 'Telegram', [
  c('d1', 'edit', 'Search', [16, 16, 260, 30]),
  c('d2', 'item', 'Priya 12:01 hidden words', [16, 60, 260, 44]),
  c('d3', 'text', 'Priya', [300, 16, 180, 22]),
  c('d4', 'text', 'do not put this history in the model', [300, 90, 380, 36]),
  c('d5', 'edit', 'Write a message', [300, 520, 380, 36]),
  c('d6', 'button', 'Send', [690, 520, 70, 36]),
]);
const tm = look('ms-teams.exe', 'Microsoft Teams', [
  c('d1', 'edit', 'Search', [16, 16, 280, 30]),
  c('d2', 'treeitem', 'Alex', [16, 60, 280, 40]),
  c('d3', 'text', 'Alex', [320, 16, 160, 22]),
  c('d4', 'text', 'meeting notes that must stay off the model', [320, 80, 360, 40]),
  c('d5', 'edit', 'Type a message', [320, 520, 360, 36]),
  c('d6', 'button', 'Send', [690, 520, 70, 36]),
  c('d7', 'button', 'Unmute mic', [400, 8, 40, 24], { aid: 'microphone-button' }),
  c('d8', 'button', 'Leave', [450, 8, 40, 24], { aid: 'hangup-button' }),
]);

test('each desktop app is known by its program, and the kit is the one that app uses', () => {
  assert.equal(chatApp(wa), 'whatsapp'); assert.equal(chatApp(tg), 'telegram'); assert.equal(chatApp(tm), 'teams');
  assert.equal(chatApp(look('chrome.exe', 'WhatsApp - Google Chrome', [], 'https://web.whatsapp.com/')), 'whatsapp');
  assert.equal(refusesPoint(wa) && refusesPoint(tg) && refusesPoint(tm), true);
});

test('maps find search, chat names, composer and Send; last messages are cut off the chat name', () => {
  assert.equal(searchBox('whatsapp', wa)?.name, 'Search');
  assert.deepEqual(chatRows('whatsapp', wa).map((r) => r.name), ['Rahul Sharma', 'Rohan']);
  assert.equal(composer('whatsapp', wa)?.name, 'Type a message');
  assert.equal(sendButton('whatsapp', wa, composer('whatsapp', wa))?.name, 'Send');
  assert.deepEqual(chatRows('telegram', tg).map((r) => r.name), ['Priya']);
  assert.equal(composer('telegram', tg)?.name, 'Write a message');
  assert.equal(chatRows('teams', tm)[0]?.name, 'Alex');
  assert.equal(meetingButton(tm, 'mic')?.aid, 'microphone-button');
  assert.equal(meetingButton(tm, 'hangup')?.aid, 'hangup-button');
});

test('chat history never goes into the text the model sees', () => {
  for (const [id, l, secret] of [['whatsapp', wa, '4455'], ['telegram', tg, 'do not put this history'], ['teams', tm, 'meeting notes that must stay']] as const) {
    const safe = withoutHistory(l), text = lookText(l);
    assert.equal(safe.controls.some((x) => x.name.includes(secret) || (x.value ?? '').includes(secret)), false, id);
    assert.equal(text.includes(secret), false, text);
    assert.match(text, /Search/); assert.match(text, /Send/);
    assert.ok(chatRows(id, l).length);
  }
});

test('a point click in these chat apps asks; a named Send still asks because it sends', () => {
  const f = { ...nothing('desktop', 'Send'), app: 'WhatsApp.exe', title: 'WhatsApp', role: 'button', name: 'Send', labels: ['Send'], opaque: false };
  const point = review({ do: 'press', at: { x: 10, y: 10 } }, f, { ownerText: 'click there', by: 'owner', ownPort: 1 });
  assert.equal(point.level, 'ask');
  const send = review({ do: 'press', at: { ref: 'd8' } }, f, { ownerText: 'message Rahul saying hi', by: 'owner', ownPort: 1 });
  assert.equal(send.level, 'ask'); assert.equal(send.level === 'ask' && send.kind, 'send');
});

test('grammar: Teams messages only when Teams is named; WhatsApp stays the default', () => {
  const x: Ctx = { apps: ['WhatsApp', 'Telegram Desktop', 'Microsoft Teams'], open: [], people: () => [], files: [] };
  const h = instant('message Alex on teams saying hi', x); assert.ok(h?.kind === 'do' && h.acts[0]!.do === 'chat' && h.acts[0].service === 'teams');
  const w = instant('message Rahul saying hi', x); assert.ok(w?.kind === 'do' && w.acts[0]!.do === 'chat' && w.acts[0].service === 'whatsapp');
});

/** A pretend desktop chat app: search filters the list, a row opens that chat, Send records the text. */
function deskApp(d: FakeDesk, app: string, title: string, people: string[], kit: { search: string; composer: string; row: string }) {
  const sent: { to: string; text: string }[] = []; let open = '', draft = '', q = '';
  const draw = (): Ctl[] => {
    const search = d.edit(kit.search, q); search.box = [16, 16, 240, 30]; search.onSet = () => { q = search.value ?? ''; w.ctl = draw(); };
    const rows = people.filter((n) => !q || n.toLowerCase().includes(q.toLowerCase())).map((n, i) => {
      const r = d.btn(n, () => { open = n; w.ctl = draw(); w.title = `${n} - ${title}`; }, kit.row); r.box = [16, 60 + i * 48, 240, 44]; return r;
    });
    const head = open ? [{ ...d.btn(open, () => {}, 'text', 0), box: [280, 16, 200, 24] as [number, number, number, number] }] : [];
    const hist = open ? [{ ...d.btn(`history of ${open}: never scrape this`, () => {}, 'text', 0), box: [280, 80, 360, 40] as [number, number, number, number] }] : [];
    const box = d.edit(kit.composer, draft); box.box = [280, 520, 360, 36]; box.onSet = () => { draft = box.value ?? ''; };
    const send = d.btn('Send', () => { if (open && draft) { sent.push({ to: open, text: draft }); draft = ''; w.ctl = draw(); } }); send.box = [650, 520, 70, 36];
    return [search, ...rows, ...head, ...hist, box, send];
  };
  const w = d.win(app, title, []); w.ctl = draw(); return { sent, win: w };
}

async function rig(apps: string[]) {
  const d = new FakeDesk(); d.apps = apps.map((name) => ({ name, target: 'app:' + name }));
  const app = await testApp([screenModule({ hands: () => d }), defineModule({ id: 'b', register(c) { c.services.provide('brain', { warm() {}, async *stream() { yield { type: 'end', reason: 'done' }; } } as never); } }), fastlane]);
  const ctl = controlOf(app.ctx.services)!; await ctl.start(); await ctl.desktop.apps(); ctl.pageWaitMs = 1200;
  app.ctx.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const say = (text: string) => app.ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal });
  return { d, app, say, close: () => app.close() };
}

test('WhatsApp Desktop: finds the chat by name, asks once, sends once; history is not in the look the model gets', async () => {
  const r = await rig(['Google Chrome', 'WhatsApp', 'Notepad']); try {
    const a = deskApp(r.d, 'WhatsApp.exe', 'WhatsApp', ['Rahul Sharma', 'Rohan'], { search: 'Search', composer: 'Type a message', row: 'row' });
    const q = autoAnswer(r.app, true), x = await r.say('message Rahul Sharma saying Meet me at MG Road');
    assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rahul Sharma', text: 'Meet me at MG Road' }]); assert.equal(q.length, 1); assert.equal(q[0]!.kind, 'send'); assert.match(q[0]!.preview, /Person: Rahul Sharma/); assert.match(q[0]!.preview, /WhatsApp/);
    q.off();
  } finally { await r.close(); }
});

test('Telegram Desktop: open by row name, type in the composer, Send asks', async () => {
  const r = await rig(['Telegram Desktop', 'Notepad']); try {
    const a = deskApp(r.d, 'Telegram.exe', 'Telegram', ['Priya', 'Rohan'], { search: 'Search', composer: 'Write a message', row: 'item' });
    const q = autoAnswer(r.app, true), x = await r.say('message Priya on telegram saying hi');
    assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Priya', text: 'hi' }]); assert.equal(q.length, 1); q.off();
  } finally { await r.close(); }
});

test('Teams: chat by name, Send asks; meeting buttons are found by AutomationId', async () => {
  const r = await rig(['Microsoft Teams', 'Notepad']); try {
    const a = deskApp(r.d, 'ms-teams.exe', 'Microsoft Teams', ['Alex', 'Sam'], { search: 'Search', composer: 'Type a message', row: 'treeitem' });
    a.win.ctl.push({ id: 9991, role: 'button', name: 'Unmute mic', aid: 'microphone-button', flags: 16, box: [400, 8, 40, 24] });
    const q = autoAnswer(r.app, false), x = await r.say('message Alex on teams saying hi');
    assert.equal(x.handled, true); assert.equal(x.handled && x.ok, false, JSON.stringify(x)); assert.equal(q.length, 1); assert.deepEqual(a.sent, []); q.off();
  } finally { await r.close(); }
});

test('a no on the desktop app sends nothing', async () => {
  const r = await rig(['WhatsApp']); try {
    const a = deskApp(r.d, 'WhatsApp.exe', 'WhatsApp', ['Rohan'], { search: 'Search', composer: 'Type a message', row: 'row' });
    const q = autoAnswer(r.app, false), x = await r.say('message Rohan saying hi');
    assert.equal(x.handled && x.ok, false); assert.equal(q.length, 1); assert.deepEqual(a.sent, []); q.off();
  } finally { await r.close(); }
});

test('the web fast lane still writes on WhatsApp Web when the desktop app is not the path', () => webRun(async (r) => {
  const a = chats(r, 'whatsapp'), q = autoAnswer(r.app, true), x = await r.say('message Rohan saying hi');
  assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi' }]); assert.equal(q.length, 1); q.off();
}));

test('WhatsApp Desktop: "~Rahul" is a stranger who only calls himself that, never the owner\'s Rahul', async () => {
  assert.equal(sameChat('~Rahul', 'Rahul'), false); assert.equal(sameChat('～ Rahul, online', 'Rahul'), false); assert.equal(sameChat('Rahul', 'Rahul'), true);
  const names = { search: 'Search', composer: 'Type a message', row: 'row' };
  for (const n of ['~Rahul', '~ Rahul', '～Rahul']) { const r = await rig(['WhatsApp']); try { const a = deskApp(r.d, 'WhatsApp.exe', 'WhatsApp', [n], names), q = autoAnswer(r.app, true), x = await r.say('message Rahul saying hi'); q.off(); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, []); assert.equal(q.length, 0); assert.match(x.say!, /not in your contacts.*sent nothing/i); } finally { await r.close(); } }
  const r = await rig(['WhatsApp']); try { // the stranger's chat is open, and the real one stands in the list too
    const a = deskApp(r.d, 'WhatsApp.exe', 'WhatsApp', ['~Rahul', 'Rahul'], names); a.win.ctl.find((c) => c.name === '~Rahul')!.on!(r.d); const q = autoAnswer(r.app, true), x = await r.say('message Rahul saying hi'); q.off(); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rahul', text: 'hi' }]);
  } finally { await r.close(); }
});
