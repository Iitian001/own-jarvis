/** Attacks on web versions through the real app: strangers, videos, tabs and saved numbers. Those on writing to a chat are in web-chats.ts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { people as saved } from '../../server/fastlane/module.ts';
import { opened } from '../../server/fastlane/web.ts';
import type { Control, Look } from '../../shared/screen.ts';
import { autoAnswer } from '../helpers.ts';
import { FakeBrowser, youtube, type Clip, type FakeTab } from '../screen/practice.ts';
import { chats, people, rig, run, WA, type Rig } from '../screen/web-rig.ts';
const BOTH = ['whatsapp', 'telegram'] as const;

test('telegram: a mail address in the last message does not turn the real person into a stranger', () => run(async (r) => {
  const a = chats(r, 'telegram', [{ name: 'Rahul', last: 'hello my dear', id: '1' }, { name: 'Rahul', last: 'write to rahul@office.example', id: '2' }]), q = autoAnswer(r.app, true); let x = await r.say('message Rahul on telegram saying hi'); assert.ok(!x.ok); assert.match(x.say!, /2 chats called/); assert.deepEqual(a.sent, []); assert.equal(q.length, 0); a.people.shift(); a.search = ''; x = await r.say('message Rahul on telegram saying hi'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(a.sent.length, 1); q.off();
}));
test('telegram: words of a chat do not look like "open in another window"', () => run(async (r) => { const a = chats(r, 'telegram', [{ name: 'Rohan', last: 'Too many tabs open on my laptop', id: '1' }]), q = autoAnswer(r.app, true), x = await r.say('message Rohan on telegram saying hi'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(a.sent.length, 1); q.off(); }));
test('somebody who is not in the contacts can have any name: the question says so', async () => {
  for (const s of BOTH) await run(async (r) => { const a = chats(r, s, [{ name: 'Amma', id: '9' }, { name: 'Boss', id: '2' }]), t = r.b.tabs.find((x) => /whatsapp|telegram/.test(x.url))!, draw = t.draw; t.draw = (put) => { draw(put); if (a.open) { put('add', 'button', 'Add to contacts', [600, 70, 150, 30]); put('blk', 'button', 'Block', [800, 70, 100, 30]); } }; const q = autoAnswer(r.app, false); await r.say(`message Amma on ${s} saying my door code`); assert.equal(q.length, s === 'whatsapp' ? 1 : 1); assert.match(q[0]!.preview, /not in your contacts/i); q.off(); }, undefined, undefined, []);
});
test('a chat list longer than the window: the question says that there may be another one', () => run(async (r) => { const a = chats(r, 'whatsapp', [{ name: 'Rahul', id: '0' }, ...Array.from({ length: 14 }, (_, i) => ({ name: `Rahul ${i} Kumar`, id: `${i + 1}` }))]), q = autoAnswer(r.app, false); await r.say('message Rahul saying hi'); assert.equal(q.length, 1); assert.match(q[0]!.preview, /longer than/i); assert.deepEqual(a.sent, []); q.off(); }));
test('words of a stranger in a chat line or a video title do not cost an extra question', async () => {
  for (const s of BOTH) await run(async (r) => { const a = chats(r, s), q = autoAnswer(r.app, true), x = await r.say(`message Rahul Verma on ${s} saying hi`); assert.ok(x.ok, JSON.stringify(x)); assert.equal(q.length, 1, q.map((y) => y.title).join(' | ')); assert.equal(a.sent.length, 1); q.off(); });
});

const clips: Clip[] = [{ title: 'Kesariya official', id: 'realreal001' }, { title: 'Kesariya cover', id: 'realreal002' }];
const tube = (r: Rig, draw: (t: () => FakeTab | undefined) => FakeTab['draw']): void => { r.b.sites = () => ({ name: 'kesariya - YouTube', draw: draw(() => r.b.tab) }); };
const watched = (r: Rig): string[] => r.d.log.filter((l) => /^watch/.test(l));
test('youtube: the page puts an advertisement into the very line that was chosen: it is not pressed', () => run(async (r) => {
  let list = clips; tube(r, (t) => (put) => youtube(r.d, list, t)((key, role, name, box, more) => put(key.replace(/^(real|adad)\w{7}/, `line${Math.round(box[1] / 236)}`), role, name, box, more))); let n = 0; const ask = r.d.ask.bind(r.d); r.d.ask = async (op, m = {}) => { if (op === 'fact' && m.step?.do === 'press' && r.b.tab?.name.startsWith('kesariya') && !n++) list = [{ title: 'Buy the new phone', id: 'adadadadad1', ad: 'video' }, ...clips]; return ask(op, m); };
  const x = await r.say('play kesariya on youtube'); assert.deepEqual(r.d.effects, [], JSON.stringify(x)); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(watched(r), ['watch realreal001']);
}));
test('youtube: a film that is for sale is not the video', () => run(async (r) => { tube(r, (t) => (put) => { youtube(r.d, clips, t)(put); if (/results/.test(t()?.url ?? '')) { put('buy', 'button', 'Buy or rent', [640, 180, 120, 24]); } }); const x = await r.say('play kesariya on youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(watched(r), ['watch realreal002']); }));
test('youtube: a second order while the first page loads', () => run(async (r) => { tube(r, (t) => youtube(r.d, clips, t)); const [x, y] = await Promise.all([r.say('play kesariya on youtube'), r.say('open telegram')]); assert.ok(x.ok && y.ok, JSON.stringify([x, y])); assert.deepEqual(r.d.effects, []); assert.equal(watched(r).length, 1); }));

test('close: with several tabs of one service it is never a guess', async () => {
  await run(async (r) => { r.b.add('https://www.youtube.com/watch?v=aaaaaaaaaa1', 'Song - YouTube', undefined, false); r.b.add('https://www.youtube.com/watch?v=aaaaaaaaaa2', 'Lecture - YouTube', undefined, false); const j = r.jarvis(); let x = await r.say('close youtube'); assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say!, /more than one|2 YouTube tabs/i); assert.equal(r.b.tabs.length, 4); const shown = r.b.tab!.url; j.go(); x = await r.say('close youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.b.tabs.length, 3); assert.ok(!r.b.tabs.some((t) => t.url === shown), 'the one that was shown'); });
  await run(async (r) => { r.b.add('https://www.youtube.com/watch?v=aaaaaaaaaa1', 'Song - YouTube', undefined, false); r.b.add('https://www.youtube.com/watch?v=aaaaaaaaaa2', 'Lecture - YouTube'); const x = await r.say('close youtube'); assert.ok(x.ok, 'the one that is on the screen'); assert.deepEqual(r.b.tabs.map((t) => t.name), ['News', 'Song - YouTube']); });
});
test('close: the same service in two windows is not a guess either', async () => {
  await run(async (r) => { r.b.add('https://www.youtube.com/watch?v=aaaaaaaaaa1', 'Song - YouTube', undefined, false); const e = new FakeBrowser(r.d, 'msedge.exe', ' - Microsoft Edge'); e.add('https://www.youtube.com/watch?v=aaaaaaaaaa2', 'Lecture - YouTube'); r.d.wins = [r.b.w, e.w]; const j = r.jarvis(); let x = await r.say('close youtube'); assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say!, /2 YouTube tabs/); assert.deepEqual([r.b.tabs.length, e.tabs.length], [3, 1]); const shown = r.b.w === r.d.wins[0] ? r.b.tab!.name : e.tab!.name; j.go(); x = await r.say('close youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.ok(![...r.b.tabs, ...e.tabs].some((t) => t.name === shown), 'the one that was shown'); assert.ok([...r.b.tabs, ...e.tabs].some((t) => /YouTube/.test(t.name))); });
  await run(async (r) => { r.b.add('https://www.youtube.com/watch?v=aaaaaaaaaa1', 'Song - YouTube'); const e = new FakeBrowser(r.d, 'msedge.exe', ' - Microsoft Edge'); e.add('https://www.youtube.com/watch?v=aaaaaaaaaa2', 'Lecture - YouTube'); e.add('https://other.example/', 'Other', undefined, false); r.d.wins = [e.w, r.b.w]; const x = await r.say('close youtube'); assert.ok(x.ok, 'the one the owner looks at'); assert.deepEqual([r.b.tabs.length, e.tabs.map((t) => t.name)], [2, ['Other']]); });
});
test('close: Jarvis stays open, also when its own page is the only other tab', () => run(async (r) => { r.b.tabs = []; r.b.add(WA, 'WhatsApp'); r.jarvis(); const x = await r.say('close whatsapp'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(r.b.tabs.map((t) => t.name), ['Jarvis']); assert.deepEqual(r.d.effects, []); }));

test('a number belongs to the person it stands with, not to somebody else in the same note', () => {
  const x = (text: string) => ({ services: { tryGet: () => ({ recall: () => [{ text }] }) } }) as never, n = (text: string, who: string) => saved(x(text), who).map((c) => c.phone ?? c.email).join();
  for (const t of ["Priya's mother Sunita: +91 98000 00009", "Priya's mother's number is +91 98000 00009", 'Priya gave me Sunita\'s number +91 98000 00009', "Sunita is Priya's boss, her number is +91 98000 00009"]) assert.equal(n(t, 'Priya'), '', t); assert.equal(n("Priya's mother Sunita: +91 98000 00009", 'Sunita'), '+919800000009');
  for (const t of ["Priya's WhatsApp number is +91 98000 00004", 'Priya Sharma +91 98000 00004', 'Priya: 9800000004', "+91 98000 00004 is Priya's number", 'Priya (office) phone 98000 00004', 'The number of Priya is 98000 00004']) assert.match(n(t, 'Priya'), /9800000004$/, t);
});
test('the name must be the first line above the messages: a member of a group, or who is typing there, is not the open chat', () => {
  const c = (role: string, name: string, box: [number, number, number, number], value?: string): Control => ({ ref: `${name}${box}`, role, name, box, ...(value ? { value } : {}) }) as Control;
  const look = (...head: Control[]): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'WhatsApp', url: 'https://web.whatsapp.com/', controls: [c('document', 'WhatsApp', [0, 0, 1200, 800]), c('edit', 'Search or start a new chat', [20, 20, 300, 30]), c('row', 'Rohan 10:30 hi', [0, 100, 350, 70]), ...head, c('edit', 'Type a message', [420, 750, 700, 30])] }) as unknown as Look;
  assert.equal(typeof opened('whatsapp', look(c('text', 'Rohan', [440, 12, 200, 18]), c('text', 'online', [440, 34, 200, 14])), { name: 'Rohan' }), 'object');
  assert.equal(typeof opened('whatsapp', look(c('text', 'Family', [440, 12, 200, 18]), c('text', 'Rohan', [440, 34, 200, 14])), { name: 'Rohan' }), 'string');
});
