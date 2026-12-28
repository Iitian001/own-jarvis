/** What the join of two lines of work must keep: long texts are not called unfinished, and the page from before is not taken for the new one. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Look } from '../../shared/index.ts';
import { fieldHolds, loaded, named } from '../../server/fastlane/pages.ts';
import { instant } from '../../server/fastlane/grammar.ts';
import type { ScreenControl } from '../../server/screen/control.ts';
import { autoAnswer } from '../helpers.ts';
import { Moved } from '../../server/screen/types.ts';
import { chats, ONLY, run, type Rig } from '../screen/web-rig.ts';

const field = (value: string): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'notepad.exe', title: 'a', controls: [{ ref: 'd1', role: 'edit', name: 'Text editor', value, focused: true, box: [0, 0, 1, 1] }] });
test('a look shows 200 letters of a field: a long text that was typed right is not "not finished"', () => {
  const long = 'Milk and bread, rice and dal. '.repeat(12), cut = long.slice(0, 200) + '…', want = { name: 'Text editor', text: long, replace: true };
  assert.ok(fieldHolds(field(cut), want)); assert.ok(!fieldHolds(field('x' + cut.slice(1)), want), 'other words at the start'); assert.ok(!fieldHolds(field(long.slice(0, 150)), want), 'the end is missing');
  assert.ok(!fieldHolds(field('Milk and…'), want), 'a … that was typed is no cut'); assert.ok(fieldHolds(field(cut), { text: 'one more line', replace: false }), 'added below what a look shows');
  assert.ok(fieldHolds(field('Say “hi” – now'), { text: 'Say "hi" - now', replace: true }), 'quotes and dashes a program makes round');
});

const at = (url: string, names: string[] = ['Home']): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Page', url, controls: names.map((name, i) => ({ ref: `d${i}`, role: 'link', name, box: [0, 100 + i * 30, 80, 20] })) });
const control = (look: () => Look, ms = 2500): ScreenControl => ({ pageWaitMs: ms, look: async () => look() }) as unknown as ScreenControl;
test('the page from before is not the new page; a site may send the browser on', async () => {
  const signal = new AbortController().signal, old = 'https://old.example/';
  await assert.rejects(loaded(control(() => at(old)), 'https://new.example/', signal, 'desktop', old), /Not finished: .*did not load/);
  assert.equal(await loaded(control(() => at('https://login.example.org/')), 'https://new.example/', signal, 'desktop', old), undefined);
  assert.match(await loaded(control(() => at('https://new.example/', []), 400), 'https://new.example/', signal, 'desktop', old) ?? '', /cannot see yet/); assert.equal(await loaded(control(() => at('https://new.example/', [])), 'https://new.example/', signal, 'desktop', old, true), undefined, 'in the middle of a job the address is enough');
});

test('in a real Edge an emptied search box first reads as something else: the message to a second person still goes, once, after one question', () => run(async (r) => {
  const a = chats(r, 'whatsapp'), first = autoAnswer(r.app, false), no = await r.say('message Rahul on whatsapp saying hello'); assert.ok(!no.ok); first.off();
  const orig = r.d.do.bind(r.d); let emptied = 0; r.d.do = async (steps, m) => { const x = await orig(steps, m); return steps[0]!.do === 'set' && !steps[0]!.add && steps[0]!.text === '' && !emptied++ ? { ok: false, done: 0, fail: { err: 'value_differs', at: 0 } } : x; };
  const q = autoAnswer(r.app, true), x = await r.say('message Rohan on whatsapp saying See you at 6'); q.off(); assert.ok(x.ok, JSON.stringify(x)); assert.equal(emptied >= 1, true, 'the box was not emptied'); assert.equal(q.length, 1); assert.equal(a.sent.length, 1, JSON.stringify(a.sent));
}));

test('without the address from before, another address is never called the page that was asked for', async () => {
  const signal = new AbortController().signal, old = () => at('https://old.example/');
  assert.match(await loaded(control(old), 'https://new.example/', signal) ?? '', /asked your browser for new\.example, but it shows another address/);
  assert.equal(await loaded(control(() => at('https://www.new.example/a')), 'https://new.example/', signal), undefined);
});

/** A browser that comes to the front with its old page and never opens the new one. */
const stuck = (r: Rig, note = false): void => {
  r.c.pageWaitMs = 3000; const n = note ? r.d.win('notepad.exe', 'a - Notepad', []) : undefined, orig = r.d.do.bind(r.d); r.b.tabs[0]!.draw = (put) => { put('a', 'link', 'Top stories', [10, 20, 200, 30]); put('b', 'button', 'Next', [10, 60, 200, 30]); };
  r.d.do = async (steps, m) => { if (steps[0]!.do !== 'open') return orig(steps, m); if (n) r.d.wins = [r.b.w, n]; return { ok: true, done: steps.length }; };
};
test('a browser that stays on its old page: the sentence, the tool and the job all say so', async () => {
  await run(async (r) => { stuck(r, true); const x = await r.say('open bbc.com'); assert.match(x.say ?? '', /bbc\.com, but it shows another address/); });
  await run(async (r) => {
    stuck(r); const go = r.ctx.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'open bbc.com' }), o = await go.exec({ callId: '1', name: 'screen_do', input: { steps: [{ do: 'open', url: 'https://www.bbc.com/' }] } });
    assert.match(JSON.stringify(o.content), /1 of 1 steps done\. Not finished: .*did not load/);
  });
  await run(async (r) => { stuck(r, true); const go = r.ctx.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'open bbc.com' }), o = await r.app.core.tools.get('screen_task')!.run({ goal: 'open bbc.com', lane: 'desktop' }, { signal: go.signal, runId: go.id, callId: '1', report() {}, mark() {}, undoable() {}, card() {} }); assert.match(JSON.stringify(o), /shows another address/); }, ['open https://www.bbc.com/', 'done']);
});
test('nothing is pressed in a page that may still be the old one', () => run(async (r) => {
  stuck(r, true); const q = autoAnswer(r.app, true), x = await r.say('please open bbc.com and then press the next button there'); q.off(); assert.ok(r.asks.length > 1, JSON.stringify(x)); assert.match(r.asks[1]!, /PROBLEM: Not finished: .*another address/); assert.ok(!r.d.log.includes('press Next'), r.d.log.join());
}, (n) => (n === 1 ? ['open https://www.bbc.com/', 'press Next', 'done'] : ['say The page did not open.', 'done'])));

const office = (r: Rig) => { const word = r.d.win('winword.exe', 'Brief - Word', [{ ...r.d.edit('Document'), role: 'document', aid: 'Document' }, { ...r.d.edit('Font size', '11'), role: 'combo', aid: 'FontSize' }]); word.focus = word.ctl[0]!.id; return word; };
/** The owner's Enter in the command bar comes a moment late: the first typing step is refused, and nothing was touched. */
const late = (r: Rig, meanwhile = (): void => {}): void => { const act = r.c.act.bind(r.c); let n = 0; r.c.act = async (s, l, who) => { if (s.do === 'type' && !n++) { meanwhile(); throw new Moved(); } return act(s, l, who); }; };
test('typing in Word right after the command bar goes on when the owner\'s Enter comes late, but only in the same window', async () => {
  const apps = [...ONLY, 'Word', 'Excel'];
  await run(async (r) => { const w = office(r), q = autoAnswer(r.app, true); late(r); const x = await r.say('type hello in word'); q.off(); assert.ok(x.ok, JSON.stringify(x)); assert.equal(w.ctl[0]!.value, 'hello'); }, ['pass'], apps);
  await run(async (r) => { const w = office(r), q = autoAnswer(r.app, true); late(r); const x = await r.say('font size 14 in word'); q.off(); assert.ok(x.ok, JSON.stringify(x)); assert.equal(w.ctl[1]!.value, '14'); }, ['pass'], apps);
  await run(async (r) => { const w = office(r), q = autoAnswer(r.app, true); let other!: typeof w; late(r, () => { other = office(r); }); const x = await r.say('type hello in word'); q.off(); assert.ok(!x.ok, JSON.stringify(x)); assert.deepEqual([w.ctl[0]!.value, other.ctl[0]!.value], ['', '']); }, ['pass'], apps);
});

test('everyday Hinglish and two windows of one program', async () => {
  const { instant, windowNames } = await import('../../server/fastlane/grammar.ts'); type C = Parameters<typeof instant>[1];
  const x = (o: C['open'] = []): C => ({ apps: ['Google Chrome', 'Google Drive', 'Excel', 'Word', 'Notepad'], open: o, people: () => [], files: [{ names: ['My Resume', 'My Resume.pdf'], path: 'C:\\d\\My Resume.pdf' }] }), acts = (s: string, o?: C['open']) => { const h = instant(s, x(o)); return h?.kind === 'do' ? h.acts : h; }, win = (hwnd: string, app: string, title: string, mine = false) => ({ hwnd, app, names: windowNames(app, title), ...(mine ? { mine } : {}) });
  for (const s of ['google chrome kholo', 'google chrome khol do', 'google chrome open karo', 'google chrome chalao']) assert.deepEqual(acts(s), [{ do: 'app', name: 'Google Chrome' }], s);
  for (const s of ['google kholo', 'google khol do', 'google maps kholo', 'google docs kholo', 'google photos kholo', 'google drive kholo']) { const a = acts(s); assert.ok(Array.isArray(a), s); assert.doesNotMatch(JSON.stringify(a), /search|kho?l/i, `${s} ${JSON.stringify(a)}`); }
  assert.deepEqual(acts('google red shoes'), [{ do: 'use', recipe: 'web.search', args: { q: 'red shoes' } }]);
  const XL = win('3', 'excel.exe', 'Book1 - Excel'); for (const [s, c, t, o] of [['excel me B4 me 500 likho', 'B4', '500'], ['excel mein C2 mein 1200 likho', 'C2', '1200'], ['excel mein B4 mein Total Rent daalo', 'B4', 'Total Rent'], ['excel me cell B4 me 500 type karo', 'B4', '500'], ['B4 me 500 likho', 'B4', '500', [XL]], ['excel B4 me 500 likh do', 'B4', '500']] as [string, string, string, C['open']?][]) assert.deepEqual(acts(s, o), [{ do: 'office', app: 'excel', act: 'cell', cell: c, text: t }], s);
  const two = [win('9', 'chrome.exe', 'Jarvis - Google Chrome', true), win('1', 'chrome.exe', 'News - Google Chrome'), win('2', 'chrome.exe', 'Mail - Google Chrome')]; for (const s of ['close chrome', 'chrome band karo']) { const h = instant(s, x(two)); assert.ok(h?.kind === 'do', s + JSON.stringify(h)); assert.deepEqual(h.acts, [{ do: 'window', what: 'close', windowId: '1' }]); assert.match(h.say ?? '', /front.*still open/); }
  for (const s of ['open my resume', 'mera resume kholo', 'open resume']) assert.deepEqual(acts(s), [{ do: 'path', path: 'C:\\d\\My Resume.pdf' }], s);
});

test('one full look and one glance at the title are enough for a page that is there; another title means another look', async () => {
  const signal = new AbortController().signal; let looks = 0, title = 'Page';
  const c = { pageWaitMs: 2500, look: async () => { looks++; return { ...at('https://new.example/'), windowId: '7', title } }, desktop: { windows: async () => ({ front: 7, windows: [{ hwnd: 7, title: looks < 2 ? 'Still coming' : title, app: 'chrome.exe' }] }) } } as unknown as ScreenControl;
  assert.equal(await loaded(c, 'https://new.example/', signal, 'desktop', 'https://old.example/'), undefined); assert.equal(looks, 2, 'the title had changed after the first look'); assert.equal(await loaded(c, 'https://new.example/', signal, 'desktop', 'https://old.example/'), undefined); assert.equal(looks, 3, 'now one look was enough');
  title = 'Error 404'; const bad = { ...c, look: async () => ({ ...at('https://new.example/', ['Not found']), windowId: '7', title }) } as unknown as ScreenControl; await assert.rejects(loaded(bad, 'https://new.example/', signal, 'desktop', 'https://old.example/'), /no page there/);
});

test('the title of a window proves a page only when it is the page\'s own and not an address or an error', () => {
  for (const t of ['relaxing piano - YouTube - Google Chrome', 'YouTube - Google Chrome', '(3) YouTube - Microsoft​ Edge']) assert.ok(named(t, 'www.youtube.com'), t);
  for (const t of ['youtube.com/results?search_query=x - Google Chrome', 'www.youtube.com - Google Chrome', 'New Tab - Google Chrome', 'YouTube 404 - Google Chrome', 'Sign in - YouTube - Google Chrome', 'my youtubers - Blog - Google Chrome', 'Error - YouTube - Google Chrome', 'Google Chrome']) assert.ok(!named(t, 'www.youtube.com'), t);
});

test('a desktop order that finds nothing on the screen is thought over by the plan, not given up; "so it knows me" is not the name of a box', () => run(async (r) => {
  r.d.win('settings.exe', 'Options', [r.d.btn('Close')]); const x = await r.say('tick remember me'); assert.ok(x.handled, JSON.stringify(x)); assert.equal(r.asks.length, 1, 'the plan was asked');
  const ctx = { apps: [], open: [], people: () => [], files: [] }; assert.notEqual((instant('tick the box so it knows me next time', ctx) as { tag?: string } | null)?.tag, 'work');
}, ['say There is no such box here.', 'done']));
test('the title of a window proves a page whose name is written in words, and only the whole name does', () => {
  for (const [t, h] of [['Datepicker | jQuery UI - Google Chrome', 'jqueryui.com'], ['Free Stock Photos | ISO Republic - Google Chrome', 'isorepublic.com'], ['Practice Software Testing - Toolshop - Google Chrome', 'practicesoftwaretesting.com'], ['Sample Files - Google Chrome', 'www.sample-files.com']] as const) assert.ok(named(t, h), t);
  for (const [t, h] of [['jqueryui.com/datepicker - Google Chrome', 'jqueryui.com'], ['ISO Republican news - Google Chrome', 'isorepublic.com'], ['Republic of ISO - Google Chrome', 'isorepublic.com'], ['ISO Republic: access denied - Google Chrome', 'isorepublic.com'], ['We are open - Google Chrome', 'wear.com']] as const) assert.ok(!named(t, h), t);
});
