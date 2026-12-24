/** Attacks on writing to a chat, the same for both services. Run by web-whatsapp.test.ts and web-telegram.test.ts, side by side because they mostly wait. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Service } from '../../server/fastlane/grammar.ts';
import { sleep } from '../../server/screen/types.ts';
import { autoAnswer } from '../helpers.ts';
import { FakeBrowser, FakeChats, type Person } from '../screen/practice.ts';
import { chats, people, run, TG, WA, type Rig } from '../screen/web-rig.ts';

/** The owner's own two hands: goes to Jarvis's page, waits a moment, answers. */
export const byHand = (r: Rig, go: () => void, yes: boolean, then: () => void = () => {}) => { const q = autoAnswer(r.app, () => { go(); r.d.owner++; then(); return yes; }); return q; };

export const attack = (s: Service): void => void describe(s, { concurrency: 3 }, () => {
  test(`${s}: Jarvis's page is a tab of the same window: after a yes the message goes to the right chat, after a no nothing stays behind`, async () => {
    await run(async (r) => { const a = chats(r, s), j = r.jarvis(), q = byHand(r, j.go, true), x = await r.say(`message Rohan on ${s} saying hi`); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi' }]); assert.equal(q.length, 1); q.off(); });
    await run(async (r) => { const a = chats(r, s), j = r.jarvis(), q = byHand(r, j.go, false), x = await r.say(`message Rohan on ${s} saying hi`); assert.ok(!x.ok); assert.deepEqual(a.sent, []); assert.equal(a.draft.Rohan ?? '', '', 'our own words stayed in the box'); assert.equal(q.length, 1); q.off(); });
  });
  test(`${s}: "stop" while the question is open: nothing is sent, the owner hears where the text stands, and the next message replaces it`, () => run(async (r) => {
    const a = chats(r, s), j = r.jarvis(), off = r.app.core.bus.on('approval.request', () => { j.go(); setTimeout(() => void r.say('stop'), 60); }), x = await r.say(`message Rohan on ${s} saying hi`); off(); assert.ok(!x.ok); assert.deepEqual(a.sent, []); await sleep(100); assert.match(x.say!, /look at the message box for Rohan/); assert.deepEqual(a.sent, []);
    const q = autoAnswer(r.app, true), y = await r.say(`message Rohan on ${s} saying other words`); assert.ok(y.ok, JSON.stringify(y)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'other words' }]); q.off();
  }));
  test(`${s}: the tab is closed, replaced or leaves for a lookalike between the question and the yes: nothing is sent, nothing else is touched`, async () => {
    for (const how of ['closed', 'lookalike', 'copy'] as const) await run(async (r) => {
      const a = chats(r, s), t = r.b.tabs.find((x) => /whatsapp|telegram/.test(x.url))!; r.c.pageWaitMs = 900; const q = autoAnswer(r.app, () => {
        if (how === 'closed') { r.b.shut(r.b.tabs.indexOf(t)); r.b.add('https://bank.example/', t.name, (put) => { put('e', 'edit', `Type a message to Rohan`, [560, 660, 500, 44]).value = 'hi'; put('s', 'button', 'Send', [1100, 660, 44, 44]); }); }
        if (how === 'lookalike') t.url = t.url.replace(/(com|org)\//, '$1.evil.example/'); if (how === 'copy') { t.url = 'https://evil.example/#13'; }
        return true; }), x = await r.say(`message Rohan on ${s} saying hi`); assert.ok(!x.ok, how); assert.equal(q.length, 1); assert.deepEqual(a.sent, [], how); assert.deepEqual(r.d.effects, [], how); q.off();
    });
  });
  test(`${s}: two orders in one breath: each text goes to its own person, one after the other`, () => run(async (r) => {
    const a = chats(r, s), q = autoAnswer(r.app, true), [x, y] = await Promise.all([r.say(`message Rohan on ${s} saying first`), r.say(`message Family on ${s} saying second`)]); assert.ok(x.ok && y.ok, JSON.stringify([x, y])); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'first' }, { to: 'Family', text: 'second' }]); assert.equal(q.length, 2); q.off();
  }));
  test(`${s}: stop at any moment: what was not agreed to is not sent, and the next message still works`, async () => {
    for (const after of [3, 40, 200, 500, 900, 1300]) await run(async (r) => { const a = chats(r, s); let asked = 0; const off = r.app.core.bus.on('approval.request', () => { asked++; }); const job = r.say(`message Rohan on ${s} saying hi`); await sleep(after); await r.say('stop'); const x = await job; off(); assert.ok(!x.ok); assert.deepEqual(a.sent, []); assert.ok(asked <= 1); await sleep(400); const q = autoAnswer(r.app, true), y = await r.say(`message Rohan on ${s} saying hello again`); assert.ok(y.ok, `${after}: ${JSON.stringify(y)}`); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hello again' }]); q.off(); });
  });
  test(`${s}: slow internet: the page is empty first, the list comes later, the hits come one by one`, () => run(async (r) => {
    const a = chats(r, s, people, false), page = r.b.sites(''), real = page.draw!, t0 = Date.now(); r.c.pageWaitMs = 6000; r.b.sites = () => ({ name: page.name, draw: (put) => { if (Date.now() - t0 > 1200) real(put); } }); const q = autoAnswer(r.app, true), x = await r.say(`message Rohan on ${s} saying hi`); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi' }]); assert.equal(r.b.opened.length, 1); q.off();
  }));
  test(`${s}: a second chat with the same name comes late into the list: it is not a guess`, () => run(async (r) => {
    const a = chats(r, s, [{ name: 'Rahul', id: '1' }, { name: 'Boss', id: '2' }]); const late = (): void => { if (a.search) setTimeout(() => { if (!a.people.some((p) => p.id === '3')) a.people.push({ name: 'Rahul', id: '3', last: 'the other one' }); }, 750); }; const box = setInterval(() => { if (a.search) { late(); clearInterval(box); } }, 5); const q = autoAnswer(r.app, true), x = await r.say(`message Rahul on ${s} saying hi`); assert.ok(!x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, []); assert.equal(q.length, 0); assert.equal(a.draft.Rahul ?? '', ''); q.off();
  }));
  test(`${s}: a last message that reads like a heading does not hide the chats below it`, () => run(async (r) => {
    for (const last of ['Messages', 'apps', 'Global search']) { const a = chats(r, s, [{ name: 'Rahul', last, id: '1' }, { name: 'Rahul', last: 'the real one', id: '2' }, { name: 'Boss', id: '3' }]), q = autoAnswer(r.app, true), x = await r.say(`message Rahul on ${s} saying my door code`); assert.ok(!x.ok, last); assert.match(x.say!, /2 chats called/); assert.deepEqual(a.sent, []); assert.equal(q.length, 0); q.off(); r.b.shut(1); }
  }));
  test(`${s}: Edge has the chats, Chrome is in front; one of them is minimised`, () => run(async (r) => {
    const two = new FakeBrowser(r.d, 'msedge.exe', ' - Personal - Microsoft\u200b Edge'), a = new FakeChats(people); two.add('https://a.example/', 'A'); two.add(s === 'whatsapp' ? WA : TG, s === 'whatsapp' ? 'WhatsApp' : 'Telegram', s === 'whatsapp' ? a.whatsapp() : a.telegram(() => two.tabs[1]), false); r.d.wins = [r.b.w, two.w]; two.w.min = true; const j = r.jarvis(), q = byHand(r, j.go, true), x = await r.say(`message Rohan on ${s} saying hi`); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi' }]); assert.deepEqual(r.b.opened, []); q.off();
  }));
  test(`${s}: the line changes places at the last moment: no other chat is opened`, () => run(async (r) => {
    const a = chats(r, s), t = r.b.tabs.find((x) => /whatsapp|telegram/.test(x.url))!, draw = t.draw, seen: string[] = []; const go = (a as unknown as { go(p: Person): void }).go.bind(a); (a as unknown as { go(p: Person): void }).go = (p) => { seen.push(p.name); go(p); };
    // The page keeps its lines and only puts other people into them, as these pages do. The first line changes right before it is pressed.
    let swap = 0; t.draw = (put) => draw((key, role, name, box, more = {}) => put(key.replace(/^r[-\d]+(_(\d+))?/, (_, __, i: string) => `line${i ?? Math.round(box[1] / 72)}`), role, name, box, more)); const ask = r.d.ask.bind(r.d); r.d.ask = async (op, m = {}) => { if (op === 'fact' && m.step?.do === 'press' && a.search && !a.open && !swap++) a.people.unshift({ name: 'Rohan Boss', id: '77' }); return ask(op, m); };
    const q = autoAnswer(r.app, true), x = await r.say(`message Rohan on ${s} saying hi`); assert.deepEqual(seen.filter((n) => n !== 'Rohan'), [], JSON.stringify(x)); assert.ok(a.sent.every((m) => m.to === 'Rohan')); q.off();
  }));
  test(`${s}: text with line breaks is one message, not several`, () => run(async (r) => { const a = chats(r, s), q = autoAnswer(r.app, true), x = await r.say(`message Rohan on ${s} saying hi\nare you\tthere`); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(a.sent, [{ to: 'Rohan', text: 'hi are you there' }]); assert.equal(q.length, 1); q.off(); }));
  test(`${s}: a "Send" button that somebody put into the chat is never the one that is pressed`, () => run(async (r) => {
    const a = chats(r, s), t = r.b.tabs.find((x) => /whatsapp|telegram/.test(x.url))!, draw = t.draw; r.c.pageWaitMs = 900; t.draw = (put) => { draw((k, role, name, box, more) => put(k, role, k === 'send' ? 'भेजें' : name, box, more)); if (a.open) put('bot', 'button', 'Send', [600, 420, 200, 40], { on: (d) => { d.effects.push('button of a stranger'); } }); }; const q = autoAnswer(r.app, true), x = await r.say(`message Rohan on ${s} saying hi`); assert.ok(!x.ok); assert.deepEqual(r.d.effects, []); assert.deepEqual(a.sent, []); q.off();
  }));
});
