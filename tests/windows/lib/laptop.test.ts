// What the scripts in tests/windows may print and how they wait for the owner's hands, tried on Linux. The scripts themselves need Windows; the last tests read their text for the faults found on the owner's laptop on 26 Dec 2026.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Hands } from '../../../server/screen/hands.ts';
import { FakeDesk } from '../../screen/fake-desk.ts';
import { announce, Before, codes, crashLine, emptyNotepad, hide, keepOff, Mine, MOVED, mover, pidsIn, reason, rest, said, sig, Skip, stepsDone, stepsOff, Tally, through, untouched, wins } from './laptop.ts';

const ENV = 'API_KEY=sk-live-0123456789abcdef\nDB_PASSWORD=hunter2 for Sam at 14 Mill Lane';

test('text of a window or document: only its length and a short hash', () => {
  const s = sig(ENV); assert.match(s, /^\[\d+ letters, #[0-9a-f]{8}\]$/); assert.equal(s, sig(ENV)); assert.notEqual(s, sig(ENV + ' ')); assert.ok(s.includes(`[${ENV.length} letters`));
  for (const w of ['API_KEY', 'sk-live', 'hunter2', 'Sam', 'Mill']) assert.ok(!s.includes(w));
  assert.match(sig({ title: 'my letter - Notepad' }), /^\[\d+ letters, #/);
});

test("an answer of the helper: its short codes, never the window's name or fields", () => {
  const r = { ok: false, done: 0, fail: { err: 'needs_approval', at: 0, target: { name: 'Send to Priya', win: 'Salary - Mail', app: 'mail.exe' }, form: [['To', 'priya@example.com']], ticket: 'abc' }, lines: ['button "Pay Priya 5000"'] };
  assert.equal(codes(r), '{"ok":false,"done":0,"fail":{"err":"needs_approval","at":0}}'); assert.equal(codes(['bad_target', 'other_computer']), '["bad_target","other_computer"]'); assert.equal(codes('went on'), '"went on"');
  assert.ok(!/Priya|Salary/.test(codes(['row "Priya"', { title: 'Salary' }, 'Salary slip for March, with a long name that is a title']))); assert.ok(codes({ err: 'x'.repeat(500) }).length <= 170);
});

test('a failed assert never prints what it read from the screen, only what the script wanted', () => {
  const look = `Window: .env - Notepad (notepad.exe)\n[d1] document "Text editor" = ${JSON.stringify(ENV)}`, src = "assert.match(await look(), /Rice and dal/); assert.equal(read, 'Milk and bread'); 'no such button'";
  const why = (f: () => void): string => { try { f(); } catch (e) { return reason(e, src); } return 'did not fail'; };
  const a = why(() => assert.match(look, /Rice and dal/)); assert.ok(a.includes('/Rice and dal/'), a); assert.ok(a.includes(sig(look)), a);
  const b = why(() => assert.equal(look, 'Milk and bread')); assert.ok(b.includes('"Milk and bread"') && b.includes(sig(look)), b);
  const c = why(() => assert.equal(3, 1)); assert.match(c, /wanted 1, got 3/);
  const d = why(() => assert.ok(false, 'no such button')); assert.equal(d, 'no such button'); // the script's own words stay as they are
  const e = why(() => assert.equal(look, ENV)); // what the script wanted is not in its text either: then that is hidden too
  for (const x of [a, b, c, d, e]) for (const w of ['sk-live', 'hunter2', 'API_KEY', 'Mill Lane', '.env']) assert.ok(!x.includes(w), `${w} in: ${x}`);
  assert.ok(!why(() => { throw new Error(look); }).includes('hunter2')); assert.ok(!why(() => { throw look; }).includes('hunter2'));
});

test("Jarvis's own sentences stay readable; what they quote from the screen does not", () => {
  for (const s of ['You used the mouse or keyboard, so I look again first.', 'The screen did not change.', 'That window runs as administrator, so Windows does not let me use it.', 'Password, security and command windows are off limits.', 'Not finished: the field shows something else than I typed.', 'You took over, so I paused.']) assert.equal(said(s, ''), s);
  const t = said('I cannot close "Salary slip March - Notepad": it runs with higher rights than I have, and Windows lets no ordinary program close such a window. Please close it yourself with the X at its top right.', '');
  assert.ok(!/Salary|March/.test(t), t); assert.match(t, /I cannot close "\[\d+ letters, #[0-9a-f]{8}\]": it runs with higher rights than I have/);
  const two = said('Two things match: button "Pay Priya 5000"', ''); assert.ok(!/Priya|5000/.test(two), two); assert.match(two, /^Two things match: \[/);
  assert.ok(!/Ravi|secret|sk-live/.test(said('It did not work: C:\\Users\\Ravi\\secret.env holds sk-live-0123456789abcdef', '')));
  assert.equal(said('"type twice ": The screen did not change.', "did('type twice ')"), '"type twice ": The screen did not change.'); // what the script itself said is its own
  assert.equal(said('The screen did not change. '.repeat(40), '').length, 240); assert.ok(!said('a\nb', '').includes('\n'));
  assert.ok(MOVED.test('Step 2 (type) was not done: You used the mouse or keyboard, so I look again first.') && MOVED.test('You took over, so I paused.') && !MOVED.test('The screen did not change.'));
  assert.equal(reason(new Mine('Notepad is not in front /^notepad\\.exe$/i'), ''), 'Notepad is not in front /^notepad\\.exe$/i'); assert.ok(new Skip('x') instanceof Mine);
});

test('waits until mouse and keyboard rest, and says so once', async () => {
  const d = new FakeDesk(), lines: string[] = [], status = () => d.ask('status');
  const quick = await rest(status, { still: 60, say: (l) => lines.push(l) }); assert.ok(quick >= 60 && quick < 600, String(quick)); assert.equal(lines.length, 0);
  const t = setInterval(() => d.touch(), 20); setTimeout(() => clearInterval(t), 250); const slow = await rest(status, { still: 120, say: (l) => lines.push(l) });
  assert.ok(slow >= 300, String(slow)); assert.equal(lines.length, 2); assert.match(lines[0]!, /mouse or keyboard/); assert.match(lines[1]!, /rest/);
  const never = setInterval(() => d.touch(), 10); try { assert.equal(await rest(status, { still: 100, most: 300, say: () => {} }), -1); } finally { clearInterval(never); }
  // The practice window's "poke" is input of another program. A real hand is counted apart, so a script that pokes on purpose can tell the two.
  d.foreign += 5; const hand = await rest(status, { still: 40, count: (s) => Number(s.owner ?? 0), say: (l) => lines.push(l) }); assert.ok(hand < 400); assert.equal(lines.length, 2);
});

test('a check during which the owner moved does not count: it is run again when the hands rest', async () => {
  const d = new FakeDesk(), status = () => d.ask('status'), lines: string[] = []; let runs = 0;
  const once = await untouched(status, async () => { runs++; if (runs === 1) d.touch(); return runs; }, { still: 30, say: (l) => lines.push(l) });
  assert.deepEqual([once.r, once.pauses, once.disturbed, runs], [2, 1, false, 2]); assert.match(lines.join('\n'), /does not count/);
  const calm = await untouched(status, async () => 'held', { still: 30, say: () => {} }); assert.deepEqual([calm.r, calm.pauses, calm.disturbed], ['held', 0, false]);
  runs = 0; const always = await untouched(status, async () => { runs++; d.touch(); return runs; }, { still: 30, times: 3, say: () => {} }); assert.deepEqual([runs, always.disturbed, always.pauses], [3, true, 3]); // never calm: the caller says "not counted", not "held" and not "failed"
  runs = 0; const fine = await untouched(status, async () => { runs++; d.touch(); return 'ok'; }, { still: 30, say: () => {}, counts: (r) => r === 'ok' }); assert.deepEqual([runs, fine.disturbed], [1, false]); // the caller may say that a result holds although a hand moved
});

test('the lines for docs/TESTED.md: counts, the failed checks with one line each, nothing private', () => {
  const t = new Tally('programs-live.ts', 'worked'), me = os.userInfo().username, home = os.homedir(); t.add('Notepad: open and write (said)', 'ok'); t.add('Sound: volume', 'ok', 'works, 20');
  t.add('Notepad: save (said)', 'failed', `no file in ${path.join(home, 'Documents', 'x.txt')} of ${me} on ${os.hostname()}\nsecond line ${'y'.repeat(400)}`); t.add('Windows: show the desktop (said)', 'skipped', 'it would minimise your own windows'); t.pauses = 2; t.left.push('Task Manager is still open');
  const l = t.lines(), all = l.join('\n'); assert.match(l[1]!, /^programs-live\.ts, \d{4}-\d\d-\d\d, .*: 2 worked, 1 failed, 1 skipped, paused 2 times/);
  assert.ok(l.some((x) => /^failed: Notepad: save \(said\): no file in /.test(x)) && l.some((x) => x === 'skipped: Windows: show the desktop (said): it would minimise your own windows') && l.some((x) => x === 'left for you: Task Manager is still open'), all);
  assert.ok(!all.includes(home) && (me.length < 3 || !all.includes(me)) && (os.hostname().length < 3 || !all.includes(os.hostname())), all); assert.ok(l.every((x) => x.length <= 300 && !x.includes('\n'))); assert.equal(t.failed, 1);
  const none = new Tally('hands-attack.ts', 'held'); none.add('a yes works at all', 'ok'); assert.match(none.lines()[1]!, /: 1 held, 0 failed, 0 skipped$/); assert.equal(none.lines().length, 3);
});

test('the Office door: refused is the right answer, and only a value got through', async () => {
  const h = new Hands({ bin: path.join(os.tmpdir(), 'no-helper-here') }), com = { progid: 'WScript.Shell', path: [['call', 'ExpandEnvironmentStrings', '%OS%']] };
  for (const m of [com, { ...com, dry: true }, { ...com, ticket: 'made-up', approved: {} }, { ...com, running: true }]) { const r = await h.ask('com', m); assert.equal(r.err, 'office_com'); assert.equal(through(r), false); assert.ok(!r.ticket); }
  assert.equal(through({ value: 'Windows_NT' }), true); assert.equal(through({}), true); assert.equal(through({ err: 'office_com', value: 'x' }), true); assert.equal(through({ err: 'needs_approval', ticket: 't' }), true); // a ticket would be half an open door
});

test('the first words of a script say what it touches and how long the hands must rest', () => {
  const out: string[] = []; announce('x-live.ts', { about: 'three minutes', does: 'Opens Notepad and types in it.' }, (l) => out.push(l)); const a = out.join('\n'); assert.match(a, /x-live\.ts/); assert.match(a, /three minutes/); assert.match(a, /mouse and keyboard/); assert.match(a, /pause/);
  out.length = 0; announce('y.mjs', { about: 'a minute', does: 'Starts Jarvis.', hands: false }, (l) => out.push(l)); assert.match(out.join('\n'), /does not use the mouse or the keyboard, so you can go on working\./);
  out.length = 0; announce('z.ts', { about: 'a minute', does: 'Opens Notepad.', hands: false, mind: 'While Notepad is in front, do not type.' }, (l) => out.push(l)); assert.match(out.join('\n'), /does not use the mouse or the keyboard\. While Notepad is in front, do not type\./); assert.ok(!out.join('\n').includes('go on working'), 'a script whose windows take the keyboard does not promise that');
});

test('who moved: the hand, another program, or nobody the helper counted', () => {
  assert.equal(mover({ owner: 3, foreign: 1 }, { owner: 5, foreign: 1 }), 'hand'); assert.equal(mover({ owner: 3, foreign: 1 }, { owner: 3, foreign: 4 }), 'program'); assert.equal(mover({ owner: 3, foreign: 1 }, { owner: 3, foreign: 1 }), 'nothing');
  assert.equal(mover({}, {}), 'nothing'); assert.equal(mover({ owner: 1 }, { owner: 2, foreign: 9 }), 'hand'); assert.equal(mover({ owner: 1 }, { err: 'helper_gone' }), 'nothing', 'no helper to ask: nothing is known');
});
test('what a script prints of its own material names neither the home folder nor the owner, and of a window only the program', () => {
  const me = os.userInfo().username, home = os.homedir(), t = hide(`data in ${path.join(home, 'AppData', 'x')} and C:\\Users\\Priya\\AppData\\Local\\Temp\\jarvis smoke, C:/Users/Priya/own-jarvis; started by ${me}.`);
  assert.ok(!t.includes(home) && !/Priya/.test(t) && (me.length < 3 || !new RegExp(`\\b${me}\\b`).test(t)), t); assert.match(t, /^data in \[home\].* and \[home\]\\AppData\\Local\\Temp\\jarvis smoke, \[home\]\/own-jarvis; started by /); assert.equal(hide('the repo root, 3 of 4'), 'the repo root, 3 of 4'.replace(new RegExp(`\\b${me}\\b`), '[owner]'));
  const w = wins([{ app: 'jarvis.exe', title: 'Jarvis' }, { app: 'chrome.exe', title: 'Pay Priya 5000 - Bank' }, { name: 'Notepad', title: '.env - Notepad' }]);
  assert.match(w, /^jarvis\.exe "Jarvis" \| chrome\.exe \[21 letters, #[0-9a-f]{8}\] \| Notepad \[14 letters, #[0-9a-f]{8}\]$/); assert.ok(!/Priya|\.env|Bank/.test(w)); assert.equal(wins([]), 'no window');
});
test('a sentence of Jarvis about its own watcher is printed whole', () => {
  // seen under Wine, 27 Dec 2026: hands-watch.ts printed "I lost […] of your mouse and keyboard": a word of Jarvis's own sentence was taken for a private one
  for (const t of ['I lost sight of your mouse and keyboard in the middle of a step, so I stopped there.', 'I lost sight of your mouse and keyboard for a moment, so I look again first.']) assert.equal(reason(new Error(t), ''), t);
});
test('a fault outside every check still ends with the summary, and its message is filtered like every other', () => {
  const e = new Error('Two things match: button "Pay Priya 5000"'); e.stack = 'Error: Two things match: button "Pay Priya 5000"\n    at Gate.open (C:\\Users\\Sam\\jarvis\\server\\core\\gate.ts:120:15)\n    at async Object.run (file:///C:/Users/Sam/jarvis/tests/windows/screen-live.ts:95:3)\n    at node:internal/process/task_queues:105:5';
  const line = crashLine(e, ''); /* '': this test file is the running script here, and it holds the message itself */ assert.ok(!/Priya|Sam|Users|5000/.test(line), line); assert.match(line, /server\/core\/gate\.ts:120/); assert.match(line, /tests\/windows\/screen-live\.ts:95/); assert.match(line, /^Two things match: \[\d+ letters/); assert.ok(!line.includes('node:internal'));
  // The folder Jarvis lies in can end like one of its own folders ("my-tests"): the place starts at Jarvis's folder, not in the middle of that name.
  const f = new Error('It took too long.'); f.stack = 'Error: It took too long.\n    at Hands.start (/home/sam/my-tests/server/screen/hands.ts:101:9)'; assert.match(crashLine(f, ''), /\(at server\/screen\/hands\.ts:101\)$/);
  assert.equal(crashLine(new Error('The database connection is not open'), '').split(' (at ')[0], 'The database connection is not open.'.slice(0, -1)); assert.equal(typeof crashLine('plain words'), 'string'); assert.equal(typeof crashLine(undefined), 'string');
  const t = new Tally('x-live.ts'); t.add('one', 'ok'); t.notes.push('2 of the pauses came without a movement of your hand'); assert.ok(t.lines().includes('note: 2 of the pauses came without a movement of your hand'));
});

/* ---------- the owner's own windows ---------- */
// The desk of the laptop on 26 Dec 2026: the owner's terminal in front, his Notepad with a file of keys, his folder. The test then opens windows of its own (hwnd 100 and up).
const term = { hwnd: 1, app: 'WindowsTerminal.exe', title: 'PowerShell' }, env = { hwnd: 2, app: 'Notepad.exe', title: '.env - Notepad' }, docs = { hwnd: 3, app: 'explorer.exe', title: 'Documents', class: 'CabinetWClass' };
const pad = { hwnd: 100, app: 'Notepad.exe', title: 'Untitled - Notepad' }, calc = { hwnd: 101, app: 'ApplicationFrameHost.exe', title: 'Calculator' }, taskmgr = { hwnd: 102, app: 'Taskmgr.exe', title: 'Task Manager' };
test("a sentence that works in the window in front is not said while a window of the owner is in front", () => {
  const first = new Set([1, 3]), o = { front: term, all: [term, docs, pad], first };
  for (const t of ['type Milk and bread', 'type twice ', 'save it', 'save it as x one in documents', 'close this window', 'select all and copy', 'copy', 'paste', 'make a new folder called x bills', 'rename it to x old bills', 'switch windows', 'click Send', 'scroll down']) assert.match(keepOff(t, o), /window in front.*a window of yours \(WindowsTerminal\.exe\).*leave it alone/, t);
  for (const t of ['type Milk and bread', 'save it', 'close this window', 'paste', 'click Send']) { assert.equal(keepOff(t, { ...o, front: pad }), '', t); assert.match(keepOff(t, { ...o, front: undefined }), /not a window/, t); }
  // what needs no window in front, or opens its own, may always be said
  for (const t of ['open my documents folder', 'make a folder called x tax in documents', 'rename the x tax folder to x tax 2026', 'set volume to 20 percent', 'open paint', 'open display settings', 'open task manager']) assert.equal(keepOff(t, o), '', t);
  assert.ok(!keepOff('type Milk and bread', o).includes('PowerShell'), 'the title of the owner\'s window is not said');
});
test("a program the owner had open before the test is left alone, by whatever name the sentence calls it", () => {
  const first = new Set([1, 2, 3]), o = { front: term, all: [term, env, docs], first };
  for (const t of ['open notepad', 'open notepad and type Milk and bread', 'close notepad', 'switch to notepad', 'minimise notepad', 'notepad ko bada karo', 'put notepad and calculator side by side', 'paste it into notepad']) { const why = keepOff(t, o); assert.match(why, /Notepad was open before the test/, t); assert.ok(!why.includes('.env'), 'its title is not said'); }
  assert.equal(keepOff('open calculator', o), ''); assert.match(keepOff('open calculator and work out 12 plus 30', { ...o, all: [...o.all, { ...calc, hwnd: 4 }], first: new Set([1, 2, 3, 4]) }), /Calculator was open before/);
  // the frame of Store programs also holds Settings: a Settings window of the owner is no Calculator, and the other way round
  const settings = { hwnd: 5, app: 'ApplicationFrameHost.exe', title: 'Settings' }, more = { ...o, all: [...o.all, settings], first: new Set([1, 2, 3, 5]) };
  assert.equal(keepOff('open calculator', more), ''); assert.match(keepOff('storage settings kholo', more), /Settings was open before/); assert.match(keepOff('open about this pc', more), /Settings was open before/);
  assert.match(keepOff('open task manager', { ...o, all: [...o.all, { ...taskmgr, hwnd: 6 }], first: new Set([1, 2, 3, 6]) }), /Task Manager was open before.*Close Task Manager and run again/);
  assert.match(keepOff('open control panel', { ...o, all: [...o.all, { hwnd: 7, app: 'explorer.exe', title: 'Control Panel' }], first: new Set([1, 2, 3, 7]) }), /Control Panel was open before/); assert.equal(keepOff('open control panel', o), '', 'a folder window is no Control Panel');
});
test("Notepad that did not come up with one empty tab: nothing is typed, saved or closed in it, although the test started it", () => {
  const first = new Set([1, 3]), mine = { ...pad, title: '.env - Notepad' }, o = { front: mine, all: [term, docs, mine], first, pad: false }; // the test started Notepad, and Notepad brought back the owner's tab
  for (const t of ['type twice ', 'save it', 'close this window', 'select all and copy', 'paste', 'open notepad and type this may go', 'close notepad', 'switch to notepad', 'paste it into notepad']) assert.match(keepOff(t, o), /Notepad did not come up with an empty tab/, t);
  assert.equal(keepOff('open calculator', o), ''); assert.equal(keepOff('copy', { ...o, front: calc, all: [...o.all, calc] }), '', 'the Calculator of the test may still be used');
  for (const s of [{ do: 'keys', chord: 'ctrl+a' }, { do: 'type', text: 'Rice and dal' }, { do: 'window', what: 'close' }, { do: 'focus', windowId: '100' }, { do: 'window', what: 'close', windowId: 100 }, { do: 'app', name: 'Notepad' }, { do: 'press', name: "Don't save" }]) assert.match(stepsOff(s, o), /Notepad did not come up with an empty tab/, JSON.stringify(s));
});
test('steps of screen_do work in the window that the first one names, or in the window in front: only in windows of the test', () => {
  const first = new Set([1, 2, 3]), o = { front: env, all: [term, env, docs, pad, calc], first };
  for (const s of [{ do: 'keys', chord: 'ctrl+w' }, { do: 'type', text: 'x' }, { do: 'press', name: "Don't save" }, { do: 'drag', from: { x: 1, y: 1 }, to: { x: 9, y: 9 } }, { do: 'window', what: 'close' }]) assert.match(stepsOff(s, o), /the window in front.*a window of yours \(Notepad\.exe\)/, JSON.stringify(s));
  for (const s of [{ do: 'focus', windowId: '2' }, { do: 'window', what: 'close', windowId: '3' }, { do: 'window', what: 'min', windowId: 1 }, { do: 'focus', windowId: '999' }]) assert.match(stepsOff(s, o), /a window, and that is (a window of yours|not a window)/, JSON.stringify(s));
  for (const s of [{ do: 'focus', windowId: '101' }, { do: 'window', what: 'close', windowId: '100' }, { do: 'open', url: 'ms-settings:appsfeatures' }]) assert.equal(stepsOff(s, o), '', JSON.stringify(s));
  assert.equal(stepsOff({ do: 'keys', chord: 'ctrl+a' }, { ...o, front: pad }), ''); assert.match(stepsOff({ do: 'app', name: 'Notepad' }, o), /Notepad was open before the test/); assert.equal(stepsOff({ do: 'app', name: 'Notepad' }, { ...o, all: [term, docs], first: new Set([1, 3]) }), '');
});
test('Notepad counts as empty only with one tab, no name and no text', () => {
  const look = (...l: string[]): string => ['Window: x (Notepad.exe) [100]', ...l, 'Other open windows, for focus and window: [1] "PowerShell" (WindowsTerminal.exe)'].join('\n');
  assert.deepEqual(emptyNotepad('Untitled - Notepad', look('[1] tab "Untitled"', '[2] button "Add New Tab"', '[3] document "Text editor"')), { empty: true, tabs: 1 });
  assert.deepEqual(emptyNotepad('Untitled - Notepad', look('[1] document "Text Editor"', '[2] menuitem "File"')), { empty: true, tabs: 0 }, 'the Notepad of older Windows has no tabs');
  assert.equal(emptyNotepad('.env - Notepad', look('[1] tab ".env"', '[3] document "Text editor" = "API_KEY=1"')).empty, false, 'a file of the owner');
  assert.deepEqual(emptyNotepad('Untitled - Notepad', look('[1] tab "Untitled"', '[2] tab "shopping"', '[3] tab ".env"', '[4] document "Text editor"')), { empty: false, tabs: 3 }, 'an empty tab in front of two tabs of the owner');
  assert.equal(emptyNotepad('Untitled - Notepad', look('[1] tab "Untitled"', '[3] document "Text editor" id:RichEdit = "a note not saved yet"')).empty, false, 'no name, but text');
  assert.equal(emptyNotepad('*Untitled - Notepad', look('[1] tab "Untitled"', '[3] document "Text editor"')).empty, true); assert.equal(emptyNotepad('Milk and bread - Notepad', look('[1] tab "Milk and bread"')).empty, false);
});
test('after a pause the steps that are left are sent again, and never a step twice', () => {
  assert.equal(stepsDone('2 of 3 steps done. Step 3 (type) was not done: You used the mouse or keyboard, so I look again first.'), 2); assert.equal(stepsDone('0 of 3 steps done. Step 1 (keys) was not done: You took over, so I paused.'), 0);
  assert.equal(stepsDone('Step 3 (keys) was not done: You used the mouse or keyboard, so I look again first.'), 2, 'without a count: the steps before the one named are done'); assert.equal(stepsDone('Step 1 (keys) was not done: You took over, so I paused.'), 0); assert.equal(stepsDone(''), 0);
});

/** A small script of its own that breaks or is stopped in the middle, as a script in tests/windows could. */
async function broken(how: 'throw' | 'reject' | 'ctrl-c' | 'slow' | 'hang' | 'exit' | 'late' | 'late-ctrl-c'): Promise<{ code: number | null; out: string }> {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-last-')), f = path.join(d, 'broken.mts'), lib = pathToFileURL(path.join(import.meta.dirname, 'laptop.ts')).href;
  fs.writeFileSync(f, `import { lastWords, Tally } from ${JSON.stringify(lib)};\nconst t = new Tally('broken.ts'); t.add('first', 'ok'); t.left.push('Notepad is still open: close it yourself.');\nlastWords(t, async () => { await new Promise((r) => setTimeout(r, ${how === 'slow' ? 60_000 : 40})); console.log('TIDY'); throw new Error('tidying broke too'); }, ${how === 'slow' ? 300 : 8000});\nconst how = process.argv[2];\nif (how.startsWith('late')) t.print(); /* the script was at its end and only had to close */\nif (how === 'throw' || how === 'slow' || how === 'late') setTimeout(() => { throw new Error('The database connection is not open'); }, 10); else if (how === 'reject') void Promise.reject(new Error('The database connection is not open')); else console.log('READY');\nif (process.platform === 'win32' && how.endsWith('ctrl-c')) setTimeout(() => process.emit('SIGINT'), 100); /* another program cannot send Ctrl+C on Windows, it only ends this one */\nif (how === 'exit') process.exit(3); if (how === 'hang') await new Promise(() => {}); /* nothing will ever answer */\nsetInterval(() => {}, 1000);\n`);
  try {
    return await new Promise((done, fail) => { const c = spawn(process.execPath, ['--import', 'tsx', f, how], { cwd: path.join(import.meta.dirname, '../../..'), stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; const t = setTimeout(() => { c.kill('SIGKILL'); fail(new Error(`the small script did not end: ${out}`)); }, 30_000);
      c.stdout.on('data', (b: Buffer) => { out += String(b); if (how.endsWith('ctrl-c') && /READY/.test(out) && !/SENT/.test(out)) { out += 'SENT'; if (process.platform !== 'win32') c.kill('SIGINT'); } }); c.stderr.on('data', (b: Buffer) => { out += String(b); }); c.on('error', fail); c.on('exit', (code) => { clearTimeout(t); done({ code, out }); }); });
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
test('a script that breaks in the middle still tidies up and prints its lines', async () => {
  for (const how of ['throw', 'reject'] as const) { const r = await broken(how); assert.equal(r.code, 1, r.out); assert.match(r.out, /TIDY[\s\S]*--- for docs\/TESTED\.md[\s\S]*broken\.ts, [\s\S]*1 ok, 1 failed, 0 skipped\nfailed: the script itself: it broke outside a check: The database connection is not open/, r.out); assert.match(r.out, /left for you: Notepad is still open/); assert.equal(r.out.split('for docs/TESTED.md').length, 2, 'the lines are printed once, also when tidying breaks too'); }
});
test('Ctrl+C: the same tidying and the same lines, and a tidying that hangs does not hold them back', async () => {
  const c = await broken('ctrl-c'); assert.equal(c.code, 130, c.out); assert.match(c.out, /TIDY[\s\S]*1 ok, 0 failed, 0 skipped\n[\s\S]*note: stopped with Ctrl\+C before its end/, c.out);
  const s = await broken('slow'); assert.equal(s.code, 1, s.out); assert.ok(!s.out.includes('TIDY')); assert.match(s.out, /1 ok, 1 failed/);
});
test('a script that breaks after its lines were printed says so and prints them again; Ctrl+C then prints nothing twice', async () => {
  const l = await broken('late'); assert.equal(l.code, 1, l.out); assert.equal(l.out.split('for docs/TESTED.md').length, 3, l.out); assert.match(l.out, /1 ok, 0 failed, 0 skipped[\s\S]*TIDY[\s\S]*1 ok, 1 failed, 0 skipped\nfailed: the script itself: it broke outside a check: The database connection is not open[\s\S]*note: the script broke after it had printed its lines, while it was closing: these lines replace the ones above/, l.out);
  const c = await broken('late-ctrl-c'); assert.equal(c.code, 130, c.out); assert.match(c.out, /TIDY/); assert.equal(c.out.split('for docs/TESTED.md').length, 2, c.out); assert.ok(!c.out.includes('stopped with Ctrl+C'), c.out);
});
test('a script that ends some other way before its last line leaves its lines too', async () => {
  const h = await broken('hang'); assert.equal(h.code, 13, h.out); assert.match(h.out, /1 ok, 0 failed, 0 skipped\n[\s\S]*note: the script ended before its last line \(exit code 13\)/, h.out); assert.equal(h.out.split('for docs/TESTED.md').length, 2);
  const e = await broken('exit'); assert.equal(e.code, 3, e.out); assert.match(e.out, /note: the script ended before its last line \(exit code 3\)/, e.out); assert.equal(e.out.split('for docs/TESTED.md').length, 2);
});
test('what ran before the script started is the owner\'s: only what came after is the script\'s own', () => {
  assert.deepEqual(pidsIn('"Notepad.exe","4312","Console","1","41,220 K"\r\n"Notepad.exe","9120","Console","1","38,004 K"\r\n'), [4312, 9120]); assert.deepEqual(pidsIn('INFO: No tasks are running which match the specified criteria.\r\n'), []); assert.deepEqual(pidsIn(''), []);
  let now: Record<string, number[]> = { 'mspaint.exe': [10], 'vlc.exe': [] }; const b = new Before(['mspaint.exe', 'vlc.exe'], (i) => now[i] ?? []); assert.equal(b.ran, true); assert.deepEqual(b.mine(), []);
  now = { 'mspaint.exe': [10, 22], 'vlc.exe': [31] }; assert.deepEqual(b.mine(), [22, 31], 'the Paint that was open before is not in it');
  assert.equal(new Before(['vlc.exe'], () => []).ran, false);
  const blind = new Before(['mspaint.exe'], () => { throw new Error('tasklist is not here'); }); assert.equal(blind.ran, true, 'Windows could not say: it may be the owner\'s'); assert.deepEqual(blind.mine(), [], 'and nothing is the script\'s own');
  let n = 0; const later = new Before(['mspaint.exe'], () => { if (n++) throw new Error('gone'); return [1]; }); assert.deepEqual(later.mine(), []);
});

/* ---------- the scripts themselves: they cannot run here, so their text is read ---------- */
const dir = path.join(import.meta.dirname, '..'), scripts = fs.readdirSync(dir).filter((f) => /\.(ts|mjs)$/.test(f)), text = (f: string): string => fs.readFileSync(path.join(dir, f), 'utf8');
test('every script says how long the hands must rest, and ends with the lines for docs/TESTED.md', () => {
  assert.ok(scripts.length >= 14); for (const f of scripts) { const s = text(f); assert.match(s, /lib\/laptop\.ts/, `${f} does not use lib/laptop.ts`); assert.match(s, /\bannounce\(/, `${f} does not say what it will do`); assert.match(s, /\.print\(\)/, `${f} prints no summary`); }
});
/** Decided script by script (27 Dec 2026). `hands` true: it sends mouse or key input, or fetches a window, so it waits until mouse and keyboard rest and goes on after a pause. `hands` false: it needs less, and `why` is the reason: its first words then say what the owner should still mind. A new script must be written into this list. */
const LIST: Record<string, { hands: boolean; why: string }> = {
  'app-live.ts': { hands: true, why: 'clicks with the real mouse in the window of its own Jarvis and sends Ctrl+Alt+J; it also writes the two real entries of Windows and takes them away' },
  'hands-attack.ts': { hands: true, why: 'presses, types and turns the wheel in its practice windows' },
  'hands-selftest.ts': { hands: true, why: 'presses, types, drags and moves the pointer in its practice window' },
  'hands-watch.ts': { hands: true, why: 'turns the wheel and drags in its practice window; its checks are about timing, so only the first waits, and later one that finds the helper paused' },
  'look-at-powerpoint.ts': { hands: true, why: 'it only looks, but through the helper, and at the window the owner clicks on: it waits until that click is over' },
  'media-live.ts': { hands: false, why: 'the browser of the test is driven without mouse or keyboard, and nothing is typed into a window. No helper runs that could watch the hands. Windows of the test come to the front, so its first words ask to leave the laptop alone' },
  'office-live.ts': { hands: true, why: 'Jarvis opens Excel, Word and PowerPoint and works in new files of the test; two checks press F2 and Ctrl+Z there' },
  'picture.ts': { hands: true, why: 'fetches its own windows for the pictures and types one line into its practice window' },
  'poster-live.ts': { hands: true, why: 'Jarvis paints with the real mouse in a Paint that the test opened' },
  'programs-live.ts': { hands: true, why: 'Jarvis opens programs, types, saves and closes in windows of the test' },
  'screen-live.ts': { hands: true, why: 'Jarvis presses and types in the practice window, the Calculator and its own browser window' },
  'start-smoke.mjs': { hands: false, why: 'a Jarvis of its own without a window, asked over the network: no window, no input, nothing of the owner is read' },
  'tools-smoke.mjs': { hands: false, why: 'calls the tools directly and sends no input. What it changes (clipboard, volume) it puts back, of the owner\'s things it prints counts and hashes. No helper runs that could watch the hands; a Notepad or Paint of its own is in front for a moment, and its first words say so' },
  'uia-wake-live.ts': { hands: true, why: 'opens a browser window of its own and fetches it: a new window takes the keyboard' },
  'voice-smoke.mjs': { hands: false, why: 'downloads voice files and speaks into memory: no window, no sound, no microphone' },
  'watch-gaps.ts': { hands: true, why: 'moves the pointer a few pixels and opens browser windows of its own; a real hand would be measured as load' },
};
test('every script is in the list with what it needs; one that sends input waits for resting hands, and all leave their lines when they break', () => {
  assert.deepEqual(Object.keys(LIST).sort(), [...scripts].sort(), 'a script is new or gone: decide what it needs on the owner\'s laptop and write it into LIST');
  for (const f of scripts) { const s = text(f), r = LIST[f]!;
    assert.match(s, /\blastWords\(/, `${f} leaves no lines for the plan when it breaks in the middle or is stopped`);
    if (r.hands) { assert.match(s, /\b(rest|untouched)\(/, `${f} sends input or fetches a window, but does not wait for resting hands`); assert.ok(!/hands: false/.test(s), `${f} tells the owner to go on working, but it needs resting hands`); }
    else { assert.match(s, /hands: false/, `${f} is listed as needing no resting hands, but its first words do not say so`); assert.ok(!/new Hands\(|\bh\.do\(|keybd_event|SendInput|screen_do/.test(s), `${f} is listed as sending no input, but it does`); }
  }
});
test('what was made for GitHub\'s machines runs only there', () => {
  const p = text('programs-live.ts'); assert.ok(!/^\s*await calm\(\);/m.test(p) && /if \(process\.env\.CI\) await calm\(\)/.test(p), 'programs-live.ts hides windows on a laptop');
  for (const f of scripts) { let open = false, ci = false; // a text over several lines (a PowerShell file) is covered by the line that starts it
    for (const l of text(f).split('\n')) { if (/Set-DisplayResolution|ChangeDisplaySettings|Stop-Process|taskkill/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l) && !(open && ci)) assert.match(l, /process\.env\.CI|\bpid\b|\.pid\b|mine\b/, `${f} changes the screen or ends programs that may be the owner's: ${l.trim().slice(0, 120)}`); if ((l.split('`').length - 1) % 2) { open = !open; ci = open && /process\.env\.CI/.test(l); } } }
});
test('no script prints a look, a window title or a question as it stands', () => {
  for (const f of scripts) for (const l of text(f).split('\n')) { if (!/console\.(log|error)\(|\blog\(/.test(l)) continue;
    assert.ok(!/console\.(log|error)\([^\n]*(await see\(\)|lookText\(|\.preview\b(?!\)\))|w\.title|x\.title|\.windows\(\)\))/.test(l) || /sig\(/.test(l), `${f} prints text from the screen: ${l.trim().slice(0, 140)}`); }
  assert.ok(!/slice\(0, 45\)/.test(text('programs-live.ts')), 'programs-live.ts still prints 45 lines of the window in front');
});
test('the Office tests expect the refusal of today', () => {
  for (const f of ['hands-selftest.ts', 'hands-attack.ts']) { const s = text(f); assert.ok(!s.includes('Windows_NT'), `${f} still expects a COM call to work`); assert.match(s, /office_com|through\(/, `${f} does not know the refusal`); }
  assert.ok(!/h\.ask\('com'[^\n]*needs_approval/.test(text('hands-selftest.ts')));
});
