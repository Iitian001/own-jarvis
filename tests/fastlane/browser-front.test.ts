/** Found on the laptop, 26 Dec 2026: a browser that runs already takes an opened address as a new tab, and Windows leaves its window where it is, behind another one or minimised. "open youtube" then ended with "no browser window came to the front". Jarvis now fetches the window that got the tab, and says what happened when it cannot. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hostOf } from '../../server/fastlane/names.ts';
import type { FakeDesk } from '../screen/fake-desk.ts';
import { FakeBrowser, youtube, type Clip } from '../screen/practice.ts';
import { run, type Rig } from '../screen/web-rig.ts';

const CLIPS: Clip[] = [{ title: 'Kesariya', id: 'realreal001' }, { title: 'Kesariya cover', id: 'realreal002' }];
const tube = (r: Rig, b = r.b): void => { b.sites = () => ({ name: 'kesariya - YouTube', draw: youtube(r.d, CLIPS, () => b.tab) }); };
/** The owner works in another program, and Windows lets nothing come forward by itself. */
const busy = (d: FakeDesk): void => { d.shy = true; d.win('notepad.exe', 'a - Notepad', [d.edit('Text editor')]); };
const raised = (d: FakeDesk): string[] => d.log.filter((l) => /^front /.test(l)), watched = (d: FakeDesk): string[] => d.log.filter((l) => /^watch/.test(l));
/** Says one sentence and notes when this window came to the front, in ms after the sentence began. */
const timed = async (r: Rig, text: string, w: unknown): Promise<{ x: Awaited<ReturnType<Rig['say']>>; front: number; all: number }> => { const t0 = Date.now(); let at = 0; const i = setInterval(() => { if (!at && r.d.front === w) at = Date.now(); }, 5); try { const x = await r.say(text); return { x, front: at ? at - t0 : -1, all: Date.now() - t0 }; } finally { clearInterval(i); } };

test('the browser is open behind another window: its window is fetched after some hundred milliseconds, and the video plays', () => run(async (r) => {
  tube(r); busy(r.d); const { x, front } = await timed(r, 'play kesariya on youtube', r.b.w);
  assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.d.front, r.b.w); assert.deepEqual(watched(r.d), ['watch realreal001']); assert.ok(raised(r.d).length > 0 && raised(r.d).every((l) => l === 'front chrome.exe'), raised(r.d).join()); assert.ok(front >= 0 && front < 1000, `in front after ${front} ms`);
}));

test('the browser is minimised: it is put back and brought forward', () => run(async (r) => {
  tube(r); busy(r.d); r.b.w.min = true; const { x, front } = await timed(r, 'search kesariya on youtube', r.b.w);
  assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.b.w.min, false); assert.equal(r.d.front, r.b.w); assert.equal(hostOf(r.b.tab!.url), 'youtube.com'); assert.ok(front >= 0 && front < 1000, `in front after ${front} ms`);
}));

test('two browsers: the one that got the tab comes forward, the other one is left where it is', () => run(async (r) => {
  const two = new FakeBrowser(r.d, 'msedge.exe', ' - Personal - Microsoft\u200b Edge'); two.add('https://a.example/', 'A'); tube(r); busy(r.d); // Notepad in front, then Edge, which was used last, then Chrome, which is the default browser
  const { x } = await timed(r, 'play kesariya on youtube', r.b.w); assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.d.front, r.b.w); assert.deepEqual(watched(r.d), ['watch realreal001']); assert.ok(!raised(r.d).includes('front msedge.exe'), raised(r.d).join()); assert.equal(two.tab!.url, 'https://a.example/');
}));

test('no title tells which window got the tab: the one used last is tried first, and only the real address counts', () => run(async (r) => {
  const two = new FakeBrowser(r.d, 'msedge.exe', ' - Personal - Microsoft\u200b Edge'); two.add('https://evil.example/', 'kesariya - YouTube'); r.b.sites = () => ({ name: 'News', draw: youtube(r.d, CLIPS, () => r.b.tab) }); busy(r.d); r.c.pageWaitMs = 8000; // the new tab is called like the one before it; the other browser shows a page that only calls itself YouTube
  const { x, all } = await timed(r, 'search kesariya on youtube', r.b.w); assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.d.front, r.b.w); assert.equal(hostOf(r.b.tab!.url), 'youtube.com'); assert.deepEqual(raised(r.d), ['front msedge.exe', 'front chrome.exe']); assert.ok(all < 4000, `${all} ms`);
}));

test('the laptop itself: a terminal is in front, which Jarvis may not read, and the browser with other tabs is behind it', () => run(async (r) => {
  tube(r); r.d.shy = true; r.d.win('WindowsTerminal.exe', 'node --import tsx tests/windows/screen-live.ts', [r.d.edit('Terminal')]);
  for (const say of ['open youtube', 'play kesariya on youtube']) { const { x, all } = await timed(r, say, r.b.w); assert.ok(x.ok, `${say}: ${JSON.stringify(x)}`); assert.equal(r.d.front, r.b.w, say); assert.ok(all < 1500, `${say}: ${all} ms`); r.d.wins = [r.d.wins.find((w) => w.app === 'WindowsTerminal.exe')!, r.b.w]; }
  assert.deepEqual(watched(r.d), ['watch realreal001']); assert.deepEqual(r.d.effects, []);
}));

test('a browser whose program name is not in the list is known by its own address field', () => run(async (r) => {
  r.d.wins = []; r.d.web = undefined; const u = new FakeBrowser(r.d, 'surfer.exe', ' - Surfer'); u.add('https://news.example/', 'News'); tube(r, u);
  const { x, all } = await timed(r, 'open youtube', u.w); assert.ok(x.ok, JSON.stringify(x)); assert.equal(hostOf(u.tab!.url), 'youtube.com'); assert.doesNotMatch(x.say ?? '', /cannot see/); assert.ok(all < 1400, `${all} ms`);
}));

test('the unknown browser is in front and needs a second for the tab, and a browser we know is open behind it: that one is left where it is', () => run(async (r) => {
  r.d.wins = []; r.d.web = undefined; const u = new FakeBrowser(r.d, 'surfer.exe', ' - Surfer'); u.add('https://news.example/', 'News'); tube(r, u); u.slow = 1300; const k = new FakeBrowser(r.d, 'chrome.exe', ' - Google Chrome'); k.add('https://mail.example/', 'Mail'); r.d.wins = [u.w, k.w]; r.d.shy = true;
  const x = await r.say('search kesariya on youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(raised(r.d), []); assert.equal(r.d.front, u.w); assert.equal(hostOf(u.tab!.url), 'youtube.com'); assert.deepEqual(k.opened, []);
}));

test('the same unknown browser behind another window: it is new since the address was opened, so it is fetched', () => run(async (r) => {
  r.d.wins = []; r.d.web = undefined; busy(r.d); const pad = r.d.front!; r.d.web = { open: (u) => { const b = new FakeBrowser(r.d, 'surfer.exe', ' - Surfer'); b.add(u, 'YouTube'); r.d.wins = [pad, b.w]; }, key: () => false }; // it starts, and Windows opens it behind
  const x = await r.say('open youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.d.front!.app, 'surfer.exe'); assert.deepEqual(raised(r.d), ['front surfer.exe']);
}));

test('a program that only shows a page of that site, without an address field of its own, is not taken for the browser', () => run(async (r) => {
  r.d.wins = []; r.d.web = { open() {}, key: () => false }; r.d.win('WhatsApp.exe', 'WhatsApp', [], { url: 'https://web.whatsapp.com/' });
  const x = await r.say('open whatsapp web'); assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /no browser window/);
}));

test('nothing opens at all: the sentence says so and what the owner can do, and it comes when the wait is over', () => run(async (r) => {
  r.d.wins = []; r.d.web = { open() {}, key: () => false }; busy(r.d); const { x, all } = await timed(r, 'open youtube', undefined);
  assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished: .*youtube\.com.*no browser window/); assert.match(x.say ?? '', /default browser/); assert.match(x.say ?? '', /another desktop/); assert.ok(all < r.c.pageWaitMs + 1200, `${all} ms`);
}));

test('the window in front cannot be read, as in the laptop run that took 16 s: the wait still ends on time', () => run(async (r) => {
  r.d.wins = []; r.d.web = { open() {}, key: () => false }; busy(r.d); r.c.pageWaitMs = 3000; const ask = r.d.ask.bind(r.d); r.d.ask = async (op, m) => { const x = await ask(op, m); return op === 'list' ? { ...x, hwnd: 1 } : x; }; // the list never belongs to the window in front
  const { x, all } = await timed(r, 'search kesariya on youtube', undefined); assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished/); assert.ok(all < 3000 + 1200, `${all} ms`);
}));

test('Windows refuses to bring the browser forward: that is said at once, with what the owner can do', () => run(async (r) => {
  tube(r); busy(r.d); r.d.stuck = true; r.c.pageWaitMs = 8000;
  for (const say of ['search kesariya on youtube', 'play kesariya on youtube', 'open youtube']) { const { x, all } = await timed(r, say, r.b.w); assert.ok(!x.ok, `${say}: ${JSON.stringify(x)}`); assert.match(x.say ?? '', /Windows kept another window in front/, say); assert.match(x.say ?? '', /click your browser/i, say); assert.ok(all < 3000, `${say}: ${all} ms`); }
  assert.deepEqual(watched(r.d), []); assert.equal(r.d.front!.app, 'notepad.exe');
}));

test('a browser window that runs as administrator, or shows Jarvis itself, is never fetched', async () => {
  await run(async (r) => { tube(r); busy(r.d); r.b.w.admin = true; const x = await r.say('play kesariya on youtube'); assert.ok(!x.ok, JSON.stringify(x)); assert.deepEqual(raised(r.d), []); assert.deepEqual(watched(r.d), []); });
  await run(async (r) => { r.jarvis().go(); busy(r.d); r.d.web = { open() {}, key: () => false }; const x = await r.say('search kesariya on youtube'); assert.ok(!x.ok, JSON.stringify(x)); assert.deepEqual(raised(r.d), []); assert.equal(r.d.front!.app, 'notepad.exe'); });
});

test('a browser that needs longer than one look waits is still fetched when its tab is there', () => run(async (r) => {
  tube(r); busy(r.d); r.b.slow = 3000; r.c.pageWaitMs = 9000; const { x, all } = await timed(r, 'play kesariya on youtube', r.b.w);
  assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.d.front, r.b.w); assert.deepEqual(watched(r.d), ['watch realreal001']); assert.ok(all < 7000, `${all} ms`);
}));
