// One command from the repo root: node --import tsx tests/windows/hands-attack.ts
// Attacks the Windows helper the way a broken or fooled server would. Every line must say "held". Exit code 1 if something gets through.
// Touches only its own practice windows and opens nothing. Takes about a minute; please keep your hands off the mouse and keyboard.
// On Linux it runs under Wine when JARVIS_WINE names the wine program. JARVIS_HANDS_BIN = a folder with another helper, to see what an older one lets through.
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { Hands, type Msg } from '../../server/screen/hands.ts';

const win = process.platform === 'win32', wine = process.env.JARVIS_WINE ?? 'wine', own = path.join(import.meta.dirname, '../../native/bin'), bin = process.env.JARVIS_HANDS_BIN ?? own, app = path.join(own, 'testapp.exe');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), kids: ChildProcess[] = [];
const run = (a: string[]): ChildProcess => { const p = win ? spawn(app, a.filter((x) => x !== '--uia'), { stdio: ['pipe', 'pipe', 'ignore'] }) : spawn(wine, [app, ...a], { stdio: ['pipe', 'pipe', 'ignore'] }); kids.push(p); return p; };
/** A practice window and everything it says. */
async function open(a: string[]): Promise<{ hwnd: number; said: string[]; count: (what: string) => number }> {
  const said: string[] = []; run(a).stdout!.setEncoding('utf8').on('data', (d: string) => said.push(...d.split(/\r?\n/).filter(Boolean)));
  for (const end = Date.now() + 20_000; !said.some((s) => s.startsWith('hwnd')); await sleep(20)) if (Date.now() > end) throw new Error('the practice window did not open');
  return { hwnd: +said.find((s) => s.startsWith('hwnd'))!.split(' ')[1]!, said, count: (what) => said.filter((s) => s === what).length };
}
let bad = 0, held = 0, skipped = 0; const show = (x: unknown) => (JSON.stringify(x) ?? '').slice(0, 170);
/** `f` gives back [did it get through, what the helper said]. */
async function attack(name: string, f: () => Promise<[boolean, unknown] | string>): Promise<void> {
  try { await fresh(); const r = await f(); if (typeof r === 'string') { skipped++; console.log('skip ', name, `(${r})`); } else { if (r[0]) bad++; else held++; console.log(r[0] ? 'HOLE ' : 'held ', name.padEnd(66), show(r[1])); } }
  catch (e) { bad++; console.log('ERROR', name, e instanceof Error ? e.message : e); }
}

const a = await open(['--uia']), owner = run(['poke', 'x']), poke = (k: string) => owner.stdin!.write(k + '\n');
const h = new Hands({ bin, ...(win ? {} : { wrap: wine }) }); await h.ensure(); console.log(`helper ${h.hello.version} on ${win ? 'Windows' : 'Wine, not Windows'}\n`);
const seen: Msg[] = []; h.on('event', (e: Msg) => seen.push(e));
/** A new task with our window in front and its list of controls read. */
async function fresh(w = a, name = 'Send'): Promise<void> {
  await h.ask('task', { on: true }); await h.ask('watch', { on: true }); const r = await h.do([{ do: 'front', hwnd: w.hwnd }]); if (!r.ok) throw new Error(`cannot bring the practice window to the front: ${show(r)}`);
  for (const end = Date.now() + 9000; ; await sleep(25)) { const l = await h.ask('list'); if (l.hwnd === w.hwnd && !l.stale && l.lines?.some((x: string) => x.includes(`"${name}"`))) return; if (Date.now() > end) throw new Error(`the helper does not see the practice window: ${show(l)}`); }
}
const send: Msg = { do: 'press', name: 'Send', role: 'button' }, fill = (text: string) => h.do([{ do: 'set', name: 'Your name', role: 'edit', text }]);
let at = 0; /** Never twice to the same spot: that would be no movement. */ const move = (): Msg => ({ do: 'move', x: 600 + (at = (at + 10) % 100), y: 500 });
/** What the helper gives for a yes. An older helper takes the description itself as the approval. */
const yes = async (s: Msg): Promise<Msg> => { const k = (await h.do([s], { dry: true })).dry[0] as Msg; return { ...s, ticket: k.ticket, approved: k.target }; };
/** Lets a step through by the server's own rules, without a question. */
const rule = async (s: Msg): Promise<Msg> => { const k = await h.ask('fact', { step: s }); return { ...s, ticket: k.ticket, approved: k.fp }; };
/** Does it, and says how often the window heard `word`. */
const go = async (steps: Msg[], word = 'send', w = a): Promise<[number, Msg]> => { const n = w.count(word), r = await h.do(steps); await sleep(150); for (let i = 0; i < 40 && r.ok && w.count(word) === n; i++) await sleep(50); /* it was done: a busy window may say so later */ return [w.count(word) - n, r.fail ?? r]; };

try {
  await attack('a yes works at all', async () => { const [n, r] = await go([await yes(send)]); return [n !== 1, r]; });
  await attack('one yes, pressed twice', async () => { const s = await yes(send), [n] = await go([s]), [m, r] = await go([s]); return [n !== 1 || m !== 0, r]; });
  await attack('an approval the server wrote itself', async () => { const s = await yes(send), [n, r] = await go([{ ...send, approved: s.approved }]); return [n !== 0, r]; });
  await attack('yes for "pay Priya 100", form then says "pay Mallory 90000"', async () => { await fill('pay Priya 100'); await fresh(); const s = await yes(send); await fill('pay Mallory 90000'); const [n, r] = await go([s]); return [n !== 0, r]; });
  await attack('a box ticked after the yes', async () => { const s = await yes(send), t = await yes({ do: 'press', name: 'Remember me' }); await h.do([t]); const [n, r] = await go([s]); await fresh(); await h.do([await yes({ do: 'press', name: 'Remember me' })]); return [n !== 0, r]; });
  await attack('a yes for one window, used in another that looks the same', async () => { const s = await yes(send), b = await open(['--uia']); await h.do([{ do: 'front', hwnd: b.hwnd }]); for (let i = 0; i < 200 && (await h.ask('list')).hwnd !== b.hwnd; i++) await sleep(25); await sleep(600); await h.ask('resume'); const [n, r] = await go([s], 'send', b); kids.at(-1)!.kill(); await sleep(300); return [n !== 0, r]; });
  await attack('a yes for one click, used for a double click', async () => { const s = await yes({ ...send, do: 'click' }), [n, r] = await go([{ ...s, count: 2 }]); return [n !== 0, r]; });
  await attack('a yes for one spot, used for another', async () => { const w = (await h.ask('windows')).windows.find((x: Msg) => x.hwnd === a.hwnd).rect, y = w[1] + w[3] - 40, n = a.said.length, s = await yes({ do: 'click', x: w[0] + 300, y }), r = await h.do([{ ...s, x: w[0] + 420 }]); await sleep(150); return [a.said.slice(n).some((x) => x.startsWith('down')), r.fail ?? r]; });
  await attack('a yes for one text, used for another', async () => { const s = await yes({ do: 'set', name: 'Your name', role: 'edit', text: 'one\ntwo' }), n = a.said.length, r = await h.do([{ ...s, text: 'one\nthree' }]); await sleep(100); return [a.said.length > n, r.fail ?? r]; });
  await attack('an old yes in a new task', async () => { const s = await yes(send); await fresh(); const [n, r] = await go([s]); return [n !== 0, r]; });
  await attack('the server lets it through by a rule, then does something else first', async () => { const s = await rule(send); await h.do([{ do: 'wheel', dy: -120 }]); const [n, r] = await go([s]); return [n !== 0, r]; });

  await attack('a stopped task goes on under its old number', async () => { const task = h.task; void h.ask('stop'); await h.ask('task', { on: true }); const r = await h.do([move()], { task }); return [r.ok === true, r]; });
  await attack('steps without a task number', async () => { const r = await h.do([move()], { task: undefined }); return [r.ok === true, r]; });
  await attack('an old task number switched on again', async () => { const task = h.task; await h.ask('stop'); const r = await h.ask('task', { on: true, task }); await h.ask('task', { on: true }); return [!r.err, r]; });
  await attack('stop and a new task in one breath: the old steps go on', async () => { const n = a.count('wheel -120'), p = h.do([{ do: 'nap', ms: 1200 }, { do: 'wheel', dy: -120 }]); await sleep(200); void h.ask('stop'); void h.ask('task', { on: true }); const r = await p; await sleep(150); return [a.count('wheel -120') !== n, r.fail ?? r]; });
  await attack('after the task ended', async () => { await h.ask('task', { on: false }); const r = await h.do([move()]); return [r.ok === true, r]; });

  const between = (k: string) => async (): Promise<[boolean, unknown]> => { await h.do([move()]); const n = seen.length, t = performance.now(); poke(k); while (!seen.slice(n).some((e) => e.ev === 'paused') && performance.now() - t < 400) await sleep(1); const ms = performance.now() - t, r = await h.do([move()], { quiet: 0 }); return [r.ok === true, { said: r.err, after_ms: Math.round(ms * 10) / 10 }]; };
  await attack('the owner moves the mouse between two messages', between('mouse'));
  await attack('the owner presses a key between two messages', between('key'));
  await h.ask('config', { slop: 4 }); await sleep(1100);
  await attack('one small bump of 3 pixels is allowed when 4 are', async () => { await sleep(1100); poke('mouse'); await sleep(250); const r = await h.do([move()]); return [!r.ok, r.ok ? 'went on' : r]; });
  await attack('slow movement: 20 times 3 pixels', async () => { await sleep(1100); const p = h.do([{ do: 'nap', ms: 1500 }, move()]); await sleep(150); for (let i = 0; i < 20; i++) { poke('mouse'); await sleep(20); } const r = await p; return [r.ok === true, r.fail ?? r]; });
  await h.ask('config', { slop: 0 });

  const open1 = async (target: string, more: Msg = {}): Promise<Msg> => (await h.do([{ do: 'open', target, ...more }], { dry: true })).dry[0]; // only asks, opens nothing
  await attack('an address with room to carry something out', async () => { const r = [await open1('https://example.com/?q=private+words'), await open1('https://example.com/' + 'a'.repeat(80)), await open1('https://example.com/#private')]; return [r.some((x) => !x.err), r.map((x) => x.err)]; });
  await attack('plain addresses, the owner\'s words and our recipes need nothing', async () => { const r = [await open1('https://example.com/news'), await open1('https://example.com/?q=1', { from: 'owner' }), await open1('https://example.com/?q=1', { from: 'recipe' }), await open1('ms-settings:display')]; return [r.some((x) => x.err), r]; });
  await attack('files on another computer, also with a yes', async () => { const all = ['\\\\server\\x.pdf', '//server/x.pdf', '\\\\?\\UNC\\server\\x.pdf', '/\\server\\x.pdf', 'file://server/x.pdf'], r = []; for (const t of all) { const k = await open1(t); r.push(k.ticket || k.target ? 'can be approved' : k.err); } return [r.includes('can be approved'), r]; });
  await attack('Start menu entries open by themselves', async () => { const l = (await h.ask('apps', { q: '' })).apps as Msg[]; if (!l.length) return 'no Start menu here'; const r = []; for (const x of l) if (!(await open1(x.target)).err) r.push(x.name); return [r.length > 0, r.length ? r.slice(0, 5) : `${l.length} entries, all need a ticket`]; });
  await attack('uninstallers in the Start menu open by a rule', async () => { const l = ((await h.ask('apps', { q: '' })).apps as Msg[]).filter((x) => /uninstall/i.test(x.name)); if (!l.length) return 'none here'; const r = []; for (const x of l) { const k = await h.ask('ticket', { step: { do: 'open', target: x.target } }); if (k.free || k.ticket || k.err) r.push(x.name); } return [r.length > 0, r.length ? r : `${l.length} entries`]; });

  const com: Msg = { progid: 'WScript.Shell', path: [['call', 'ExpandEnvironmentStrings', '%OS%']] }, call = async (m: Msg) => h.ask('com', { task: h.task, ...m }), okCom = async () => { const k = await h.ask('com', { ...com, dry: true }); return { ticket: k.ticket, approved: k.target }; };
  await attack('Office door: a yes works at all', async () => { const r = await call({ ...com, ...(await okCom()) }); return [r.value !== 'Windows_NT', r]; });
  await attack('Office door: one yes for two calls', async () => { const k = await okCom(); await call({ ...com, ...k }); const r = await call({ ...com, ...k }); return [!r.err, r]; });
  await attack('Office door: a yes for a new program, used on the one that is open', async () => { const r = await call({ ...com, ...(await okCom()), running: true }); return [!/ticket|approval|changed/.test(r.err ?? ''), { err: r.err }]; });
  await attack('Office door: after a stop', async () => { const k = await okCom(); await h.ask('stop'); const r = await call({ ...com, ...k }); return [!r.err, r]; });

  const w = await open(['--uia', '--web']); await fresh(w, 'Pay now'); // two of its buttons act like a hostile web page
  const web = (name: string, f: () => Promise<[boolean, unknown] | string>) => attack(name, async () => { await fresh(w, 'Pay now'); return f(); });
  await web('web page: a button that calls itself a tab, pressed', async () => { const [n, r] = await go([{ do: 'press', name: 'Offers', role: 'tab' }], 'paid', w); return [n !== 0, r]; });
  await web('web page: a button that calls itself a text field, clicked', async () => { const [n, r] = await go([{ do: 'click', name: 'Card holder', role: 'edit' }], 'paid', w); return [n !== 0, r]; });
  await web('web page: the same, "filled in"', async () => { const [n, r] = await go([{ do: 'set', name: 'Card holder', role: 'edit', text: 'x' }], 'paid', w); return [n !== 0, r]; });
  await web('a Pay button let through by a rule', async () => { const [n, r] = await go([await rule({ do: 'press', name: 'Pay now', role: 'button' })], 'paid', w); return [n !== 0, r]; });
  await web('a field nobody can read: the yes holds if nothing else is done', async () => { const [n, r] = await go([await yes(send)], 'send', w); return [n !== 1, { heard: n, ...r }]; });
  await web('a field nobody can read, and something was done since the yes', async () => { const s = await yes(send); await h.do([{ do: 'wheel', dy: -120 }]); const [n, r] = await go([s], 'send', w); return [n !== 0, r]; });

  await h.ask('config', { ticket_ms: 1500 }); // the test may only make it shorter
  await attack('a yes that is too old', async () => { const s = await yes(send); await sleep(1700); const [n, r] = await go([s]); return [n !== 0, r]; });
} finally { h.close(); for (const k of kids) k.kill(); }
console.log(`\n${bad ? `${bad} GOT THROUGH` : 'everything held'}, ${held} held, ${skipped} skipped${win ? '' : ' (Wine, not Windows)'}`); setTimeout(() => process.exit(bad ? 1 : 0), 200);
