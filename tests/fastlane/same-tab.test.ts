/** The owner, 27 Dec 2026: "first time when you open YouTube and again gave command to run doomsday trailer then 2 tab of YouTube open … that don't look good". A search on the site in front goes on in its tab. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Rig, run } from '../screen/web-rig.ts';

const YT = 'https://www.youtube.com/', name = (u: string): string => { const q = new URL(u).searchParams.get('search_query') ?? new URL(u).searchParams.get('q'); return `${q ? `${q} - ` : ''}${new URL(u).hostname.split('.').at(-2)}`; };
const pages = (r: Rig): void => { r.b.sites = (u) => ({ name: name(u), draw: (put) => { put('h', 'text', 'What is on this page', [20, 20, 300, 30]); put('l', 'link', 'Something here', [20, 80, 300, 30], { value: u }); } }); };
const tabs = (r: Rig, h: string): string[] => r.b.tabs.map((t) => t.url).filter((u) => u.includes(h));

test('"open youtube", then "search for doomsday trailer": one YouTube tab', () => run(async (r) => {
  pages(r); assert.ok((await r.say('open youtube')).ok); const n = r.b.tabs.length, x = await r.say('search for doomsday trailer'); assert.ok(x.ok, JSON.stringify(x));
  assert.deepEqual(tabs(r, 'youtube'), [`${YT}results?search_query=doomsday%20trailer`]); assert.equal(r.b.tabs.length, n); assert.equal(r.b.opened.length, 1, 'only the first one was opened anew');
  assert.ok((await r.say('search youtube for lofi')).ok); assert.deepEqual(tabs(r, 'youtube'), [`${YT}results?search_query=lofi`]);
}));

test('the browser adds the end of an address it knows: the asked-for one is opened, not that one', () => run(async (r) => {
  pages(r); await r.say('open youtube'); r.b.completes = `${YT}results?search_query=doomsday+trailer+2026+leaked`; assert.ok((await r.say('search for doomsday trailer')).ok);
  assert.deepEqual(tabs(r, 'youtube'), [`${YT}results?search_query=doomsday%20trailer`]);
}));

test('an empty new tab is used, not left behind', () => run(async (r) => {
  pages(r); await r.say('open youtube'); await r.say('open a new tab'); const n = r.b.tabs.length; assert.ok((await r.say('search youtube for lofi')).ok);
  assert.equal(r.b.tabs.length, n); assert.equal(r.b.tab!.url, `${YT}results?search_query=lofi`); assert.deepEqual(tabs(r, 'youtube').length, 2, 'the owner asked for a new tab: the first one stays');
}));

test('another site in front stays where it is', () => run(async (r) => {
  pages(r); await r.say('open youtube'); assert.ok((await r.say('search wikipedia for black holes')).ok); assert.equal(tabs(r, 'youtube').length, 1); assert.equal(tabs(r, 'wikipedia').length, 1);
}));

test('words the owner wrote on that page are not thrown away: then a new tab', () => run(async (r) => {
  pages(r); r.b.add(`${YT}watch?v=abc`, 'A video - YouTube', (put) => { const c = put('c', 'edit', 'Add a comment…', [20, 300, 400, 40]); c.value ??= ''; if (!c.value) c.value = 'my half written comment'; }); const n = r.b.tabs.length;
  assert.ok((await r.say('search youtube for lofi')).ok); assert.equal(r.b.tabs.length, n + 1); assert.ok(tabs(r, 'youtube').includes(`${YT}watch?v=abc`));
}));

test('a look-alike address is another site, and an address field that cannot be used means a new tab', async () => {
  await run(async (r) => { pages(r); r.b.add('https://www.youtube.com.evil.example/', 'YouTube'); assert.ok((await r.say('search youtube for lofi')).ok); assert.equal(tabs(r, 'evil.example').length, 1); assert.equal(tabs(r, 'https://www.youtube.com/').length, 1); });
  await run(async (r) => { pages(r); await r.say('open youtube'); r.b.deaf = true; assert.ok((await r.say('search for lofi')).ok); assert.ok(tabs(r, 'youtube').includes(`${YT}results?search_query=lofi`)); assert.ok(!r.b.tabs.some((t) => /lofi/.test(t.name) && !/search_query=lofi$/.test(t.url))); });
});

test('two searches in one sentence keep both results', () => run(async (r) => {
  pages(r); assert.ok((await r.say('search youtube for cats and search youtube for dogs')).handled); assert.deepEqual(tabs(r, 'youtube').sort(), [`${YT}results?search_query=cats`, `${YT}results?search_query=dogs`]);
}));
