/**
 * What every script in tests/windows shares, so that it is safe and truthful on the owner's own laptop:
 * what may be printed, waiting for resting hands, and the few lines for docs/TESTED.md at the end.
 * Nothing here needs Windows: laptop.test.ts next to it runs on Linux. It has a folder of its own because every file directly in tests/windows must be a script that a workflow runs.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { mask, saidWords } from '../../../server/journal/words.ts';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Text this test did not make (a window, a document, a page, the clipboard, a question that quotes them): only how long it is and a short hash. Two runs can be compared, nothing can be read. */
export const sig = (x: unknown): string => { const t = typeof x === 'string' ? x : JSON.stringify(x) ?? String(x); return `[${[...t].length} letters, #${createHash('sha256').update(t).digest('hex').slice(0, 8)}]`; };
/** An answer of the helper as it may be printed: only its short codes and numbers. An answer can also carry the name and the fields of the window in front, and on the owner's laptop that could be a window of the owner. */
const CODES = new Set(['err', 'at', 'ok', 'done', 'why', 'said', 'after_ms', 'heard', 'clean', 'mustAsk', 'free', 'asked', 'fail', 'paused', 'stopped', 'watched', 'hook', 'own', 'owner', 'foreign', 'armed', 'settled', 'ms', 'full', 'bytes', 'mode', 'typed', 'gen', 'stale', 'total', 'ev', 'yes', 'via', 'front', 'code', 'signal']), plain = (v: unknown): boolean => typeof v !== 'string' || /^([a-z0-9_ .:+-]{0,48}|SIG[A-Z0-9]{2,8})$/.test(v); // a code or a few small words of the script, never a title
export const codes = (x: unknown, most = 170): string => (JSON.stringify(x, function (this: unknown, k: string, v: unknown) { if (k === '' || Array.isArray(this)) return plain(v) ? v : sig(v); return CODES.has(k) && plain(v) ? v : undefined; }) ?? String(x)).slice(0, most);
/** Marks words of the script itself inside a longer line, so they are printed as they are. */
export const own = (s: string): string => `\u0001${s.replace(/[\u0001\u0002]/g, '')}\u0002`;
const KEPT = /\u0001[^\u0002]*\u0002|\[\d+ letters, #[0-9a-f]{8}\]/g;
/** The script that runs, as text: a failure may print what stands in it, and nothing else. */
let text: string | undefined; const script = (): string => (text ??= (() => { try { return fs.readFileSync(process.argv[1] ?? '', 'utf8'); } catch { return ''; } })());
/** Sentences of Jarvis, of the helper and of Node that explain a failure. Their words are nobody's private text. */
const KNOWN = saidWords(`You used the mouse or keyboard, so I look again first. You took over, so I paused. You have control. That window runs as administrator, so Windows does not let me use it. Password, security and command windows are off limits for screen control.
  It runs with higher rights than I have, and Windows lets no ordinary program close such a window. Please close it yourself with the X at its top right. The screen is locked, or Windows is asking for permission. Windows kept another window in front. Another window came to the front while I was typing.
  Step was not done. steps done. Not finished: the field shows something else than I typed. I stopped there and do not type it again by myself. Please look at the field. The target changed. That is no longer on the screen. I cannot find that on the screen. The field did not take the cursor. It took too long.
  That yes was used already. What is filled in changed after you said yes. The screen helper stopped. I am starting it again. I cannot watch for your mouse and keyboard, so I do not touch anything. I lost sight of your mouse and keyboard for a moment, so I look again first. I lost sight of your mouse and keyboard in the middle of a step, so I stopped there. Other work used the screen in between. did not come to the front. It is still open. I got stuck. Stopped. refused
  Cannot read properties of undefined null reading. The database connection is not open. is not a function. timed out. aborted. wanted got match equal true false letters hwnd practice window helper watcher ticket approval paused unchanged`);
/** The owner moved: Jarvis rightly did nothing, and the sentence can be said again when the hands rest. */
export const MOVED = /You used the mouse or keyboard|You took over, so I paused/;
/** An error whose words are the script's own: printed as they are. */
export class Mine extends Error {}
/** A check that must not run here. The reason is said, nothing is touched, and it is not a failure. */
export class Skip extends Mine {}

/** A sentence of Jarvis, or the message of an error, as it may be printed: one line. What it quotes and what follows "match:", "covers it:" and "is here:" came from a window: a length and a hash, unless the script wrote it itself. Of the rest only everyday words, Jarvis's own and the script's own stay (the rule of Jarvis's journal, server/journal/words.ts). */
export function said(x: unknown, src = script()): string {
  const mine = new Set([...KNOWN, ...saidWords(src)]); let s = String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 3000);
  s = s.replace(/(["“])([^"“”\u0001\u0002]{1,600})(["”])/g, (all, a: string, t: string, b: string) => (t.length <= 120 && src.includes(t) ? own(all) : `${a}${sig(t)}${b}`));
  s = s.replace(/\b(Two things match|Something covers it|is here|the page did not load): (?![[\u0001])(.+)$/, (_, a: string, t: string) => `${a}: ${sig(t.replace(/[\u0001\u0002]/g, ''))}`);
  // A colon starts a new clause for the journal's rule, which keeps a capital letter only at the start.
  const clause = (p: string): string => p.split(/(:\s+)/).map((c, i) => (i % 2 ? c : (/^(\s*)([\s\S]*?)(\s*)$/.exec(c)!).slice(1).map((y, k) => (k === 1 && y ? mask(y, { mine }) : y)).join(''))).join('');
  const keep = s.match(KEPT) ?? [], out = s.split(KEPT).map(clause).reduce((a, p, i) => a + (i ? keep[i - 1]! : '') + p, '').replace(/[\u0001\u0002]/g, '');
  return out.length > 240 ? `${out.slice(0, 239)}…` : out;
}
/** Why a check failed, in one line that may be printed. What an assert looked at came from the screen: only its length and hash. What the script wanted is the script's own text. */
export function reason(e: unknown, src = script()): string {
  const m = e instanceof Error ? e.message : String(e);
  if (e instanceof Mine || (m.length <= 200 && !m.includes('\n') && src.includes(m))) return m.replace(/\s+/g, ' ').slice(0, 400); // words that stand in the script itself
  if (e instanceof assert.AssertionError && e.generatedMessage) {
    const got = (a: unknown): string => (a === null || ['number', 'boolean', 'undefined', 'bigint'].includes(typeof a) ? String(a) : sig(a));
    const want = (a: unknown): string => (a instanceof RegExp ? own(String(a)) : typeof a === 'string' ? (a.length <= 120 && src.includes(a) ? own(JSON.stringify(a)) : sig(a)) : got(a));
    return said(`wanted ${e.operator === 'match' ? 'a match for ' : e.operator === 'doesNotMatch' ? 'no match for ' : ''}${want(e.expected)}, got ${got(e.actual)}`, src);
  }
  return said(m, src);
}

export type Status = { owner?: number; foreign?: number; paused?: boolean; stopped?: boolean; err?: unknown };
/** A real hand. The practice window's "poke" is input of another program and is counted apart, as `foreign`. */
export const hand = (s: Status): number => Number(s.owner ?? 0);
/** Everything Jarvis itself takes for the owner. */
export const anyInput = (s: Status): number => Number(s.owner ?? 0) + Number(s.foreign ?? 0);
/** Who gave input between two answers of the helper: the owner's hand, another program that sends mouse or key input, or nobody the helper counted. Jarvis looks again after any of them; the summary says which it was. */
export const mover = (was: Status, now: Status): 'hand' | 'program' | 'nothing' => (now.err || was.err ? 'nothing' : hand(now) !== hand(was) ? 'hand' : anyInput(now) !== anyInput(was) ? 'program' : 'nothing');
/** Waits until mouse and keyboard have rested for `still` ms, and says so when they did not rest at once. Gives back how long it waited; -1: they never rested within `most` ms. */
export async function rest(status: () => Promise<Status>, o: { still?: number; most?: number; count?: (s: Status) => number; say?: (line: string) => void } = {}): Promise<number> {
  const still = o.still ?? 1500, most = o.most ?? 120_000, count = o.count ?? anyInput, say = o.say ?? ((l: string) => console.log(l)), t0 = Date.now(); let told = false;
  for (let n = NaN, since = t0; ; await sleep(Math.min(50, still))) {
    const s = await status().catch((): Status => ({ err: 'gone' })); if (s.err) return Date.now() - t0; // no helper to ask yet: nothing to wait for
    const k = count(s); if (k !== n) { if (!Number.isNaN(n)) { since = Date.now(); if (!told) { told = true; say('     PAUSE: the mouse or keyboard is in use. I wait until they rest.'); } } n = k; }
    if (Date.now() - since >= still) { if (told) say(`     they rest: going on after ${Math.round((Date.now() - t0) / 100) / 10} s.`); return Date.now() - t0; }
    if (Date.now() - t0 > most) return -1;
  }
}
/** Runs `f`. When a hand moved meanwhile, the result does not count, neither as held nor as failed: wait for rest, say so, run it again, `times` runs at most. `counts`: this result holds although a hand moved. */
export async function untouched<T>(status: () => Promise<Status>, f: () => Promise<T>, o: { still?: number; times?: number; count?: (s: Status) => number; say?: (line: string) => void; counts?: (r: T) => boolean; /** after the hands rest: lift the helper's pause, bring the own window back */ again?: () => Promise<unknown> } = {}): Promise<{ r: T; pauses: number; /** the hands never rested for one whole run */ disturbed: boolean }> {
  const count = o.count ?? hand, times = o.times ?? 3, say = o.say ?? ((l: string) => console.log(l)), ask = async (): Promise<number> => count(await status().catch((): Status => ({})));
  for (let n = 1, pauses = 0; ; n++) {
    const a = await ask(), r = await f(); if ((await ask()) === a || o.counts?.(r)) return { r, pauses, disturbed: false };
    pauses++; say(`     PAUSE: you used the mouse or keyboard during this check, so it does not count.${n < times ? ' I wait until they rest and run it again.' : ''}`); if (n >= times) return { r, pauses, disturbed: true };
    await rest(status, { ...(o.still === undefined ? {} : { still: o.still }), count, say: () => {} }); await o.again?.();
  }
}
/** The Office door (COM) is shut: Jarvis works Word and Excel by their own buttons. Refused is the right answer, with or without a yes. Something got through only when an answer has a value, no refusal at all, or a ticket that could open the door later. */
export const through = (r: Record<string, unknown>): boolean => !r.err || 'value' in r || !!r.ticket;

/* ---------- the owner's own windows: a script works only in windows that were not open when it started ---------- */
export type Seen = { hwnd: number; app: string; title: string; class?: string };
export const PAD = /^notepad\.exe$/i, DIR = /^explorer\.exe$/i, SET = /^(applicationframehost|systemsettings)\.exe$/i, CALC = /^(calculatorapp|applicationframehost|win32calc|calc)\.exe$/i;
/** The frame of Store programs holds Settings and others too, so the name must say that it is the Calculator. */
export const isCalc = (w: Seen): boolean => CALC.test(w.app) && /calc/i.test(`${w.app} ${w.title}`);
/** Sentences that work in the window in front, whatever it is. */
const HERE = /^(type |save it|close this window$|select all|copy$|paste$|make a new folder called |rename it to |switch windows$|click |scroll )/;
/** Sentences that name a program. If the owner had that program open before the script started, his own window could be meant. */
const NAMED: [RegExp, (w: Seen) => boolean, string][] = [[/notepad/i, (w) => PAD.test(w.app), 'Notepad'], [/calculator/i, isCalc, 'Calculator'], [/\bpaint\b/i, (w) => /^mspaint\.exe$/i.test(w.app), 'Paint'], [/settings|about this pc/i, (w) => SET.test(w.app) && /settings/i.test(w.title), 'Settings'], [/task manager/i, (w) => /^taskmgr\.exe$/i.test(w.app), 'Task Manager'], [/control panel/i, (w) => DIR.test(w.app) && /control panel/i.test(w.title), 'Control Panel']];
export const NOPAD = 'Notepad did not come up with an empty tab at the start, so nothing is typed or saved in it';
const yours = (f?: Seen): string => (f ? `a window of yours (${f.app})` : 'not a window'); // the program's name, never the title
/** `first`: the windows that were open before the script started: they are the owner's. `pad` false: Notepad did not come up with one empty tab, so what it shows is the owner's too, although the script started it. */
export type Desk = { front?: Seen | undefined; all: Seen[]; first: ReadonlySet<number>; pad?: boolean };
/** Why a sentence must not be said to Jarvis on the owner's laptop right now. '' = it may be said. */
export function keepOff(text: string, o: Desk): string {
  const f = o.front;
  for (const [re, is, name] of NAMED) if (re.test(text) && o.all.some((w) => o.first.has(w.hwnd) && is(w))) return `${name} was open before the test, and "${text}" could mean your own window. Close ${name} and run again.`;
  if (o.pad === false && (/notepad/i.test(text) || (HERE.test(text) && !!f && PAD.test(f.app)))) return NOPAD;
  return HERE.test(text) && (!f || o.first.has(f.hwnd)) ? `"${text}" works in the window in front, and that is ${yours(f)}: I leave it alone` : '';
}
/** The same for the steps of one screen_do call: they work in the window that the first step names, or else in the window in front. */
export function stepsOff(s0: Record<string, unknown>, o: Desk): string {
  if (s0.do === 'app') return keepOff(`open ${String(s0.name)}`, o); if (s0.do === 'open') return '';
  const t = s0.windowId === undefined ? o.front : o.all.find((w) => String(w.hwnd) === String(s0.windowId));
  if (!t || o.first.has(t.hwnd)) return `the steps work in ${s0.windowId === undefined ? 'the window in front' : 'a window'}, and that is ${yours(t)}: I leave it alone`;
  return o.pad === false && PAD.test(t.app) ? NOPAD : '';
}
/** The new Notepad comes back with the tabs of last time, and they are the owner's. It counts as empty, and so as the script's own, only with one tab, no name and no text. `look`: what Jarvis reads in that window (lookText). */
export function emptyNotepad(title: string, look: string): { empty: boolean; tabs: number } {
  const l = look.split('\n'), tabs = l.filter((x) => /^\[[^\]]*\] tab "/.test(x)).length, text = l.some((x) => /^\[[^\]]*\] (document|edit|textbox) "[^\n]* = "/.test(x));
  return { empty: /^\W*untitled\b/i.test(title) && tabs <= 1 && !text, tabs };
}
/** How many steps of a screen_do call are done, from Jarvis's own first line: "2 of 3 steps done. ..." or, without a count, "Step 3 (type) was not done: ...". Only the steps after them may be sent again. */
export const stepsDone = (head: string): number => (/^(\d+) of \d+ steps done/.test(head) ? +/^(\d+) of/.exec(head)![1]! : Math.max(0, +(/^Step (\d+) /.exec(head)?.[1] ?? 1) - 1));

/** The first words of a script: what it does on the screen, and for about how long mouse and keyboard must rest. */
export function announce(name: string, o: { about: string; does: string; /** false: it sends no mouse or key input */ hands?: boolean; /** with hands false: what the owner should still mind, as whole sentences (a window of the test that comes to the front and takes what is typed) */ mind?: string }, say: (line: string) => void = (l) => console.log(l)): void {
  say(`\n${name}: ${o.does} It takes about ${o.about}.`);
  say(o.hands === false ? `It does not use the mouse or the keyboard${o.mind ? `. ${o.mind}` : ', so you can go on working.'}` : `Please let mouse and keyboard rest for about ${o.about}. I start when they are still. If you use them in between, I pause, say so, and go on when they rest.`);
  say('Text of your own windows and documents is never printed: only its length and a short hash.\n');
}

/** A line of the script's own material (a path of its temporary folder, the output of a program it started) without the name of the computer, of its owner and of the home folder. */
export function hide(s: string): string {
  let t = s.split(os.homedir()).join('[home]').split(os.homedir().replace(/\\/g, '/')).join('[home]').replace(/\b[A-Za-z]:[\\/]Users[\\/][^\\/\s"']+/gi, '[home]'); // the folder first, then the bare names as whole words
  for (const [x, y] of [[os.hostname(), '[computer]'], [os.userInfo().username, '[owner]']] as const) if (x.length >= 3) t = t.replace(new RegExp(`(?<![A-Za-z0-9])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'gi'), y);
  return t;
}
/** Windows as they may be printed: the program's name, and the title only of the test's own programs. The other windows are the owner's: a length and a hash. */
export const wins = (l: readonly { app?: unknown; name?: unknown; title?: unknown }[], ours = /^(jarvis|testapp)(\.exe)?$/i): string => l.map((w) => { const a = String(w.app ?? w.name ?? '?'); return `${a} ${ours.test(a) ? JSON.stringify(w.title ?? '') : sig(String(w.title ?? ''))}`; }).join(' | ') || 'no window';
export type Row = { name: string; state: 'ok' | 'failed' | 'skipped'; why: string };
/** Counts the checks of one script and writes the few lines for docs/TESTED.md. */
export class Tally {
  rows: Row[] = []; /** how often it waited for the owner's hands */ pauses = 0; /** what it could not close or put back, each as a whole plain sentence */ left: string[] = []; /** what else the owner should know about this run */ notes: string[] = [];
  constructor(readonly script: string, /** the word for a check that went well: "held" for attacks, "ok" or "worked" elsewhere */ private good = 'ok') {}
  add(name: string, state: Row['state'], why = ''): void { this.rows.push({ name, state, why }); }
  count(state: Row['state']): number { return this.rows.filter((r) => r.state === state).length; }
  get failed(): number { return this.count('failed'); }
  /** Names of checks and reasons are the script's and Jarvis's own words; what was read from the screen is in them only as a length and a hash. The name of the computer, of its owner and of the home folder never appear. */
  lines(): string[] {
    const line = (s: string): string => { const t = hide(s.replace(/\s+/g, ' ').trim()); return t.length > 300 ? `${t.slice(0, 299)}…` : t; };
    const n = this.pauses, head = `${this.script}, ${new Date().toISOString().slice(0, 10)}, ${process.platform === 'win32' ? `Windows ${os.release()}` : os.platform()}: ${this.count('ok')} ${this.good}, ${this.failed} failed, ${this.count('skipped')} skipped${n ? `, paused ${n} time${n === 1 ? '' : 's'} for your mouse or keyboard` : ''}`;
    return ['--- for docs/TESTED.md (nothing private in it) ---', head, ...this.rows.filter((r) => r.state !== 'ok').map((r) => `${r.state}: ${r.name}${r.why ? `: ${r.why}` : ''}`), ...this.left.map((x) => `left for you: ${x}`), ...this.notes.map((x) => `note: ${x}`), '---'].map(line);
  }
  /** The lines went out: no second copy at the very end. */ printed = false;
  print(): void { this.printed = true; console.log(`\n${this.lines().join('\n')}`); }
}

/** A fault outside every check, in one line: its message filtered like every other (an error can quote the window in front), and where in Jarvis's own files it came from. No folder of the owner is in it. */
export function crashLine(e: unknown, src = script()): string {
  const at = (e instanceof Error ? e.stack ?? '' : '').split('\n').filter((l) => /^\s+at /.test(l)).map((l) => /(?<=[\\/])((?:server|tests|shared|scripts|native|ui)[\\/][^\s():]+):(\d+)/.exec(l)) /* a folder of Jarvis, not the end of the name of the folder Jarvis lies in */.filter((m) => m !== null).slice(0, 3).map((m) => `${m[1]!.replace(/\\/g, '/')}:${m[2]}`);
  return `${reason(e, src)}${at.length ? ` (at ${at.join(' < ')})` : ''}`;
}
/** Such a fault must not end a script without its summary: on the laptop screen-live.ts broke at its very end (26 Dec 2026), and nothing was left to paste into the plan. `tidy` ends what the script itself started (its own programs by their process id, its own folder) and puts back what it changed; it gets `wait` ms. Ctrl+C is the owner's own stop: the same tidying and the same lines, so a run that was stopped says what it left behind. Call it once, before the first check. */
export function lastWords(tally: Tally, tidy?: () => unknown, wait = 8000): void {
  let over = false; // a second fault while tidying must not print the lines twice, and must not end the script before they are printed
  const end = (code: number): void => { if (over) return; over = true; const twice = tally.printed && code === 130; /* Ctrl+C after the lines were printed: nothing new to say */ void Promise.race([Promise.resolve().then(tidy).catch(() => {}), sleep(wait)]).then(() => { if (!twice) tally.print(); process.exit(code); }); };
  for (const ev of ['uncaughtException', 'unhandledRejection'] as const) process.on(ev, (e: unknown) => { if (!over) { tally.add('the script itself', 'failed', `it broke outside a check: ${crashLine(e)}`); if (tally.printed) tally.notes.push('the script broke after it had printed its lines, while it was closing: these lines replace the ones above'); } end(1); });
  process.on('SIGINT', () => { if (!over && !tally.printed) tally.notes.push('stopped with Ctrl+C before its end: the checks that are not counted above did not run'); end(130); });
  // The last net: a script that ends some other way (a wait that nothing answers any more, an early exit) still leaves its lines. Only plain printing is possible this late.
  process.on('exit', (code) => { if (tally.printed) return; tally.notes.push(`the script ended before its last line${code ? ` (exit code ${code})` : ''}: the checks that are not counted above did not run`); tally.print(); });
}

/* ---------- programs: what ran before a script started is the owner's ---------- */
/** The process ids in an answer of Windows' own `tasklist /fo csv /nh`. A line that is no row of it (the sentence "no tasks are running", in any language) counts as nothing. */
export const pidsIn = (csv: string): number[] => csv.split('\n').map((l) => +(/^"[^"]*","(\d+)"/.exec(l.trim())?.[1] ?? 0)).filter((n) => n > 0);
const tasklist = (image: string): number[] => pidsIn(execFileSync('tasklist', ['/fi', `imagename eq ${image}`, '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true, timeout: 20_000 }));
/** Remembers which programs of some names ran when the script started. A script ends, by its process id, only what came after. When Windows cannot say what ran before, nothing counts as the script's own. */
export class Before {
  private had: Set<number> | undefined;
  constructor(private images: readonly string[], private list: (image: string) => number[] = tasklist) { try { this.had = new Set(images.flatMap((i) => list(i))); } catch { this.had = undefined; } }
  /** One of them ran before, or Windows could not say: the owner may be using it. */
  get ran(): boolean { return !this.had || this.had.size > 0; }
  /** The process ids that came after the start. */
  mine(): number[] { if (!this.had) return []; try { return this.images.flatMap((i) => this.list(i)).filter((p) => !this.had!.has(p)); } catch { return []; } }
}
