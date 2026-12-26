/** One spoken sentence after another: each step depends on what the step before left on the screen. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webTasks } from '../../server/fastlane/web-tasks.ts';
import { counted, videos } from '../../server/fastlane/web.ts';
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
  const n = r.b.tabs.length, front = r.b.tab!; assert.ok(r.b.tabs.filter((t) => /youtube/.test(t.url)).length > 1, 'as in real life, there are more YouTube tabs');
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
  await run(async (r) => { tube(r); const x = await r.say('open youtube and play lofi and turn the volume up'); assert.ok(x.handled && !x.ok); assert.match(x.say!, /one at a time/); assert.equal(r.b.opened.length, 0, 'the rest never ends up in the search'); assert.equal(r.asks.length, 1, 'the planner was asked first'); });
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
