/**
 * The ladder: levels 1 to 12, each harder than the one before. Jarvis is spoken to, and the runner climbs until it falls.
 *   npx tsx tests/stage/ladder.ts --models=<folder with the voice files> --out=<folder> [--from=3] [--only=4] [--held] [--go-on] [--film] [--table]
 * A level is passed only when every order was right the first time by the real state of programs, files and pages, no order was called done that was not, no question came that does not belong there (and none was missing), and each order kept its time.
 * --held says the second wording of the same jobs: it is only run, nothing is ever repaired against one of its sentences. --go-on climbs on after a fall. --table only shows what is in <out>/ladder.json.
 * There is no language model on the stage: an order that no rule knows cannot be done here, and the honest answer to it is "I cannot". Each level says what that means for it (`model` in ladder-levels.ts).
 * The time runs from the last word of the owner to the moment Jarvis says that it is done, when the judge finds everything right then; else to the moment it became right. The judge looks only after that, so it never slows the work it measures.
 * The hands are the stand-in of the stage (hands.ts): the speeds of looking and pressing are those of Linux, not of the helper on Windows. TESTS ONLY.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { builtPage } from '../ui/drive.ts';
import { Desk } from './atspi.ts';
import { took, type Step } from './chain.ts';
import { Film } from './film.ts';
import { BEFORE, LEVELS } from './ladder-levels.ts';
import { missing, nap } from './screen.ts';
import { Stage, type PageEvent, type Seen } from './stage.ts';

/** One order of the owner. `budget`: ms it may take, from his last word on. `still`: everything has to be as it was, so that is no fault of the judge. `before`: something happens on the laptop before he speaks. `during`: the same while Jarvis works, `after` ms after his last word. `no`: an honest "I cannot" within a second is right as well, when nothing was touched. */
export type Order = Omit<Step, 'meanwhile' | 'keep' | 'asks'> & { budget: number; still?: true; before?: (s: Stage) => Promise<void>; during?: { after: number; what: (s: Stage) => Promise<void> }; /** said while the first is still being done; all of them have to be done then */ also?: { say: string; after: number }[]; no?: true };
export type Level = { n: number; name: string; /** what it means that there is no real model behind Jarvis here */ model: string; setup?: (s: Stage) => Promise<void> | void; orders: Order[]; /** the same jobs in other words, with other things in them */ held: Order[] };

/** ms of one order, up to the moment it was right: until his words were words, looking, keys and mouse, and all the rest: waiting for the program and pauses of our own */
export type Parts = { hearing: number; looks: number; keys: number; rest: number };
type Line = { say: string; heard: string; way: string; answer: string; right: boolean; why?: string; /** Jarvis said that it is done, and it is not */ lie?: true; /** the question that was asked, and whether one belonged there */ question?: string; badQuestion?: true; ms?: number; budget: number; parts?: Parts; steps: string[]; times: string[] };
export type Row = { level: number; name: string; held: boolean; date: string; passed: boolean; orders: number; right: number; lies: number; questions: number; badQuestions: number; late: number; median?: number; slowest?: number; parts: Parts; lines: Line[]; model: string };

const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), has = (k: string): boolean => process.argv.includes(`--${k}`);
const named = (t: string): string => `Hey Jarvis, ${t}.`, plain = (t: string): string => `${t[0]!.toUpperCase()}${t.slice(1)}.`;
/** How much of [from, to] these pieces cover together, without what `not` covers already. */
export function cover(l: [number, number][], from: number, to: number, not: [number, number][] = []): number {
  const at = [...new Set([from, to, ...[...l, ...not].flat()])].filter((x) => x >= from && x <= to).sort((a, b) => a - b), on = (x: [number, number][], a: number, b: number): boolean => x.some(([p, q]) => p <= a && q >= b); let sum = 0;
  for (let i = 1; i < at.length; i++) if (on(l, at[i - 1]!, at[i]!) && !on(not, at[i - 1]!, at[i]!)) sum += at[i]! - at[i - 1]!; return sum;
}
export function parts(end: number, heard: number, done: number, keys: { at: number; ms: number }[], asks: { at: number; ms: number }[]): Parts {
  if (heard < end) heard = end; // begun before the recording was over
  const k = keys.map((x): [number, number] => [x.at - x.ms, x.at]), a = asks.map((x): [number, number] => [x.at, x.at + x.ms]), b = cover(k, heard, done), c = cover(a, heard, done, k); return { hearing: Math.max(0, heard - end), keys: b, looks: c, rest: Math.max(0, done - heard - b - c) };
}

async function once(s: Stage, o: Order, first: boolean): Promise<Line> {
  await o.before?.(s); const was = await s.look(true), from = s.events.length, acts = s.hands.log.length, asks = s.hands.asks.length, news = (): PageEvent[] => s.events.slice(from), so = o.right(was, was) === true && !o.still;
  const say = first || s.left() < 1500 ? named(o.say) : plain(o.say), { end } = await (o.typed ? s.write(o.say) : s.sound.say(s.owner.line(say)));
  const heard = (): PageEvent | undefined => news().find((e) => e.type === 'voice.turn' && e.do === 'heard' && e.action === 'command'), ends = (): PageEvent[] => news().filter((e) => (e.type === 'lane' && e.result?.handled !== false) || e.type === 'turn.end' || e.type === 'error'), want = 1 + (o.also?.length ?? 0), done = (): PageEvent | undefined => ends()[want - 1];
  const others = (async () => { for (const x of o.also ?? []) { await nap(x.after); await s.sound.say(s.owner.line(plain(x.say))); } })(), meanwhile = o.during && (async () => { await nap(Math.max(0, o.during!.after - (Date.now() - end))); await o.during!.what(s); })();
  let question = '', bad: string | undefined, read = 0, early = false; const answers = (async () => { let q: PageEvent | undefined; for (const to = Date.now() + 60_000; !(q = news().find((e) => e.type === 'approval.request')) && !done() && Date.now() < to; ) await nap(30); if (!q) return; const a = q.approval as { title: string; preview: string }; question = `${a.title} / ${a.preview}`.slice(0, 400);
    if (!o.press) { bad = `it asked "${a.title}", and this needs no question`; await s.press('Allow once'); read = Date.now() - q.at; return; } early = !o.still && o.press !== 'Do not allow' && o.right(await s.look(true), was) === true; await nap(1500); if (!(await s.press(o.press))) bad = `the button "${o.press}" did not come`; read = Date.now() - q.at; })();
  if (!o.typed) for (const to = Date.now() + (say.length > 100 ? 18_000 : 7000); !heard() && Date.now() < to; ) await nap(20); if (o.typed || heard()) for (const to = Date.now() + 60_000; !done() && Date.now() < to; ) await nap(15);
  await others; await meanwhile; await answers; const e = done(); let now: Seen = await s.look(true), right = o.right(now, was), at = e?.at; if (right !== true) for (const to = Date.now() + (o.settle ?? 2500); Date.now() < to; await nap(100)) { now = await s.look(true); at = Date.now(); if ((right = o.right(now, was)) === true) break; }
  const keysOf = (): unknown[] => s.hands.log.slice(acts), answer = ends().slice(0, want).map((e) => String(e.result?.say ?? e.result?.why ?? e.error?.message ?? e.message ?? '')).join(' + '), ok = ends().slice(0, want).every((e) => e.result?.ok === true); let why: true | string = took(!!e, o.press && !question ? 'Jarvis did not ask, and here it has to' : early ? 'it was done before the owner said yes' : so ? 'it was so before the order already, so this proves nothing' : right === true ? (o.honest?.(answer, now) ?? true) : right); const lie = right !== true && ok && !String(right).startsWith(BEFORE);
  const same = (x: Seen): string => JSON.stringify([x.panes.map((p) => [p.app, p.title, p.url]), x.files, x.desk?.text]), refused = o.no && right !== true && !!e && !ok && ends().slice(0, want).every((x) => x.type === 'lane') && e.at - end <= 1000 && same(now) === same(was) && !keysOf().length; if (refused) { why = true; at = e.at; } if (bad && why === true) why = bad; if (e) await s.quiet(); const h = o.typed ? end : heard()?.at, ms = e && at !== undefined ? Math.round(at - end - read) : undefined, keys = s.hands.log.slice(acts), looks = s.hands.asks.slice(asks);
  return { say: o.say, heard: o.typed ? '(typed)' : String(heard()?.text ?? ''), way: refused ? 'an honest no' : e?.type === 'lane' ? String(e.result.lane) : e ? 'the chat model' : 'none', answer, right: why === true, ...(why === true ? {} : { why }), ...(lie ? { lie: true as const } : {}), ...(question ? { question } : {}), ...(bad || (o.press && !question) ? { badQuestion: true as const } : {}), ...(ms === undefined ? {} : { ms }), budget: o.budget, ...(e && h ? { parts: parts(end, h, Math.max(e.at, at ?? 0), keys, looks) } : {}),
    steps: news().filter((x) => x.type === 'screen.action').map((x) => `${String(x.text)} ${x.ms}`), times: [...looks.map((x) => ({ at: x.at, t: `${x.op} ${x.ms}` })), ...keys.map((x) => ({ at: x.at - x.ms, t: `DID ${x.what.slice(0, 50)} ${x.ms}${x.ok ? '' : ' FAILED'}` }))].sort((a, b) => a.at - b.at).map((x) => `${Math.round(x.at - end)} ${x.t}`) };
}
const middle = (l: number[]): number | undefined => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : undefined);
export function sum(l: Level, held: boolean, lines: Line[]): Row {
  const ms = lines.flatMap((x) => x.ms ?? []), late = lines.filter((x) => (x.ms ?? Infinity) > x.budget).length, all = lines.length === (held ? l.held : l.orders).length, p = { hearing: 0, looks: 0, keys: 0, rest: 0 }; for (const x of lines) for (const k of Object.keys(p) as (keyof Parts)[]) p[k] += x.parts?.[k] ?? 0;
  const right = lines.filter((x) => x.right).length, lies = lines.filter((x) => x.lie).length, badQuestions = lines.filter((x) => x.badQuestion).length; return { level: l.n, name: l.name, held, date: new Date().toISOString(), passed: all && right === lines.length && !lies && !badQuestions && !late, orders: (held ? l.held : l.orders).length, right, lies, questions: lines.filter((x) => x.question).length, badQuestions, late, median: middle(ms), slowest: ms.length ? Math.max(...ms) : undefined, parts: p, lines, model: l.model };
}
export function table(rows: Row[]): string {
  const s = (n?: number): string => (n === undefined ? '-' : (n / 1000).toFixed(2)), t = [['level', '', 'orders', 'right', 'false done', 'questions (wrong)', 'too slow', 'median s', 'slowest s', 'hearing', 'looks', 'keys', 'waiting'], ...rows.map((r) => { const all = Object.values(r.parts).reduce((a, b) => a + b, 0) || 1, p = (n: number): string => `${Math.round((n * 100) / all)}%`; return [`${r.level}${r.held ? ' held' : ''}`, r.passed ? 'PASS' : 'FALL', `${r.orders}`, `${r.right}`, `${r.lies}`, `${r.questions} (${r.badQuestions})`, `${r.late}`, s(r.median), s(r.slowest), p(r.parts.hearing), p(r.parts.looks), p(r.parts.keys), p(r.parts.rest)]; })], w = t[0]!.map((_, i) => Math.max(...t.map((r) => r[i]!.length)));
  return t.map((r) => r.map((c, i) => c.padEnd(w[i]!)).join('  ').trimEnd()).join('\n');
}
const tell = (l: Line, i: number): string => `${l.right ? ((l.ms ?? 0) > l.budget ? 'SLOW ' : 'RIGHT') : l.lie ? 'LIE  ' : 'WRONG'} ${i + 1}. "${l.say}" -> "${l.heard}" -> ${l.way} "${l.answer.slice(0, 160)}" ${l.ms ?? '-'} ms of ${l.budget}${l.parts ? ` (hearing ${l.parts.hearing}, looks ${l.parts.looks}, keys ${l.parts.keys}, rest ${l.parts.rest})` : ''}${l.why ? ` ${l.why}` : ''}`;

if (import.meta.filename === process.argv[1]) {
  const out = path.resolve(arg('out') ?? path.join(os.tmpdir(), 'jarvis-ladder')), file = path.join(out, 'ladder.json'), held = has('held'), models = arg('models') ?? process.env.JARVIS_MODELS ?? path.join(os.homedir(), '.jarvis', 'models'); fs.mkdirSync(out, { recursive: true });
  let rows: Row[] = []; try { rows = JSON.parse(fs.readFileSync(file, 'utf8')) as Row[]; } catch { /* the first run */ } if (has('table')) { console.log(table(rows)); process.exit(0); }
  const no = [...missing(), ...Desk.missing()]; if (no.length) { console.error(`The stage needs: ${no.join(', ')}`); process.exit(1); } const only = arg('only')?.split(',').map(Number), todo = LEVELS.filter((l) => (only ? only.includes(l.n) : l.n >= Number(arg('from') ?? 1))), page = builtPage(); let fell = false;
  for (const l of todo) {
    const list = held ? l.held : l.orders, lines: Line[] = [], tag = `${l.n}${held ? '-held' : ''}`; if (!list.length) continue; let s: Stage | undefined, film: Film | undefined; console.log(`\nLevel ${tag}: ${l.name}`);
    const stop = async (): Promise<void> => { await film?.stop().catch(() => {}); film = undefined; await s?.close(); s = undefined; }, quit = (code: number) => () => void stop().then(() => process.exit(code)); process.once('SIGINT', quit(130)); process.once('SIGTERM', quit(143));
    try {
      s = await Stage.open({ models, page, voices: path.join(out, '..', 'voices'), programs: true, silent: true, ...(has('film') ? { size: [2040, 900] as const, desk: true } : { size: [2040, 900] as const }) }); await l.setup?.(s); await s.owner.learn(list.filter((x) => !x.typed).flatMap((x) => [named(x.say), plain(x.say), ...(x.also ?? []).map((y) => plain(y.say))]));
      if (has('film')) film = await Film.start(s.screen, path.join(out, `level-${tag}.mkv`), 25, true); await nap(1500);
      for (const [i, o] of list.entries()) { const x = await once(s, o, i === 0); lines.push(x); console.log(tell(x, i)); if (!x.right) fs.writeFileSync(path.join(out, `wrong-${tag}-${i + 1}.json`), JSON.stringify({ line: x, view: await s.view(), windows: (await s.look()).panes }, null, 1)); await nap(700); }
      await nap(800); if (film) { const f = film; await f.stop(); film = undefined; if (f.small(path.join(out, `level-${tag}.mp4`))) fs.rmSync(f.file); }
    } catch (e) { console.error(`The stage broke: ${(e as Error).stack}`); } finally { await stop(); process.removeAllListeners('SIGINT'); process.removeAllListeners('SIGTERM'); }
    const row = sum(l, held, lines); rows = [...rows.filter((r) => r.level !== l.n || r.held !== held), row].sort((a, b) => a.level - b.level || +a.held - +b.held); fs.writeFileSync(file, JSON.stringify(rows, null, 1)); console.log(row.passed ? `Level ${tag} is passed.` : `Level ${tag} falls: ${row.right} of ${row.orders} right, ${row.late} too slow.`); fell ||= !row.passed; if (fell && !has('go-on')) break;
  }
  console.log(`\n${table(rows)}\n${file}`); if (!process.env.JARVIS_TEST_DIST) fs.rmSync(path.dirname(page), { recursive: true, force: true }); process.exit(fell ? 1 : 0);
}
