// What the scripts in tests/windows may print and how they wait for the owner's hands, tried on Linux. The scripts themselves need Windows; the last tests read their text for the faults found on the owner's laptop on 26 Dec 2026.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Hands } from '../../../server/screen/hands.ts';
import { FakeDesk } from '../../screen/fake-desk.ts';
import { announce, codes, Mine, MOVED, reason, rest, said, sig, Skip, Tally, through, untouched } from './laptop.ts';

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

test('the lines for docs/PLAN.md: counts, the failed checks with one line each, nothing private', () => {
  const t = new Tally('programs-live.ts', 'worked'), me = os.userInfo().username, home = os.homedir(); t.add('Notepad: open and write (said)', 'ok'); t.add('Sound: volume', 'ok', 'works, 20');
  t.add('Notepad: save (said)', 'failed', `no file in ${path.join(home, 'Documents', 'x.txt')} of ${me} on ${os.hostname()}\nsecond line ${'y'.repeat(400)}`); t.add('Windows: show the desktop (said)', 'skipped', 'it would minimise your own windows'); t.pauses = 2; t.left.push('Task Manager');
  const l = t.lines(), all = l.join('\n'); assert.match(l[1]!, /^programs-live\.ts, \d{4}-\d\d-\d\d, .*: 2 worked, 1 failed, 1 skipped, paused 2 times/);
  assert.ok(l.some((x) => /^failed: Notepad: save \(said\): no file in /.test(x)) && l.some((x) => x === 'skipped: Windows: show the desktop (said): it would minimise your own windows') && l.some((x) => /^left open: Task Manager/.test(x)), all);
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
  out.length = 0; announce('y.mjs', { about: 'a minute', does: 'Starts Jarvis.', hands: false }, (l) => out.push(l)); assert.match(out.join('\n'), /does not use the mouse or the keyboard/);
});

/* ---------- the scripts themselves: they cannot run here, so their text is read ---------- */
const dir = path.join(import.meta.dirname, '..'), scripts = fs.readdirSync(dir).filter((f) => /\.(ts|mjs)$/.test(f)), text = (f: string): string => fs.readFileSync(path.join(dir, f), 'utf8');
test('every script says how long the hands must rest, and ends with the lines for docs/PLAN.md', () => {
  assert.ok(scripts.length >= 14); for (const f of scripts) { const s = text(f); assert.match(s, /lib\/laptop\.ts/, `${f} does not use lib/laptop.ts`); assert.match(s, /\bannounce\(/, `${f} does not say what it will do`); assert.match(s, /\.print\(\)/, `${f} prints no summary`); }
});
test('what was made for GitHub\'s machines runs only there', () => {
  const p = text('programs-live.ts'); assert.ok(!/^\s*await calm\(\);/m.test(p) && /if \(process\.env\.CI\) await calm\(\)/.test(p), 'programs-live.ts hides windows on a laptop');
  for (const f of scripts) for (const l of text(f).split('\n')) if (/Set-DisplayResolution|ChangeDisplaySettings|Stop-Process|taskkill/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l)) assert.match(l, /process\.env\.CI|\bpid\b|\.pid\b|mine\b/, `${f} changes the screen or ends programs that may be the owner's: ${l.trim().slice(0, 120)}`);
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
