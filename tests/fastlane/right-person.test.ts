/** A message goes only to the chat with exactly this name, and Send is pressed once, whatever the helper answers. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Look } from '../../shared/index.ts';
import { defineModule } from '../../server/core/module.ts';
import { openChat, sameChat } from '../../server/fastlane/maps.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import type { Msg } from '../../server/screen/hands.ts';
import { screenModule } from '../../server/screen/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk, type Ctl } from '../screen/fake-desk.ts';

async function rig(apps: string[]) {
  const d = new FakeDesk(); d.apps = apps.map((name) => ({ name, target: 'app:' + name }));
  const app = await testApp([screenModule({ hands: () => d }), defineModule({ id: 'b', register(c) { c.services.provide('brain', { warm() {}, async *stream() { yield { type: 'end', reason: 'done' }; } } as never); } }), fastlane]);
  const ctl = controlOf(app.ctx.services)!; await ctl.start(); await ctl.desktop.apps(); ctl.pageWaitMs = 900;
  app.ctx.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  return { d, app, say: (text: string) => app.ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal }) };
}
/** `stuck`: pressing Send sends, but the box keeps its text. `deaf`: a row does not open its chat. */
function chat(d: FakeDesk, start: string, people: string[], o: { stuck?: boolean; deaf?: boolean } = {}) {
  const sent: { to: string; text: string }[] = []; let open = start, draft = '', q = ''; const n = { presses: 0 };
  const draw = (): Ctl[] => {
    const s = d.edit('Search', q); s.box = [16, 16, 240, 30]; s.onSet = () => { q = s.value ?? ''; w.ctl = draw(); };
    const rows = people.filter((p) => !q || p.toLowerCase().includes(q.toLowerCase())).map((p, i) => { const r = d.btn(p, () => { if (!o.deaf) open = p; w.ctl = draw(); }, 'row'); r.box = [16, 60 + i * 48, 240, 44]; return r; });
    const h = d.btn(open, () => {}, 'text', 0); h.box = [280, 16, 200, 24]; const b = d.edit('Type a message', draft); b.box = [280, 520, 360, 36]; b.onSet = () => { draft = b.value ?? ''; };
    const send = d.btn('Send', () => { n.presses++; if (!draft) return; sent.push({ to: open, text: draft }); if (!o.stuck) { draft = ''; w.ctl = draw(); } }); send.box = [650, 520, 70, 36]; return [s, ...rows, ...(open ? [h] : []), b, send];
  };
  const w = d.win('WhatsApp.exe', 'WhatsApp', []); w.ctl = draw(); return { sent, n };
}
/** The helper does the step, but its answer is this. */
const answers = (d: FakeDesk, when: () => boolean, reply: Msg): void => { const real = d.do.bind(d); let once = false; d.do = async (s, m) => { const r = await real(s, m); if (!once && when()) { once = true; return reply; } return r; }; };

test('a longer name is another person; a status after the name is not part of it', () => {
  for (const [line, ok] of [['Rahul', true], ['Rahul ❤️', true], ['Rahul, online', true], ['Rahul typing…', true], ['Rahul last seen today at 14:02', true], ['Rahul last seen recently', true], ['Rahul Sharma', false], ['Rahul Online', false], ['Rahul Friday Football', false], ['Rahul typing club', false], ['Rahul last seen by Priya', false], ['Rahul Today', false], ['Rahulji', false]] as const) assert.equal(sameChat(line, 'Rahul'), ok, line);
});
test('in a group, the name of whoever wrote is not the open chat', () => {
  const c = (ref: string, role: string, name: string, box: [number, number, number, number]) => ({ ref, role, name, box }), l: Look = { epoch: 1, at: 0, lane: 'desktop', app: 'WhatsApp.exe', title: 'WhatsApp', controls: [c('1', 'edit', 'Search', [16, 16, 240, 30]), c('2', 'row', 'Rahul', [16, 60, 240, 44]), c('3', 'text', 'Cricket', [280, 16, 200, 24]), c('4', 'text', 'Rahul', [290, 90, 100, 18]), c('5', 'edit', 'Type a message', [280, 520, 360, 36])] };
  assert.equal(openChat('whatsapp', l, 'Rahul'), false); assert.equal(openChat('whatsapp', l, 'Cricket'), true);
});
test('"Rahul Sharma" is open and Rahul is meant: the right chat is opened, and when that fails nothing is sent', async () => {
  for (const deaf of [false, true]) { const r = await rig(['WhatsApp']); try {
    const a = chat(r.d, 'Rahul Sharma', ['Rahul', 'Rahul Sharma'], { deaf }), q = autoAnswer(r.app, true), x = await r.say('message Rahul saying hi'); q.off();
    if (deaf) { assert.ok(x.handled && !x.ok); assert.match(x.say ?? '', /not the one with Rahul/); assert.deepEqual(a.sent, []); assert.equal(q.length, 0); } else { assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rahul', text: 'hi' }]); }
  } finally { await r.app.close(); } }
});
test('Send was pressed and the helper gives an error: never a second press; an empty box means sent, otherwise it says it cannot see', async () => {
  for (const reply of [{ ok: false, done: 0, fail: { err: 'unchanged', at: 0 } }, { err: 'timeout' }, { err: 'helper_gone' }, { ok: false, done: 0, fail: { err: 'changed', at: 0 } }] as Msg[]) for (const stuck of [false, true]) {
    const r = await rig(['WhatsApp']); try {
      const a = chat(r.d, '', ['Rohan'], { stuck }), what = JSON.stringify([reply, stuck]); answers(r.d, () => a.n.presses > 0, reply);
      const q = autoAnswer(r.app, true), x = await r.say('message Rohan saying hi'); q.off();
      assert.equal(a.n.presses, 1, what); assert.equal(q.length, 1, what); assert.ok(x.handled); assert.equal(x.ok, !stuck, what + JSON.stringify(x));
      if (stuck) { assert.match(x.say ?? '', /I pressed Send, but cannot see whether it went; please check/); assert.equal(r.d.front!.ctl.find((c) => c.name === 'Type a message')?.value, 'hi', 'the box stays as it is'); } else assert.match(x.say ?? '', /Sent to Rohan/);
    } finally { await r.app.close(); }
  }
});
test('"click Send" with a yes: no clear answer never leads to a new plan that presses again', async () => {
  const r = await rig(['Notepad']); try {
    let n = 0; r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text', 'hi'), r.d.btn('Send', () => { n++; })]); answers(r.d, () => n > 0, { ok: false, done: 0, fail: { err: 'unchanged', at: 0 } });
    const q = autoAnswer(r.app, true), x = await r.say('click Send'); q.off(); assert.equal(n, 1); assert.equal(q.length, 1); assert.ok(x.handled && !x.ok); assert.match(x.say ?? '', /I pressed "Send", but cannot see/);
  } finally { await r.app.close(); }
});
