/** Closing what lies over a page, copying and pasting, dragging, searching on the page, reading a table: words first, then a pretend page and the real gate. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Control, Look } from '../../shared/index.ts';
import { PageHand, type Reach } from '../../server/fastlane/page-hand.ts';
import { calendar, closer, dayText, readTable, same, wordsOf } from '../../server/fastlane/page-more.ts';
import { pageWords } from '../../server/fastlane/page-words.ts';
import type { Step } from '../../server/screen/types.ts';
import { autoAnswer } from '../helpers.ts';
import { run, type Rig } from '../screen/web-rig.ts';

let n = 0; const c = (role: string, name: string, x: number, y: number, w = 100, h = 24, value?: string): Control => ({ ref: `d${++n}`, role, name, box: [x, y, w, h], ...(value ? { value } : {}) });
const look = (...l: Control[]): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Red Lamp - Shop', url: 'https://shop.example/lamp', controls: [{ ref: 'doc', role: 'document', name: 'Shop', box: [0, 90, 1600, 760] }, ...l] });

test('the words', () => {
  const w = (s: string) => { const { do: _, sure: __, ...a } = pageWords(s) ?? ({} as never); return a; };
  for (const s of ['close the cookie banner', 'close the cookies', 'reject the cookies', 'decline all cookies', 'cookies hatao', 'cookie banner band karo']) assert.deepEqual(w(s), { act: 'popup', cookies: true }, s); for (const s of ['close the pop up', 'Close the pop-up.', 'close this popup', 'popup band karo']) assert.deepEqual(w(s), { act: 'popup' }, s); assert.deepEqual(w('accept the cookies'), {});
  for (const s of ['find weather on this page', 'search this page for weather', 'search for weather on this page', 'is page me weather dhundo']) assert.deepEqual(w(s), { act: 'seek', text: 'weather' }, s); assert.deepEqual(w('next match'), { act: 'seek', go: 1 }); assert.deepEqual(w('previous match'), { act: 'seek', go: -1 }); assert.deepEqual(w('search for weather on this site'), { act: 'find', text: 'weather' });
  assert.deepEqual(w('read the table'), { act: 'read' }); assert.deepEqual(w('read the second row'), { act: 'read', nth: 2 }); assert.deepEqual(w('what does the table say about India'), { act: 'read', about: 'India' }); assert.deepEqual(w('table padho'), { act: 'read' }); assert.deepEqual(w('read my mail'), {}); assert.deepEqual(w('book a table'), {});
  for (const s of ['copy the title', 'copy the heading', 'title copy karo', 'copy the title of this page']) assert.deepEqual(w(s), { act: 'copy', what: { name: 'title' } }, s); assert.deepEqual(w('copy the price'), { act: 'copy', what: { name: 'price' } }); assert.deepEqual(w('paste it in the search box'), { act: 'paste', into: { name: 'search', kind: 'field' } }); assert.deepEqual(w('drag the red card onto the basket'), { act: 'drag', what: { name: 'red card' }, to: { name: 'basket' } });
});
test('a window over the page: the button that says no or closes, never one that agrees', () => {
  const text = c('text', 'We use cookies to make this site better', 100, 700, 600, 40), other = c('button', 'Close', 1400, 120);
  const name = (l: Look, cookies = true): string | undefined => closer(l, cookies)?.name;
  assert.equal(name(look(other, text, c('button', 'Accept all', 800, 700), c('button', 'Reject all', 920, 700))), 'Reject all'); assert.equal(name(look(text, c('button', 'Accept additional cookies', 100, 760, 200), c('button', 'Reject additional cookies', 320, 760, 200), c('link', 'View cookies', 540, 760))), 'Reject additional cookies');
  assert.equal(name(look(text, c('button', 'Accept all', 800, 700), c('button', 'Settings', 920, 700))), undefined); assert.equal(name(look(c('button', 'Close account', 300, 300)), false), undefined); assert.equal(name(look(c('text', 'Join our newsletter for a discount', 500, 300, 400, 40), c('button', 'Sign up', 500, 400), c('button', 'No thanks', 700, 400), c('button', '×', 890, 290, 20, 20)), false), '×');
});
test('what is copied: a price, a value beside its name, a result by its number, the address; two different ones are asked about', () => {
  const l = look(c('text', 'Red Lamp', 100, 120, 300, 44), c('text', '₹1,299', 100, 180, 80, 30), c('text', '₹1,999', 200, 185, 60, 18), c('text', 'Weight', 100, 240, 80), c('text', '2 kg', 300, 240, 80), c('text', 'Support: help@shop.example', 100, 280, 300), c('link', 'A lamp for the desk', 100, 400, 200, 24, 'https://shop.example/a'), c('link', 'A lamp for the bed', 100, 440, 200, 24, 'https://shop.example/b'));
  const t = (s: Parameters<typeof wordsOf>[1]): unknown => { const x = wordsOf(l, s); return x && ('text' in x ? x.text : x.many); };
  assert.equal(t({ name: 'price' }), '₹1,299'); assert.equal(t({ name: 'weight' }), '2 kg'); assert.equal(t({ name: 'email address' }), 'help@shop.example'); assert.equal(t({ nth: 2 }), 'A lamp for the bed'); assert.equal(t({ name: 'title' }), 'Red Lamp'); assert.equal(t({ name: 'page address' }), 'https://shop.example/lamp'); assert.equal(t({ name: 'colour' }), undefined);
  const book = { ...look(c('text', 'Books to Scrape', 100, 100, 300, 40), c('text', 'Sharp Objects', 400, 200, 200, 30)), title: 'Sharp Objects | Books to Scrape - Sandbox', url: 'https://books.toscrape.com/x' }; assert.deepEqual(wordsOf(book, { name: 'title' }), { text: 'Sharp Objects' }, 'not the name of the site');
  const two = wordsOf(look(c('text', 'mail a@x.example', 100, 100, 200), c('text', 'mail b@x.example', 100, 140, 200)), { name: 'email' }); assert.deepEqual(two, { many: ['a@x.example', 'b@x.example'] });
});
test('a table: all of it, one line, the line about something, also when it goes on far below the window', () => {
  for (const high of [160, 9000]) {
  const l = look(c('table', 'Cities', 90, 100, 600, high), ...[['City', 'People', 'Area'], ['Delhi', '33 million', '1,483'], ['Mumbai', '21 million', '603']].flatMap((r, i) => r.map((x, j) => c('text', x, 100 + j * 200, 110 + i * 40, 90))));
  assert.equal(readTable(l, { act: 'read' }), `City | People | Area\nDelhi | 33 million | 1,483\nMumbai | 21 million | 603${high > 800 ? '\nThere is more of it further down.' : ''}`); assert.equal(readTable(l, { act: 'read', nth: 2 }), 'Mumbai, People: 21 million, Area: 603'); assert.equal(readTable(l, { act: 'read', about: 'delhi' }), 'Delhi, People: 33 million, Area: 1,483'); assert.throws(() => readTable(l, { act: 'read', about: 'Paris' }), /do not see "Paris"/);
  }
});

test('what was copied stays copied when Windows is late with its print of the clipboard, and is gone when another print comes', async () => {
  const h = (mark: string, until = Date.now() + 60_000) => ({ text: 'x', from: '', until, mark: Promise.resolve(mark) }), now = (m: string) => async () => m;
  assert.equal(await same(h('a'), now('a')), true); assert.equal(await same(h(''), now('a')), true); assert.equal(await same(h('a'), now('')), true); assert.equal(await same(h('a'), now('b')), false); assert.equal(await same(h('a', 0), now('a')), false); assert.equal(await same(undefined, now('a')), false);
});

const A = 'https://shop.example/', B = 'https://notes.example/';
test('copied on one site and pasted on another: the question names the words and the place, a no writes nothing; on the same site it is written at once', { timeout: 30_000 }, () => run(async (r) => {
  const box: Record<string, { value?: string }> = {}; r.b.add(A, 'Shop', (put) => { put('t', 'text', '₹1,299', [40, 80, 100, 40]); box.a = put('q', 'edit', 'Your offer', [40, 200, 300, 30]); });
  const x = await r.say('copy the price'); assert.equal(x.ok, true, x.say); assert.match(x.say!, /₹1,299/); const q0 = autoAnswer(r.app, false); assert.equal((await r.say('paste it in the offer field')).ok, true); q0.off(); assert.equal(q0.length, 0); assert.equal(box.a!.value, '₹1,299');
  r.b.add(B, 'Notes', (put) => { box.b = put('q', 'edit', 'Search notes', [40, 80, 300, 30]); }); const no = autoAnswer(r.app, false), a = await r.say('paste it in the search notes field'); no.off(); assert.equal(a.ok, false); assert.equal(no.length, 1); assert.match(no[0]!.preview, /₹1,299/); assert.ok(!box.b!.value);
  const yes = autoAnswer(r.app, true); assert.equal((await r.say('paste it in the search notes field')).ok, true); yes.off(); assert.equal(box.b!.value, '₹1,299');
}));
test('from a page to a small program: "open Notepad and paste it" does not wait for a page there', { timeout: 30_000 }, () => run(async (r) => {
  r.b.add(A, 'Shop', (put) => { put('t', 'text', '₹1,299', [40, 80, 100, 40]); }); assert.equal((await r.say('copy the price')).ok, true); let pad: ReturnType<Rig['d']['edit']> | undefined; r.d.apps.push({ name: 'Notepad', target: 'app:Notepad' }); const orig = r.d.do.bind(r.d);
  r.d.do = async (steps, m) => { if (steps[0]!.do !== 'open' || pad) return orig(steps, m); pad = r.d.edit('Text editor'); const w = r.d.win('notepad.exe', 'Untitled - Notepad', [pad]); w.focus = pad.id; return { ok: true, done: steps.length }; };
  const yes = autoAnswer(r.app, true), t0 = Date.now(), x = await r.say('open Notepad and paste it'), ms = Date.now() - t0; yes.off(); assert.equal(x.ok, true, x.say); assert.equal(pad?.value, '₹1,299'); assert.ok(ms < 3500, `${ms} ms`);
}));
test('copied by the keys later: what was copied from the page before is not pasted any more', () => run(async (r) => {
  r.b.add(A, 'Shop', (put) => { put('t', 'text', '₹1,299', [40, 80, 100, 40]); put('q', 'edit', 'Your offer', [40, 200, 300, 30]); }); assert.equal((await r.say('copy the price')).ok, true); assert.equal((await r.say('copy it')).ok, true); const q = autoAnswer(r.app, false), a = await r.say('paste it in the offer field'); q.off(); assert.ok(!a.ok);
}));
/** A page the hand works on without the gate, for steps that a pretend desk cannot do. */
const hand = (view: () => Look, step: (s: Step) => void) => { const signal = new AbortController().signal, r: Reach = { look: async () => view(), step: async (s) => step(s), write: async (ref, text) => step({ do: 'type', into: { ref }, text }), mark() {}, signal }, h = new PageHand(async () => ''); return async (text: string) => { const a = await h.wish({ text, conversationId: 'c', source: 'voice', signal }, async () => view(), false); assert.ok(a, `nobody took "${text}"`); return h.run(a, r, 'c'); }; };
test('the banner is closed and gone; one that stays is told; only "accept" is left to the owner', async () => {
  const text = c('text', 'This site uses cookies', 100, 700, 600, 40), no = c('button', 'Reject all', 900, 700), yes = c('button', 'Accept all', 1000, 700); let open = true; const did: string[] = [];
  const say = hand(() => look(...(open ? [text, yes, no] : [])), (s) => { did.push(JSON.stringify(s)); open = false; }); await say('close the cookie banner'); assert.deepEqual(did, [JSON.stringify({ do: 'press', at: { ref: no.ref } })]);
  open = true; await assert.rejects(hand(() => look(text, yes, no), () => {})('close the cookie banner'), /still there/); await assert.rejects(hand(() => look(text, yes), () => assert.fail('nothing is pressed'))('close the cookie banner'), /yours to press/);
});
test('drag: from the middle of one thing to the other; a page on which nothing changes is told', async () => {
  const a = c('text', 'Red card', 100, 200), b = c('text', 'Basket', 600, 400); let moved = false; const did: Step[] = []; const view = () => look(moved ? { ...a, box: [600, 410, 100, 24] } : a, b); await hand(view, (s) => { did.push(s); moved = true; })('drag the red card box onto the basket box'); assert.deepEqual(did, [{ do: 'drag', from: { ref: a.ref }, to: { ref: b.ref }, ms: 400 }]);
  await assert.rejects(hand(() => look(a, b), () => {})('drag the red card onto the basket'), /nothing on the page changed/);
});
test("find on this page: the browser's own field, how many there are, the next one; a field of the page that calls itself Find is not it", async () => {
  const fake = c('edit', 'Find', 100, 200), f = c('edit', 'Find', 1200, 60), did: string[] = []; let open = false, at = 0, all = 3; const view = () => look(fake, ...(open ? [{ ...f, focused: true }, c('text', `${at}/${all}`, 1320, 60, 40), c('button', 'Previous', 1370, 60, 28), c('button', 'Next', 1400, 60, 28)] : []));
  const say = hand(view, (s) => { if (s.do === 'keys' && s.chord === 'ctrl+f') open = true; else if (s.do === 'keys' && s.chord === 'enter') at++; else if (s.do === 'type') { did.push(`${(s.into as { ref: string }).ref} ${s.text}`); at = all ? 1 : 0; } });
  await assert.rejects(say('next match'), /not searching/); assert.equal(await say('find weather on this page'), '1 of 3.'); assert.deepEqual(did, [`${f.ref} weather`]); assert.equal(await say('next match'), '2 of 3.'); all = 0; await assert.rejects(say('find zebra on this page'), /does not stand on this page/);
});
test('a calendar on the page: the next month, a day of this month and not the same number of the month before; one that does not move is told', async () => {
  let m = 0; const days = (first: number): Control[] => Array.from({ length: 42 }, (_, i) => c('button', String(((i - first + 31) % 31) + 1), 100 + (i % 7) * 40, 160 + Math.floor(i / 7) * 30, 36)), grids = [days(3), days(5)], heads = [c('text', 'December 2026', 180, 120), c('text', 'January 2027', 180, 120)], next = c('button', 'Next month', 340, 120, 30), did: string[] = [], view = () => look(heads[m]!, next, c('link', 'Next', 900, 700), ...grids[m]!);
  const say = hand(view, (s) => { const ref = s.do === 'press' && 'ref' in s.at ? s.at.ref : ''; did.push(ref); if (ref === next.ref) m = 1; else grids[m] = grids[m]!.map((x) => (x.ref === ref ? { ...x, state: 'selected' } : x)); });
  await say('next month'); await say('pick the 31st'); const g = grids[1]!; assert.deepEqual(did, [next.ref, g.filter((x) => x.name === '31')[1]!.ref]); assert.equal(calendar(look(c('text', 'May', 100, 100), c('text', '12', 100, 140))), undefined);
  await assert.rejects(hand(() => look(heads[0]!, next, ...grids[0]!), () => {})('next month'), /did not change/);
});
test('a date is written the way the field shows it, and as it was said when nothing tells', () => {
  const now = new Date(2026, 11, 27), t = (name: string, value?: string, text = '20 March 2027'): string => { const f = c('edit', name, 100, 100, 200, 24, value); return dayText(text, f, look(f), now); };
  assert.equal(t('Date (dd/mm/yyyy)'), '20/03/2027'); assert.equal(t('Date', '01/15/2027'), '03/20/2027'); assert.equal(t('Date', '15.01.2027'), '20.03.2027'); assert.equal(t('Date', '2027-01-15'), '2027-03-20'); assert.equal(t('Date', '02/03/2027'), '20 March 2027'); assert.equal(t('Date'), '20 March 2027'); assert.equal(t('Message', '', 'see you in March'), 'see you in March');
});
test('a "Close" that is only words on the page counts when there is no button, and never for a cookie bar', () => {
  assert.equal(closer(look(c('text', 'THIS IS AN AD', 500, 300, 200), c('text', 'Close', 600, 500)))?.name, 'Close'); assert.equal(closer(look(c('text', 'We use cookies here', 500, 300, 200), c('text', 'Close', 600, 320)), true), undefined);
});
test('a list of the system that shows its entries nowhere: "price low to high" is found as "Price (Low - High)", also as "cheapest first"; what it does not have is told and put back', async () => {
  const L = ['', 'Name (A - Z)', 'Price (High - Low)', 'Price (Low - High)', 'Rating'], c0 = c('combo', 'sort', 100, 100); let at = 0; const view = () => look({ ...c0, ...(L[at] ? { value: L[at]! } : {}) });
  const say = hand(view, (s) => { if (s.do === 'type') { for (let n = 1; n <= s.text.length; n++) { const i = L.findIndex((x) => x && x.toLowerCase().startsWith(s.text.slice(0, n).toLowerCase())); if (i < 0) break; at = i; } } else if (s.do === 'keys' && s.chord === 'down') at = Math.min(L.length - 1, at + 1); else if (s.do === 'keys' && s.chord === 'home') at = 0; });
  await say('sort it by price low to high'); assert.equal(L[at], 'Price (Low - High)'); await say('sort by price high to low'); assert.equal(L[at], 'Price (High - Low)'); await say('sort it by cheapest first'); assert.equal(L[at], 'Price (Low - High)');
  at = 0; await assert.rejects(say('sort it by price of steel'), /do not see/); assert.equal(at, 0); at = 1; await assert.rejects(say('sort it by price of steel'), /do not see/); assert.equal(L[at], 'Name (A - Z)');
});
