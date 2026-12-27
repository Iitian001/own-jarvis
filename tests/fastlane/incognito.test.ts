/** The owner, 27 Dec 2026: "ask Jarvis for incognito then ask for YouTube and all". What is opened from the private window stays in it; nothing of it lands in the ordinary window with its history. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoAnswer } from '../helpers.ts';
import { type Rig, run } from '../screen/web-rig.ts';

const YT = 'https://www.youtube.com/';
const pages = (r: Rig): void => { r.b.sites = (u) => ({ name: `${new URL(u).searchParams.get('search_query') ?? ''} - ${new URL(u).hostname.split('.').at(-2)}`, draw: (put) => { put('h', 'text', 'What is on this page', [20, 20, 300, 30]); put('l', 'link', 'Something here', [20, 80, 300, 30], { value: u }); } }); };
/** the addresses on show in the window in front */ const front = (r: Rig): string => r.d.front!.url ?? '', wins = (r: Rig): number => r.d.wins.filter((w) => w.app === 'chrome.exe').length;

for (const said of ['open incognito', 'open an incognito window', 'incognito kholo', 'open ingonito mode', 'open chrome in incognito']) test(`"${said}", then YouTube and a search: all in the private window`, () => run(async (r) => {
  pages(r); assert.ok((await r.say('open youtube')).ok); const n = r.b.tabs.length, was = r.b.tabs.map((t) => t.url), w = wins(r); let x = await r.say(said); assert.ok(x.ok, JSON.stringify(x)); assert.equal(wins(r), w + 1);
  x = await r.say('open youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(front(r), YT); x = await r.say('search for doomsday trailer'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(front(r), `${YT}results?search_query=doomsday%20trailer`);
  x = await r.say('open bbc.com'); assert.ok(x.ok, JSON.stringify(x)); assert.match(front(r), /^https:\/\/(www\.)?bbc\.com\/$/);
  assert.equal(r.b.tabs.length, n); assert.deepEqual(r.b.tabs.map((t) => t.url), was, 'the ordinary window is as it was'); assert.equal(r.b.opened.length, 1, 'nothing went to the ordinary window');
}));

test('"open youtube in incognito" is one sentence, and a page that cannot be opened there is not opened elsewhere', async () => {
  await run(async (r) => { pages(r); await r.say('open bbc.com'); const x = await r.say('open youtube in incognito'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(front(r), YT); assert.equal(r.b.opened.length, 1); });
  await run(async (r) => { pages(r); await r.say('open bbc.com'); await r.say('open incognito'); const orig = r.d.do.bind(r.d); r.d.do = async (steps, m) => (steps[0]!.do === 'set' ? { ok: false, done: 0, fail: { err: 'not_found', at: 0 } } : orig(steps, m)); const x = await r.say('open youtube'); assert.ok(!x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /did not open it in your ordinary one/); assert.equal(r.b.opened.length, 1); });
});

test('only the owner opens a private window, and only by saying so', () => run(async (r) => {
  pages(r); await r.say('open bbc.com'); const w = wins(r), q = autoAnswer(r.app, false), go = r.ctx.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'read me this page' }), o = await go.exec({ callId: '1', name: 'screen_do', input: { steps: [{ do: 'keys', chord: 'ctrl+shift+n' }] } }).catch((e: unknown) => String(e)); q.off(); assert.equal(q.length, 1, 'it is asked'); assert.equal(wins(r), w, JSON.stringify(o));
}));
