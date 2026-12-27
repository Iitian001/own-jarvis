/** One spoken sentence after another: each step depends on what the step before left on the screen. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runWebTasks, webTasks } from '../../server/fastlane/web-tasks.ts';
import { counted, videos } from '../../server/fastlane/web.ts';
import { autoAnswer, tempDir } from '../helpers.ts';
import type { Ctl } from '../screen/fake-desk.ts';
import { youtube, type Clip } from '../screen/practice.ts';
import { run, type Rig } from '../screen/web-rig.ts';

const CLIPS: Clip[] = [{ title: 'Buy tickets now', id: 'adadadadad2', ad: 'video' }, { title: 'Doomsday trailer one', id: 'realreal001' }, { title: 'Doomsday trailer two', id: 'realreal002' }];
const title = (u: string): string => { const q = new URL(u).searchParams.get('search_query'); return q ? `${q} - YouTube` : 'YouTube'; };
const tube = (r: Rig): void => { r.b.sites = (u) => ({ name: title(u), draw: youtube(r.d, CLIPS, () => r.b.tab, 20) }); };
const watched = (r: Rig): string[] => r.d.log.filter((l) => /^watch/.test(l));
/** What "go back" does in a real browser: the results are there again. */
const back = (r: Rig, url: string): void => { r.b.tab!.url = url; r.b.tab!.name = title(url); };

test('open YouTube, search, scroll, play the first, back, play the second, search again, close the tab', () => run(async (r) => {
  tube(r); const ok = async (s: string): Promise<string> => { const x = await r.say(s); assert.ok(x.handled && x.ok, `${s}: ${JSON.stringify(x)}`); return x.say ?? ''; };
  await ok('open youtube'); await ok('search for doomsday trailer'); const results = r.b.tab!.url; assert.match(results, /search_query=doomsday%20trailer/);
  await ok('scroll down'); await ok('go to the top'); assert.match(await ok('play the first video'), /Doomsday trailer one/); assert.deepEqual(watched(r), ['watch realreal001'], 'the advertisement above it does not count');
  back(r, results); assert.match(await ok('open the second one'), /Doomsday trailer two/); assert.deepEqual(watched(r), ['watch realreal001', 'watch realreal002']);
  back(r, results); await ok('scroll down'); await ok('search for storm sounds instead'); assert.match(r.b.tab!.url, /search_query=storm%20sounds$/);
  assert.equal(r.b.tabs.filter((t) => /youtube/.test(t.url)).length, 1, 'all of it in one YouTube tab'); r.b.add('https://www.youtube.com/watch?v=ownvideo001', 'Of the owner - YouTube', undefined, false); const n = r.b.tabs.length, front = r.b.tab!; // the owner has one more
  await ok('close the tab'); assert.equal(r.b.tabs.length, n - 1, 'one tab, not more'); assert.ok(!r.b.tabs.includes(front), 'the one in front'); assert.equal(r.asks.length, 0, 'no model was needed'); assert.deepEqual(r.d.effects, []);
}));
test('"the first video" is never a search for these words, and a video that is not there is not guessed', () => run(async (r) => {
  tube(r); await r.say('open youtube'); await r.say('search for doomsday trailer'); const n = r.b.opened.length, x = await r.say('play the fifth video'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /only see 2 videos/); assert.equal(r.b.opened.length, n); assert.deepEqual(watched(r), []);
}));
test('in another window or on another site these words start nothing', () => run(async (r) => {
  tube(r); await r.say('open youtube'); await r.say('search for doomsday trailer'); const n = r.b.opened.length; r.b.add('https://shop.example/', 'Shop', undefined, true); const before = r.b.opened.length; assert.equal(before, n);
  for (const s of ['play the first video', 'search for storm sounds', 'close the tab']) { const x = await r.say(s); assert.ok(!(x.handled && x.ok), `${s}: ${JSON.stringify(x)}`); } assert.equal(r.b.opened.length, n); assert.deepEqual(watched(r), []); assert.ok(r.b.tabs.some((t) => /shop/.test(t.url)));
}));
test('Hinglish: the first one, the second one', () => run(async (r) => {
  tube(r); await r.say('youtube kholo'); await r.say('search for doomsday trailer'); const x = await r.say('doosra wala chalao'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(watched(r), ['watch realreal002']);
}));
test('a sentence with a web job and another job works as before the web queue', async () => {
  await run(async (r) => { tube(r); const x = await r.say('play doomsday trailer on youtube and open notepad'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(watched(r), ['watch realreal001']); assert.equal(r.d.front!.app, 'notepad.exe'); assert.equal(r.asks.length, 0); });
  await run(async (r) => { tube(r); const x = await r.say('open youtube and play lofi and turn the volume up'); assert.ok(x.ok, JSON.stringify(x)); assert.ok(r.b.opened.length && !r.b.opened.some((u) => /volume/i.test(u)), 'the rest never ends up in the search'); assert.equal(r.asks.length, 0); }); // several orders in one breath are done one after the other (orders.ts)
});
test('words that belong to the next order do not end up in a search', () => {
  for (const s of ['open youtube play lofi and mute', 'open youtube play lofi and lower the volume', 'open youtube play lofi and remind me at 5']) assert.deepEqual(webTasks(s), [], s);
  assert.deepEqual(webTasks('open youtube play rock and roll'), [{ kind: 'youtube', query: 'rock and roll', play: true }]);
});
test('the chain is over after another conversation, a chat question, or when the words name another place', async () => {
  const { followUp, nthVideo } = await import('../../server/fastlane/web-tasks.ts');
  for (const s of ['search for invoice in my documents', 'search for jazz on spotify', 'play it', 'play the next one', 'play that one', 'play lofi and send it', 'never play this', 'open notepad']) assert.equal(followUp(s), undefined, s);
  assert.deepEqual(followUp('search for old songs in hindi'), { kind: 'youtube', query: 'old songs in hindi', play: false });
  for (const [s, n] of [['play the first video', 1], ['open the 3rd result', 3], ['click on the second one', 2], ['play video number 4', 4], ['pehla wala chalao', 1], ['teesra video chalao', 3], ['play the first noel', undefined], ['play first aid kit', undefined], ['open the constructor one', undefined], ['play the wrong one', undefined]] as const) assert.equal(nthVideo(s), n, s);
});
test('the places of the real results page (seen on 26 Dec 2026): the box at the right is not counted, and does not hide a "Sponsored"', () => {
  const v = (id: string, x: number, y: number, w: number) => ({ ref: id, role: 'link', name: `Video ${id}`, value: `https://www.youtube.com/watch?v=${id}&pp=x`, box: [x, y, w, 48] }), look = (dy: number, more: object[] = [], url = 'https://www.youtube.com/results?search_query=x') => ({ url, controls: [{ ref: 'd', role: 'document', name: '', box: [0, 0, 1400, 850] }, { ref: 's', role: 'edit', name: 'Search', box: [400, 8, 500, 40] },
    ...[v('sidebox0001', 1007, 128, 370), v('sidebox0002', 1127, 432, 233), v('sidebox0003', 1127, 528, 233), v('mainlist001', 616, 112, 288), v('mainlist002', 616, 382, 288), v('mainlist003', 616, 700, 288)].map((c) => ({ ...c, box: [c.box[0], c.box[1]! - dy, c.box[2], c.box[3]] })), ...more] }) as never, ids = (l: never) => counted(l).map((x) => x.id);
  assert.deepEqual(ids(look(0)), ['mainlist001', 'mainlist002', 'mainlist003']); assert.deepEqual(ids(look(372)), ['mainlist003'], 'scrolled: the one behind the bar at the top is gone'); assert.deepEqual(ids(look(800)), [], 'nothing is taken from the box instead');
  const ad = [{ ref: 'ad', role: 'text', name: 'Sponsored', box: [616, 180, 80, 18] }]; assert.ok(!videos(look(0, ad)).some((x) => x.id === 'mainlist001')); assert.deepEqual(ids(look(0, ad)), ['mainlist002', 'mainlist003']);
  const grid = { url: 'https://www.youtube.com/', controls: [{ ref: 'd', role: 'document', name: '', box: [0, 0, 1400, 850] }, v('gridrow2aaa', 260, 610, 300), v('gridrow1bbb', 640, 298, 300), v('gridrow1aaa', 260, 302, 300)] } as never; assert.deepEqual(ids(grid), ['gridrow1aaa', 'gridrow1bbb', 'gridrow2aaa']);
});
test('the real results page of 26 Dec 2026: an advertisement above and one below, each with a link of its own, do not take the videos between them away', () => {
  // The places and the kinds of names are as Chromium gave them; the words and the video numbers are made up. The first advertisement has a "Watch" link that looks like a video, and its "Buy now" ends 16 pixels above the first real one.
  const w = (ref: string, role: string, name: string, box: number[], value = '') => ({ ref, role, name, box, ...(value ? { value } : {}) }), yt = (id: string) => `https://www.youtube.com/watch?v=${id}&pp=x`, away = 'https://www.googleadservices.com/pagead/aclk?sa=L&ai=x', page = (over: Record<string, object | undefined> = {}, dy = 0) => ({ url: 'https://www.youtube.com/results?search_query=doomsday+trailer', controls: [
    w('d', 'document', 'doomsday trailer', [4, 87, 1152, 809]), w('s', 'combo', 'Search', [282, 103, 470, 24]), w('box1', 'link', 'Play trailer', [732, 287, 385, 216]), w('box2', 'link', 'Storm City 2026 film', [748, 215, 370, 56], 'https://www.youtube.com/watch?v=boxvideo_01'), w('box3', 'link', 'Storm City | In Cinemas 18 December', [868, 519, 233, 44], yt('sidevideo-1')),
    ...Object.entries({ menuA: w('menuA', 'button', 'My Ad Centre', [662, 209, 40, 40]), titleA: w('titleA', 'link', 'A small town will change the way you see the sea. Get tickets for The Lighthouse.', [412, 217, 225, 73], away), moreA: w('moreA', 'link', '#TheLighthouse now playing only in cinemas.', [412, 273, 208, 32], away), byA: w('byA', 'text', 'Sponsored', [444, 320, 58, 14]), watchA: w('watchA', 'link', 'Watch', [412, 351, 94, 40], 'https://www.youtube.com/watch?v=adwatch0001'), buyA: w('buyA', 'link', 'Buy now', [518, 351, 94, 40], away),
      one: w('one', 'link', 'Storm City | Final Trailer | In Cinemas 18 December 3 minutes, 16 seconds', [404, 407, 240, 52], yt('realfirst01')), menu1: w('menu1', 'button', 'Action menu', [652, 396, 40, 40]), two: w('two', 'link', 'Storm City | Official Trailer | In Cinemas 18 December 2 minutes, 26 seconds', [404, 677, 240, 52], yt('realsecond2')), menu2: w('menu2', 'button', 'Action menu', [652, 666, 40, 40]),
      menuB: w('menuB', 'button', 'My Ad Centre', [662, 877, 40, 40]), titleB: w('titleB', 'link', 'A fast red car.', [412, 885, 151, 21], away), ...over }).flatMap(([, c]) => (c ? [{ ...c, box: [(c as { box: number[] }).box[0], (c as { box: number[] }).box[1]! - dy, ...(c as { box: number[] }).box.slice(2)] }] : []))] }) as never, ids = (l: never) => counted(l).map((x) => x.id);
  assert.deepEqual(ids(page()), ['realfirst01', 'realsecond2']); assert.equal(counted(page())[0]!.title, 'Storm City | Final Trailer | In Cinemas 18 December', 'the length is not part of the title'); assert.match(counted(page())[0]!.is.name, /16 seconds$/, 'but it is part of what is pressed'); assert.deepEqual(ids(page({}, 330)), ['realsecond2'], 'scrolled a little: the first one is behind the bar');
  // The same page a little later: the edge of the screen cuts the title of the lower advertisement off (its middle is outside), but not its menu button. The video above has a menu button of its own, so that one is not its.
  const cut = { two: w('two', 'link', 'Storm City | Official Trailer | In Cinemas 18 December 2 minutes, 26 seconds', [404, 670, 240, 52], yt('realsecond2')), menu2: w('menu2', 'button', 'Action menu', [652, 659, 40, 40]), menuB: w('menuB', 'button', 'My Ad Centre', [662, 869, 40, 40]), titleB: w('titleB', 'link', 'Never miss a call with the new lamp on the back of this telephone.', [412, 877, 225, 73], away) };
  assert.deepEqual(ids(page(cut)), ['realfirst01', 'realsecond2']); assert.deepEqual(ids(page({ ...cut, menu2: undefined })), ['realfirst01'], 'without a menu button of its own nobody knows whose that one is');
  assert.deepEqual(ids(page({ ...cut, menu2: w('menu2', 'button', 'My Ad Centre', [652, 659, 40, 40]) })), ['realfirst01'], 'its own menu button says that it is an advertisement');
  // The big box at the right can show a video that is in the list too. It is the same video at two places, and in the list it counts there.
  const boxed = (at: 'one' | 'two') => page({ [at]: w(at, 'link', 'Storm City | In Cinemas 18 December 1 minute', [404, at === 'one' ? 407 : 677, 240, 52], yt('boxvideo_01')) });
  assert.deepEqual(counted(boxed('two')).map((x) => [x.ref, x.id]), [['one', 'realfirst01'], ['two', 'boxvideo_01']]); assert.deepEqual(counted(boxed('one')).map((x) => [x.ref, x.id]), [['one', 'boxvideo_01'], ['two', 'realsecond2']], 'the first one is not left out');
  // The picture, the title and the marked moments of one video are one tile, however far down the moments stand.
  const parts = { pic: w('pic', 'link', '3:16', [100, 407, 288, 162], yt('realfirst01')), moment: w('moment', 'link', 'The first moment', [404, 590, 200, 20], `${yt('realfirst01')}&t=42s`) }; assert.deepEqual(counted(page(parts)).map((x) => [x.ref, x.id]), [['one', 'realfirst01'], ['two', 'realsecond2']]);
  assert.deepEqual(ids(page({ ...parts, by1: w('by1', 'text', 'Sponsored', [404, 611, 58, 14]) })), ['realsecond2'], 'a word under the moments still belongs to the video above');
  // Whatever marks a video itself still takes it away.
  assert.deepEqual(ids(page({ by1: w('by1', 'text', 'Sponsored', [404, 510, 58, 14]) })), ['realsecond2']); assert.deepEqual(ids(page({ menu2: w('menu2', 'button', 'My Ad Centre', [652, 666, 40, 40]) })), ['realfirst01']); assert.deepEqual(ids(page({ visit: w('visit', 'link', 'Visit site', [412, 811, 94, 40], away) })), ['realfirst01']);
  assert.deepEqual(ids(page({ above: w('above', 'text', 'Sponsored', [404, 385, 58, 14]) })), ['realsecond2'], 'a word right above a title can belong to it, so it counts for it'); assert.deepEqual(ids(page({ titleA: undefined, moreA: undefined })), ['realsecond2'], 'nobody knows whose button that is');
});
test('a step that went wrong, or that Jarvis did not know, does not end the chain on YouTube', () => run(async (r) => {
  tube(r); await r.say('open youtube'); await r.say('search for doomsday trailer'); const bad = await r.say('play the fifth video'); assert.ok(bad.handled && !bad.ok); let x = await r.say('search for storm sounds instead'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.match(r.b.tab!.url, /search_query=storm%20sounds$/);
  const y = await r.say('fold the page in half'); assert.ok(!(y.handled && y.ok), JSON.stringify(y)); x = await r.say('search for rain sounds'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.match(r.b.tab!.url, /search_query=rain%20sounds$/);
}));
test('"close the tab" also closes a new, empty one, and never the last one', () => run(async (r) => {
  tube(r); await r.say('open youtube'); assert.ok((await r.say('open a new tab')).ok); const n = r.b.tabs.length; assert.equal(r.b.tab!.url, 'about:newtab'); const x = await r.say('close the tab'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(r.b.tabs.length, n - 1); assert.ok(!r.b.tabs.some((t) => t.url === 'about:newtab')); assert.equal(r.asks.length, 0);
  r.b.tabs.splice(0); r.b.add('about:newtab', 'New Tab'); const y = await r.say('close the tab'); assert.ok(y.handled && !y.ok, JSON.stringify(y)); assert.match(y.say!, /only tab/); assert.equal(r.b.tabs.length, 1); assert.deepEqual(r.d.effects, []);
}));
test('a tab a page has opened for itself and written into has the address about:blank: that is no empty tab', () => run(async (r) => {
  tube(r); await r.say('open youtube'); r.b.add('about:blank', 'Your ticket'); const n = r.b.tabs.length, x = await r.say('close the tab'); assert.ok(!(x.handled && x.ok), JSON.stringify(x)); assert.equal(r.b.tabs.length, n); assert.equal(r.b.tab!.url, 'about:blank');
}));
test('typed on Jarvis\'s own page: "close the tab" means the browser behind it, also for an empty tab', () => run(async (r) => {
  tube(r); await r.say('open youtube'); await r.say('open a new tab'); const own = (): void => { r.d.wins = r.d.wins.filter((w) => w.app !== 'jarvis.exe'); r.d.win('jarvis.exe', 'Jarvis', [r.d.edit('Ask Jarvis anything')]); };
  for (const left of ['https://news.example/,https://www.youtube.com/', 'https://news.example/']) { own(); const x = await r.say('close the tab'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(r.b.tabs.map((t) => t.url).join(), left); } assert.ok(r.d.wins.some((w) => w.app === 'jarvis.exe'));
}));
test('words as the speech engine hears them: "go to the top here", "close the tabby", "open a new tabby"', () => run(async (r) => {
  tube(r); await r.say('open youtube'); for (const s of ['go to the top here', 'go to the bottom of the page', 'open a new tabby', 'close the tabby']) { const x = await r.say(s); assert.ok(x.handled && x.ok, `${s}: ${JSON.stringify(x)}`); } assert.equal(r.asks.length, 0); assert.match(r.b.tab!.url, /youtube/);
}));
test('Hinglish: search, scroll and back in a chain', () => run(async (r) => {
  tube(r); for (const s of ['youtube kholo', 'doomsday trailer search karo', 'neeche scroll karo']) { const x = await r.say(s); assert.ok(x.handled && x.ok, `${s}: ${JSON.stringify(x)}`); } assert.match(r.b.tab!.url, /search_query=doomsday%20trailer$/); r.d.log.length = 0; const x = await r.say('wapas jao'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.ok(r.d.log.some((l) => /alt\+left/.test(l)), r.d.log.join()); assert.equal(r.asks.length, 0);
}));
/** A pretend home folder of the owner, so that no real one is looked at. */
async function atHome(folders: string[], f: (dir: string) => Promise<void>): Promise<void> {
  const keep = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, OneDrive: process.env.OneDrive }, dir = tempDir(); process.env.HOME = dir; process.env.USERPROFILE = dir; delete process.env.OneDrive; for (const x of folders) fs.mkdirSync(path.join(dir, x));
  try { await f(dir); } finally { for (const [k, v] of Object.entries(keep)) if (v === undefined) delete process.env[k]; else process.env[k] = v; fs.rmSync(dir, { recursive: true, force: true }); }
}
test('saving a new document without a Documents folder: said at once, and no window for saving is left open', () => atHome([], () => run(async (r) => {
  r.d.win('notepad.exe', 'Untitled - Notepad', [r.d.edit('Text editor', 'dinner')]); const x = await r.say('save it as my list'); assert.ok(!x.ok, JSON.stringify(x)); assert.ok(!r.d.log.some((l) => /ctrl\+shift\+s|f12/.test(l)), r.d.log.join());
})));
test('in the window for saving, the field for the name has the cursor already: a click there changes nothing, and that is no failure', () => atHome(['Documents'], (dir) => run(async (r) => {
  const d = r.d, w = d.win('notepad.exe', 'Untitled - Notepad', [d.edit('Text editor', 'dinner')]), name: Ctl = { ...d.edit('File name:'), still: true }, key = d.web!.key; let saved = '';
  d.web!.key = (k) => { if (k !== 'ctrl+shift+s') return key(k); d.win('notepad.exe', 'Save as', [name, d.btn('Save', () => { saved = name.value ?? ''; d.wins = d.wins.filter((x) => x.title !== 'Save as'); })], { focus: name.id }); return true; }; void w;
  const yes = autoAnswer(r.app, true); try { const x = await r.say('save it as my list'); assert.ok(x.ok, `${JSON.stringify(x)} ${d.log.join()}`); assert.equal(saved, path.join(dir, 'Documents', 'my list')); } finally { yes.off(); }
  name.value = ''; d.log.length = 0; d.web!.key = (k) => { if (k !== 'ctrl+shift+s') return key(k); d.win('notepad.exe', 'Save as', [name, d.btn('Save')], { focus: 0 }); Object.defineProperty(d.front!, 'focus', { get: () => 0, set() {} }); return true; };
  const y = await r.say('save it as other list'); assert.ok(!y.ok); assert.ok(!d.log.some((l) => /^type/.test(l)), 'the cursor is not in the field, so nothing is typed');
})));
test('heard by voice: a folder that is there and a name he said before win over one that only sounds like it; typed words stay as they are', () => atHome(['Documents', 'Documents/Goa'], (dir) => run(async (r) => {
  const d = r.d, key = d.web!.key, saved: string[] = [], pad = (): void => { d.wins = []; d.win('mspaint.exe', 'Untitled - Paint', []); }, fast = r.app.ctx.services.get('fastlane'), hear = (text: string, source: 'voice' | 'typed' = 'voice') => fast.tryHandle({ text, conversationId: 'c1', source, signal: new AbortController().signal });
  d.web!.key = (k) => { if (k !== 'ctrl+shift+s') return key(k); const name = d.edit('File name:'), box = d.win('mspaint.exe', 'Save As', [name, d.btn('Save', () => { saved.push(path.basename(name.value ?? '')); d.wins = d.wins.filter((x) => x !== box); })], { class: '#32770' }); return true; };
  const goa = path.join(dir, 'Documents', 'Goa') + path.sep; d.on1[goa] = (x) => { x.win('explorer.exe', 'Goa - File Explorer', []); }; const yes = autoAnswer(r.app, true); try {
    pad(); let x = await hear('save it as go a trip'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(saved.at(-1), 'go a trip', 'nobody spoke of Goa yet');
    await hear('fold the ticket to Goa in half'); pad(); x = await hear('save it as go a trip'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(saved.at(-1), 'Goa trip'); assert.match(x.handled ? x.say ?? '' : '', /Goa trip/, 'he hears which name it became');
    pad(); x = await hear('save it as go a trip', 'typed'); assert.equal(saved.at(-1), 'go a trip', 'typed is typed');
    x = await hear('open the goer folder', 'typed'); assert.ok(!(x.handled && x.ok), JSON.stringify(x)); x = await hear('open the goer folder'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.ok(d.log.some((l) => l.includes(goa)), d.log.join());
  } finally { yes.off(); }
})));
test('the window for saving writes a name of its own a moment after it opened: the name is read back and written once more before Save is pressed', () => atHome(['Documents', 'Pictures'], (dir) => run(async (r) => {
  const d = r.d, key = d.web!.key, saved: string[] = []; let late: string[] = []; const pad = (app: string, title: string): void => { d.wins = []; d.win(app, title, [d.edit('Text editor', 'dinner')]); };
  d.web!.key = (k) => { if (k !== 'ctrl+shift+s') return k === 'f12' ? true : key(k); const name = d.edit('File name:'); let left = [...late]; const next = (): void => { const n = left.shift(); if (n) Object.defineProperty(name, 'late', { value: n, configurable: true, enumerable: true, writable: true }); }; next(); const box = d.win(d.front!.app, 'Save As', [name, d.btn('Save', () => { saved.push(name.value ?? ''); d.wins = d.wins.filter((x) => x !== box); })], { class: '#32770' }); const push = d.log.push.bind(d.log); d.log.push = (...x) => { if (String(x[0]).startsWith('type File name')) next(); return push(...x); }; return true; };
  const yes = autoAnswer(r.app, true); try {
    late = ['Untitled.txt']; pad('notepad.exe', 'Untitled - Notepad'); let x = await r.say('save it as my list'); assert.ok(x.ok, `${JSON.stringify(x)} ${d.log.join()}`); assert.deepEqual(saved, [path.join(dir, 'Documents', 'my list')]);
    saved.length = 0; late = Array(9).fill('Untitled.txt'); pad('notepad.exe', 'Untitled - Notepad'); x = await r.say('save it as my list'); assert.ok(!x.ok); assert.match(JSON.stringify(x), /name/i); assert.deepEqual(saved, [], 'a wrong name is never saved');
    // Windows may show the path with its own slashes only. That is the same place.
    saved.length = 0; late = []; const plain = d.edit.bind(d); d.edit = (n, v) => { const c = plain(n, v); if (n === 'File name:') { let held = ''; Object.defineProperty(c, 'value', { configurable: true, enumerable: true, get: () => held.replaceAll('/', '\\'), set: (y: string) => { held = y; } }); } return c; }; pad('notepad.exe', 'Untitled - Notepad'); x = await r.say('save it as my list'); d.edit = plain; assert.ok(x.ok, `${JSON.stringify(x)} ${d.log.join()}`); assert.equal(saved.length, 1);
    saved.length = 0; late = []; pad('mspaint.exe', 'Untitled - Paint'); x = await r.say('save it as house'); assert.ok(x.ok, `${JSON.stringify(x)} ${d.log.join()}`); assert.equal(saved.length, 1, 'Paint opens this window with Ctrl+Shift+S');
  } finally { yes.off(); }
})));
test('"search for ..." belongs to the site that was just opened, and only as long as it is the one in front', () => run(async (r) => {
  r.b.sites = (u) => ({ name: /wikipedia/.test(u) ? 'Wikipedia' : /github/.test(u) ? 'GitHub' : 'News' }); const at = (): string => r.b.tab!.url, fine = async (t: string): Promise<void> => { const x = await r.say(t); assert.ok(x.handled && x.ok, `${t}: ${JSON.stringify(x)}`); };
  await fine('open wikipedia'); await fine('search for black holes'); assert.equal(at(), 'https://en.wikipedia.org/w/index.php?search=black%20holes'); await fine('scroll down'); await fine('search for white dwarfs instead'); assert.match(at(), /wikipedia\.org.*search=white%20dwarfs$/);
  await fine('open github'); await fine('search for skydive'); assert.match(at(), /^https:\/\/github\.com\/search\?q=skydive/); assert.equal(r.asks.length, 0);
  r.b.add('https://news.example/today', 'News'); const n = r.b.tabs.length, x = await r.say('search for rain'); assert.ok(!(x.handled && x.ok), 'another page is in front now'); assert.equal(r.b.tabs.length, n);
  await fine('open wikipedia'); for (const s of ['play black holes', 'search for black holes on github and buy one', "don't search for black holes"]) { const y = await r.say(s); assert.ok(!/wikipedia.*search=/.test(r.b.tabs.slice(n).map((t) => t.url).join()), `${s}: ${JSON.stringify(y)}`); }
}));
test('without a site that Jarvis opened a moment ago, "search for ..." is no command for the page in front', () => run(async (r) => {
  r.b.add('https://en.wikipedia.org/', 'Wikipedia'); const n = r.b.tabs.length, x = await r.say('search for black holes'); assert.ok(!(x.handled && x.ok), JSON.stringify(x)); assert.equal(r.b.tabs.length, n);
}));
test('one job is answered without a number; several are counted', async () => {
  const told = async (n: number): Promise<string[]> => { const out: string[] = []; await runWebTasks(Array.from({ length: n }, () => ({ kind: 'site' as const, id: 'youtube' })), new AbortController().signal, async () => 'Opened.', (l) => out.push(l)); return out; };
  assert.deepEqual(await told(1), ['Opened.']); assert.deepEqual(await told(2), ['1. Opened.', '2. Opened.']);
});
test('a wall in front of the video is told in plain words, in American and in British English, and the chain goes on', () => run(async (r) => {
  let wall = ''; r.b.sites = (u) => { const go = youtube(r.d, CLIPS, () => r.b.tab, 20); return { name: title(u), draw: (put) => { if (/watch/.test(r.b.tab?.url ?? '')) put('w', 'text', wall, [100, 200, 400, 30]); else go(put); } }; };
  for (const w of ["Sign in to confirm you\u2019re not a bot", "Sign in to confirm that you're not a bot", 'Sign in to confirm your age', 'Sign in to confirm that you are not a bot']) {
    wall = w; await r.say('open youtube'); await r.say('search for doomsday trailer'); const url = r.b.tab!.url, x = await r.say('play the first video'); assert.ok(!x.ok, w); assert.match(x.say!, /YouTube wants you to sign in before it plays\. Sign in there yourself/, w); assert.ok(!/^Playing/.test(x.say!));
    back(r, url); const y = await r.say('search for storm sounds instead'); assert.ok(y.ok, JSON.stringify(y));
  }
}));
test('the wall of the video before, still there for a moment, is not told of the next one that plays', () => run(async (r) => {
  let until = 0; r.b.sites = (u) => { const go = youtube(r.d, CLIPS, () => r.b.tab, 20); return { name: title(u), draw: (put) => { if (!/watch/.test(r.b.tab?.url ?? '')) { until = 0; go(put); return; } until ||= Date.now() + 450; if (Date.now() < until) put('w', 'text', "Sign in to confirm that you're not a bot", [100, 200, 400, 30]); else go(put); } }; };
  await r.say('open youtube'); await r.say('search for doomsday trailer'); const x = await r.say('open the second one'); assert.ok(x.ok, JSON.stringify(x)); assert.match(x.say!, /^Playing "Doomsday trailer two"/);
}));
test('two tasks in one sentence: a wall in front of the video does not take the second task away, and both are told', () => run(async (r) => {
  let wall = true; r.b.sites = (u) => { const go = youtube(r.d, CLIPS, () => r.b.tab, 20); return { name: title(u), draw: (put) => { if (wall && /watch/.test(r.b.tab?.url ?? '')) put('w', 'text', "Sign in to confirm that you're not a bot", [100, 200, 400, 30]); else go(put); } }; };
  const x = await r.say('play storm sounds on youtube and open notepad'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /YouTube wants you to sign in/); assert.match(x.say!, /The rest is done\.$/); assert.equal(r.d.front!.app, 'notepad.exe'); assert.equal(watched(r).length, 1);
  wall = false; const y = await r.say('play storm sounds on youtube and open notepad'); assert.ok(y.ok, JSON.stringify(y)); assert.match(y.say!, /^Playing /);
}));
test('"and open" is often spoken, and heard, as "an open"', () => run(async (r) => {
  tube(r); const x = await r.say('play storm sounds on youtube, an open notepad'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(watched(r).length, 1); assert.equal(r.d.front!.app, 'notepad.exe'); assert.equal(r.asks.length, 0);
  const n = r.d.opened.length; for (const s of ['open an open source page', 'play an open letter on youtube an']) await r.say(s); assert.ok(!r.d.opened.slice(n).some((t) => /source|letter$/.test(t)), r.d.opened.slice(n).join());
}));
/** A results page of which only a part fits on the screen: one turn of the wheel moves it by `step`. Lines of text move with it. */
const long = (r: Rig, clips: Clip[], first: number, gap: number, step = 500): void => { r.b.sites = (u) => ({ name: title(u), draw: (put) => {
  const down = step * r.d.log.filter((l) => l === 'wheel').length, at = r.b.tab?.url ?? '', off = (y: number): boolean => !/watch/.test(at) && (y < 0 || y > 690); if (/results/.test(at)) for (let k = 1; k < 30; k++) { const y = 150 * k - down; if (!off(y)) put(`line${k}`, 'text', `Line ${k} of the page`, [640, y, 200, 18]); }
  youtube(r.d, clips, () => r.b.tab, first - down)((k, role, name, b, more) => { const i = clips.findIndex((c) => k.startsWith(c.id)), y = b[1] + (i > 0 ? gap : 0); return i >= 0 && off(y) ? r.d.btn(name) : put(k, role, name, [b[0], y, b[2], b[3]], more); }); } }); };
test('"open the second one" goes down the page when only the first fits on the screen', () => run(async (r) => {
  const clips: Clip[] = [{ title: 'Doomsday trailer one', id: 'realreal001' }, { title: 'Doomsday trailer two', id: 'realreal002' }, { title: 'Buy tickets now', id: 'adadadadad3', ad: 'video' }, { title: 'Doomsday trailer three', id: 'realreal003' }];
  long(r, clips, 380, 260); await r.say('open youtube'); await r.say('search for doomsday trailer'); const url = r.b.tab!.url; r.d.log.length = 0; let x = await r.say('open the second one'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(watched(r), ['watch realreal002']); assert.deepEqual(r.d.effects, []);
  back(r, url); r.d.log.length = 0; x = await r.say('play the third video'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(watched(r), ['watch realreal003'], 'counted on from the ones before, without the advertisement');
  back(r, url); r.d.log.length = 0; x = await r.say('play the fifth video'); assert.ok(!x.ok); assert.match(x.say!, /only see 3 videos/); assert.deepEqual(watched(r), []);
  back(r, url); r.d.log.length = 0; x = await r.say('play the first video'); assert.ok(x.ok); assert.deepEqual(watched(r), ['watch realreal001']); assert.ok(!r.d.log.includes('wheel'), 'the first one is there already');
}));
test('when one turn of the wheel jumps over more than a screen, nobody can say which video is the second: nothing is played', () => run(async (r) => {
  const clips: Clip[] = [1, 2, 3, 4].map((n) => ({ title: `Doomsday trailer ${n}`, id: `realreal00${n}` })), ask = async (step: number) => { long(r, clips, 380, 260, step); await r.say('open youtube'); await r.say('search for doomsday trailer'); r.d.log.length = 0; return r.say('open the second one'); };
  let x = await ask(1200); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /moved too far/); assert.deepEqual(watched(r), [], 'the third one stands there now');
  x = await ask(0); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /only see 1 video /, 'the page is at its end'); assert.deepEqual(watched(r), []);
  x = await ask(500); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(watched(r), ['watch realreal002']);
}));
