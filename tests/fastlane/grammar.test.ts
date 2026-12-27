import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instant, windowNames, type Contact, type Ctx } from '../../server/fastlane/grammar.ts';
import { officeRefuse } from '../../server/fastlane/office.ts';
import { dates, recipe } from '../../server/fastlane/recipes.ts';
import { address } from '../../server/fastlane/sites.ts';
import { asSaid, clean, pick } from '../../server/fastlane/text.ts';

const PEOPLE: Contact[] = [{ names: ['Amma', 'mom'], phone: '919800000001', email: 'amma@example.in' }, { names: ['Rahul Sharma'], phone: '919800000002' }, { names: ['Rahul Verma'], phone: '919800000003' }, { names: ['Priya'], phone: '919800000004', email: 'priya@example.in' }, { names: ['boss'], phone: '919800000005', email: 'iyer@example.in' }];
const x: Ctx = {
  apps: ['Google Chrome', 'Microsoft Edge', 'Notepad', 'Calculator', 'WhatsApp', 'Word', 'Excel', 'PowerPoint', 'Spotify', 'File Explorer', 'Paint', 'VLC media player', 'Settings', 'Microsoft Teams'],
  open: [{ hwnd: '2', app: 'chrome.exe', names: windowNames('chrome.exe', 'News - Google Chrome') }, { hwnd: '1', app: 'winword.exe', names: windowNames('winword.exe', 'Letter - Word') }],
  people: () => PEOPLE, files: [{ names: ['Resume'], path: 'C:\\Users\\me\\Documents\\Resume.docx' }, { names: ['salary slip'], path: 'C:\\Users\\me\\Documents\\payslip.pdf' }],
};
/** What the instant lane would do, in one word. "model" = it does not know and passes the sentence on. */
const got = (s: string): string => { const h = instant(s, x); if (!h) return 'model'; if (h.kind === 'stop') return 'stop'; if (h.kind === 'which') return 'asks'; const a = h.acts[0]!; return a.do === 'use' ? 'use:' + a.recipe + (h.acts.at(-1)!.do === 'finish' ? '+finish' : '') : a.do === 'app' ? 'app:' + a.name.toLowerCase() : a.do === 'path' ? 'path' : a.do === 'keys' ? 'key:' + a.chord : a.do === 'site' ? 'site:' + a.id : a.do; };
const expect = (want: string, ...say: string[]): void => assert.deepEqual(say.map((s) => `${s} -> ${got(s)}`), say.map((s) => `${s} -> ${want}`));

test('an address whose dot was not heard is still that address; a lookalike and a word like "com port" are not', () => {
  for (const t of ['bbc com', 'bbc comm', 'BBC dot com', 'bbc.com']) assert.deepEqual(address(t), { host: 'bbc.com' }, t); assert.deepEqual(address('bbc co uk'), { host: 'bbc.co.uk' });
  for (const [t, h] of [['iso republic dot com', 'isorepublic.com'], ['iso republic.com', 'isorepublic.com'], ['iso_republic.com', 'isorepublic.com'], ['good free photos dot com', 'goodfreephotos.com'], ['the times of india dot com', 'timesofindia.com']] as const) assert.deepEqual(address(t), { host: h }, `${t}: a site is written in one word, and nobody says it so`); const two = address('you tube dot com'); assert.ok(two && 'site' in two && two.site.id === 'youtube');
  for (const t of ['new tab bbc.com', 'the website bbc.com', 'chrome bbc dot com', 'facebook and bbc dot com', 'bbc.com in edge', 'you tub dot com', 'my notes from bbc dot com', 'mail to sam at example dot com', 'the first link of bbc dot com', 'a b c d e f dot com']) assert.equal(address(t), undefined, t);
  const yt = address('youtube com'); assert.ok(yt && 'site' in yt); for (const t of ['youtub com', 'com', 'news in', 'go to com', 'com port']) assert.equal(address(t), undefined, t);
});
test('a quote mark the ear left at the end is not part of what is written to somebody', () => {
  const body = (before: string, text: string) => asSaid(`${before} ${text}`, clean(text), true);
  assert.equal(body('send an email to Priya saying,', 'I will be 10 minutes late."'), 'I will be 10 minutes late.'); assert.equal(body('tell Priya', 'hello there\u201d'), 'hello there'); assert.equal(body('tell Priya', 'hello there\u201d.'), 'hello there.');
  assert.equal(body('tell Priya', 'he said "no"'), 'he said "no"'); assert.equal(body('tell Priya', 'the screen is 27"'), 'the screen is 27"'); assert.equal(body('say', '"hello there"'), '"hello there"');
});
test('a route takes both places, in either order and in Hinglish', () => {
  const of = (t: string) => { const w = instant(t, x); const a = w?.kind === 'do' ? w.acts[0] : undefined; return a?.do === 'use' ? [a.recipe, a.args] : w; };
  for (const [t, want] of [['directions from Paris to Brussels', { from: 'paris', to: 'brussels' }], ['show me the route from Lucknow to Delhi by train', { from: 'lucknow', to: 'delhi', by: 'train' }], ['directions to Kanpur by car', { to: 'kanpur', by: 'car' }], ['Directions from Campoor to Agro by car', { from: 'kanpur', to: 'agra', by: 'car' }], ['directions to Kempegowda airport from Whitefield', { from: 'whitefield', to: 'kempegowda airport' }], ['route from Pune to Mumbai', { from: 'pune', to: 'mumbai' }], ['show me the route from Pune to Mumbai', { from: 'pune', to: 'mumbai' }], ['Pune se Mumbai ka rasta dikhao', { from: 'pune', to: 'mumbai' }], ['Goa ka rasta batao', { to: 'goa' }], ['navigate to Mysore Palace', { to: 'mysore palace' }]] as const) assert.deepEqual(of(t), ['maps.route', want], t);
});
test('everyday commands, English and Hinglish, are understood without a model', () => {
  expect('front', 'Open Chrome', 'chrome open karo', 'can you open up chrome for me'); expect('focus', 'switch to Word', 'go to Chrome'); expect('app:whatsapp', 'Jarvis, please open WhatsApp', "open what's app", 'bring up WhatsApp'); expect('app:excel', 'launch exel', 'Excel khol do', 'I want to open Excel'); expect('app:powerpoint', 'open power point'); expect('app:calculator', 'open the calculator app'); expect('app:paint', 'open paint', 'open ms paint');
  expect('site:youtube', 'YouTube kholo', 'open you tube', 'take me to YouTube'); expect('site:gmail', 'open Gmail', 'open up my email'); expect('use:settings.page', 'open bluetooth settings', 'open wifi settings', 'open sound settings'); expect('path', 'open my resume', 'open salary slip');
  expect('volume', 'volume up', 'set volume to 30 percent', 'volume fifty', 'awaaz kam karo', 'mute', 'make it louder', 'turn it down a bit', 'volume thoda kam karo'); expect('media', 'pause the music', 'next song', 'play next song', 'gaana band karo');
  expect('scroll', 'scroll down', 'scroll down a bit', 'neeche jao'); expect('key:alt+left', 'go back'); expect('key:f5', 'refresh', 'reload this page'); expect('key:ctrl+t', 'open a new tab'); expect('window', 'minimize this', 'show me the desktop', 'close this window', 'close Word', 'word band karo');
  expect('use:youtube.search', 'search YouTube for Arijit Singh live', 'play Kesariya on YouTube', 'YouTube pe Kesariya chalao'); expect('use:amazon.search', 'search for boat earphones on Amazon', 'find a laptop bag on Amazon'); expect('use:web.search', 'google best biryani in Bengaluru', 'search google for gold price'); expect('use:maps.route', 'directions to Kempegowda airport from Whitefield', 'navigate to Mysore Palace');
  expect('press', 'click Compose', 'click on the Save button', 'tap Next'); expect('type', 'type hello world', 'type 500 into cell B2'); expect('stop', 'stop', 'Jarvis stop', 'ruko', 'cancel that'); assert.equal((instant('open notepad and mute', x) as { acts: unknown[] }).acts.length, 2);
});
test('messages end with "finish", which always asks; the text keeps its own capitals', () => {
  expect('use:whatsapp.write+finish', 'text Priya saying I am on the way', 'Amma ko message bhejo ki khana kha liya', 'send a message to Amma saying happy new year'); expect('use:mail.compose+finish', 'email boss subject report saying it is attached');
  const h = instant('message Priya saying Meet Ravi at MG Road', x); assert.ok(h?.kind === 'do' && h.acts[0]!.do === 'use'); assert.equal(h.acts[0].args.text, 'Meet Ravi at MG Road'); assert.equal(h.acts[0].args.phone, '919800000004');
});
test('the words of a message are kept exactly, also when they repeat or have an apostrophe', () => {
  const text = (s: string): string => { const h = instant(s, x); assert.ok(h?.kind === 'do' && h.acts[0]!.do === 'use', s); return h.acts[0].args.text!; };
  assert.equal(text('message Priya saying come home soon, come home soon'), 'come home soon, come home soon'); assert.equal(text("text Priya saying I'm at Ravi's place"), "I'm at Ravi's place"); assert.equal(text('Jarvis, message Priya saying Priya called me'), 'Priya called me'); assert.equal(text('message Priya saying come now'), 'come now');
});
test('an email keeps capitals, commas and question marks, in the subject and in the text', () => {
  const h = instant('email boss subject Dinner on Friday saying Hi Sir, can we meet at 7 pm? I will book the table.', x); assert.ok(h?.kind === 'do' && h.acts[0]!.do === 'use'); assert.equal(h.acts[0].args.subject, 'Dinner on Friday'); assert.equal(h.acts[0].args.body, 'Hi Sir, can we meet at 7 pm? I will book the table.');
});
test('two people with one name: asks, never guesses', () => { expect('asks', 'message Rahul saying hello'); assert.equal(pick('abc', [{ names: ['abd'] }, { names: ['abe'] }]).kind, 'none'); });
test('anything unusual, negative, conditional or harmful goes on to the model', () => {
  expect('model', 'delete the last email', 'pay the electricity bill', 'summarise this page', 'what is on my calendar today', 'send it', 'restart the laptop', 'uninstall teams', 'how do I open chrome', "don't open chrome", 'do not send it', 'never close word', 'open chrome if it is raining', 'turn wifi off', 'buy the first one', 'message Priya', 'tell Amma I have reached', 'click save and then send it', 'message Priya saying hi and then delete the chat', 'type hello and send it', 'close all windows and shut down', 'open', '');
});
test('recipes: values are encoded, and dates come from the day', () => {
  const now = new Date(2026, 11, 24, 10, 0); assert.equal(dates('tomorrow 17:00', 60, now), '20261225T170000/20261225T180000'); assert.equal(dates('friday 09:30', 30, now), '20261225T093000/20261225T100000'); assert.equal(dates('thursday 09:30', 30, now).slice(0, 8), '20261231'); assert.throws(() => dates('soon'));
  const u = new URL(recipe('mail.compose')!.url({ to: 'a@b.c', subject: 'x&to=evil@x.y', body: '50% & more' })); assert.equal(u.searchParams.getAll('to').join(), 'a@b.c'); assert.equal(u.searchParams.get('body'), '50% & more'); assert.throws(() => recipe('settings.page')!.url({ page: 'x:../y' })); assert.equal(recipe('constructor'), undefined);
});

test('in Notepad all that is said after "type" is text; it has no fields', () => {
  const note: Ctx = { ...x, open: [{ hwnd: '3', app: 'notepad.exe', names: windowNames('notepad.exe', 'Untitled - Notepad') }, ...x.open] }, act = (s: string, c: Ctx): unknown => { const h = instant(s, c); return h && 'acts' in h ? h.acts[0] : null; };
  for (const [t, text] of [['type meet me in Tokyo at 5', 'meet me in Tokyo at 5'], ['type, Meet Me in Tokyo at 5.', 'Meet Me in Tokyo at 5.']] as const) assert.deepEqual(act(t, note), { do: 'type', text }, t);
  for (const t of ['type hello in text editor', 'type hello in my notes', 'type hello in the other window', 'type hello in Resume', 'type hello in Spotify', 'type hello in the document']) assert.notEqual((act(t, note) as { text?: string } | null)?.text, t.slice(5), `${t}: it names another place, so the words do not go in where the cursor stands`);
  assert.deepEqual(act('type Delhi in the city field', x), { do: 'type', into: { name: 'city' }, text: 'Delhi' }); assert.deepEqual(act('type Delhi in the city field', note), { do: 'type', into: { name: 'city' }, text: 'Delhi' });
});
test('a cell is an Excel job only when Excel is in front or named', () => {
  const excel: Ctx = { ...x, open: [{ hwnd: '3', app: 'excel.exe', names: windowNames('excel.exe', 'Book1 - Excel') }, ...x.open] }, act = (s: string, c: Ctx): unknown => { const h = instant(s, c); return h && 'acts' in h ? h.acts[0] : null; };
  const cell = (cell: string, text: string) => ({ do: 'office', app: 'excel', act: 'cell', cell, text });
  assert.notEqual((act('put milk in a4', x) as { do?: string } | null)?.do, 'office'); assert.notEqual((act('write excel is slow in b2', x) as { do?: string } | null)?.do, 'office', 'the word in the text does not name the program');
  assert.deepEqual(act('put milk in a4', excel), cell('A4', 'milk')); assert.deepEqual(act('type 500 into cell B2', excel), cell('B2', '500')); assert.deepEqual(act('put milk in a4 in excel', x), cell('A4', 'milk')); assert.deepEqual(act('in excel put milk in a4', x), cell('A4', 'milk'));
});
test('a video about macros may be watched; running one stays refused', () => {
  for (const s of ['start the macro lesson video on youtube', 'run the VBA tutorial video', 'start the visual basic course']) assert.equal(officeRefuse(s), undefined, s);
  for (const s of ['run macro1', 'run the macro', 'start the macro in this workbook', 'execute the excel macro', 'run the macro and play a macro video', 'write some vba', 'run the macro on my videos']) assert.equal(officeRefuse(s), 'I do not run macros.', s);
});
