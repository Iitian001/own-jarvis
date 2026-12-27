/**
 * Between `hand.ts` and the real keys: the only way from an order in Blender to the keyboard.
 * One order is one step for the gate. The question (if there is one) says in plain words what will happen, with the exact keys under it. After that this file watches over every single key:
 * - only the keys of this order's own fixed list, in the pieces they were listed in, and never more often than listed; Esc is always allowed, it only takes something back;
 * - review.ts looks at each of them with the newest fact of the helper. "Never" and "the owner must do it" end the order; so does anything the helper itself insists on asking;
 * - the window in front must be the very blender.exe window the order began in, or one that this Blender opened for it (saving, the finished picture);
 * - the owner's mouse or keyboard, Esc twice or Stop end it. A search or a tool that is half open is taken back with Esc first.
 * It is for Blender alone: nothing here can press a key in another program.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import type { GateAction, RunHandle } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import type { Desktop } from '../screen/desktop.ts';
import type { HandsApi } from '../screen/hands.ts';
import { review, type Policy } from '../screen/review.ts';
import { OwnerMoved, Refused, Replan, sleep, Stopped, type Found, type Step, type Who } from '../screen/types.ts';
import type { Rect } from './eyes.ts';
import { Builder } from './build.ts';
import { Taken, Unseen, type Memory, type Seat } from './hand.ts';
import { readJpeg } from './jpeg.ts';
import { answer, place, render, type Line, type Scene } from './lines.ts';
import { ours } from './rule.ts';
import { BACK, script, told, type Move } from './moves.ts';

/** One order. title: in plain words, for the question. done: what is said when all of it was seen to work. ask: something is lost by it, so the owner is always asked. */
export type Order = { title: string; moves: Move[]; done: string; ask?: { kind: 'delete'; why: string } };
export type Rig = { desktop: Desktop; hands: HandsApi; gate: ModuleContext['gate']; policy: Policy; /** waits for the owner's hands */ clear(s: AbortSignal): Promise<'owner' | 'question' | false>; quiet(s: AbortSignal): Promise<void>; /** the program a window really belongs to */ identify(f: Found): Promise<Found>; ttlMs: number; /** what was found before in this Blender */ memory: Memory; /** the owner's folder for documents, from the computer itself */ documents(): Promise<string | undefined>; /** the owner's clipboard; undefined: it holds something that could not be put back (a picture, files) */ clip: Clip; note(run: RunHandle, what: string, ms: number, ok: boolean): void };
/** Read and write text. read gives undefined when there is something else in it than text. */
export type Clip = { read(): Promise<string | undefined>; write(text: string): Promise<void> };
type Win = { hwnd: number; app: string; title: string; pid?: number; path?: string; rect?: number[]; min?: boolean };

/** Entries that must never be reached without a question, whatever order asks for them: they lose something, load over the scene, run code, or change this Blender for good. `orders.ts` never makes such a move free; this is the second lock. */
export const GRAVE = /\b(delete|quit|open|revert|recover|new|load|link|append|overwrite|run|script|python|console|install|preferences|save|export|import|clean up|purge|factory|defaults|url|web|manual|unlink|clear all|empty)\b/i;
const grave = (o: Order): boolean => !!o.ask || o.moves.some((m) => (m.do === 'menu' && GRAVE.test(m.path.join(' ')) && !QUIET.has(m.path.join('|'))) || (m.do === 'save' && !!m.over) || !!writes(m)?.over);
/** They sound like it, but only make something new inside the scene or a new file. */
const QUIET = new Set<string>(['Object|Convert|Mesh']);
export const isBlender = (w: { app: string; path?: string }): boolean => /^blender(\.exe)?$/i.test(w.app) && (!w.path || /[\\/]blender(\.exe)?$/i.test(w.path));
const MAIN = / - Blender( \d|$)|^Blender( \d[\d.]*)?( LTS)?$/, SIDE = /^Blender (File View|Render)$/;

/** The line that writes a file, if this move is one. */
/** Steps that need the clipboard for a moment, by hand too: numbers go through it, and what a field shows is read back through it. */ const lends = (m: Move): boolean => m.do === 'part' || m.do === 'paint' || m.do === 'feel' || (m.do === 'line' && !!m.hand?.some(lends)), coded = (m?: Move): boolean => m?.do === 'line' && m.first !== 'hand';
const writes = (m: Move): Extract<Line, { t: 'save' }> | undefined => (m.do === 'line' && m.line.t === 'save' ? m.line : undefined);
const FULL = 'Your clipboard holds a picture or files. I need it for a moment for this step in Blender and could not put them back. Copy some text first, then say it again.';
export async function drive(o: Order, who: Who, rig: Rig): Promise<string> {
  if (who.by !== 'owner') throw new Refused('block', 'Only you can give orders in Blender like this.');
  // Only here a line that writes a file is made: in the owner's own folder for documents. Without one, the way with Blender's window for saving.
  if (o.moves.some((m) => writes(m))) throw new Refused('block', 'A file is only saved by its name.'); if (o.moves.some((m) => m.do === 'save')) { const folder = await rig.documents().catch(() => undefined); if (folder && fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) o = { ...o, moves: o.moves.map((m): Move => { if (m.do !== 'save') return m; const l = { t: 'save' as const, folder, name: m.name, over: !!m.over }; try { place(l); } catch { return m; } return { do: 'line', line: l, hand: [m] }; }) }; }
  // The console needs the clipboard for a moment. A picture or files in it could not be put back: then the way with the hand, if this order has one.
  let code = o.moves.some((m) => m.do === 'line'); const parts = o.moves.some(lends); if (code && (await rig.clip.read()) === undefined) { if (parts || o.moves.some((m) => m.do === 'line' && !m.hand)) throw new Refused('now', FULL); o = { ...o, moves: o.moves.flatMap((m) => (m.do === 'line' ? m.hand! : [m])) }; code = false; }
  const { run, signal } = who, { desktop: d } = rig, wins = async (): Promise<{ front: number; windows: Win[] }> => (await d.windows()) as unknown as { front: number; windows: Win[] };
  const w = await wins(), all = w.windows.filter((x) => isBlender(x) && !SIDE.test(x.title)), main = all.find((x) => x.hwnd === w.front) ?? all.find((x) => MAIN.test(x.title)); if (!main) throw new Refused('now', 'Blender is not open. Say "open Blender" first.');
  const ctx = { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId };
  const fetch = async (): Promise<void> => { if ((await wins()).front === main.hwnd) return; await rig.clear(signal); await d.raise(main.hwnd, signal); };
  if (w.front !== main.hwnd) await rig.gate.execute({ tool: 'screen', args: { step: { do: 'focus', windowId: String(main.hwnd) }, lane: 'desktop' }, risk: 1, kind: 'local', reversible: true, preview: 'Bring Blender to the front' }, ctx, fetch);
  // Every key is reviewed before the first one is pressed. The strictest answer counts for the whole order.
  const lists = o.moves.map((m) => script(m)), chords = [...new Set(['esc', ...lists.flatMap((l) => l.keys.flat())])], first = await rig.identify(await d.fact({ do: 'keys', chord: 'f3' }, signal));
  const mine = (f: Found): boolean => isBlender({ app: f.app, ...(f.program?.path ? { path: f.program.path } : {}) }); if (!mine(first) || Number(first.ticket.windowId) !== main.hwnd) throw new Replan('Blender did not come to the front.');
  const judge = (s: Step, f: Found): boolean => { const v = review(s, f, rig.policy); if (v.level === 'block' || v.level === 'handoff') throw new Refused(v.level, v.why); if (f.mustAsk || (v.level === 'ask' && v.kind !== 'unclear')) throw new Refused('block', `I do not press ${s.do === 'keys' ? s.chord : 'that'} in Blender by myself.`); return v.level === 'go'; };
  let plain = true; for (const c of chords) plain = judge({ do: 'keys', chord: c }, first) && plain; if (lists.some((l) => l.click)) plain = judge({ do: 'press', at: { x: 1, y: 1 } }, { ...first, role: 'none', name: '', labels: [], opaque: true }) && plain;
  const keys = o.moves.map((m, i) => `${i + 1}. ${told(m)}   [${lists[i]!.keys.map((l) => l.join(' ')).join(' | ')}]`), risky = grave(o), raw = code && !ours(o, who.by) /* text for Blender's console that is not surely our own: the gate treats it as code and always asks */, action = (): GateAction => ({
    tool: 'blender', args: { order: o.title, moves: o.moves }, risk: risky || o.ask || code ? 2 : plain ? 1 : 2, kind: o.ask?.kind ?? (raw ? 'shell' : risky || code ? 'unclear' : plain ? 'local' : 'unclear'), reversible: !risky && !raw, ...(!risky && !o.ask && !raw ? { free: true as const } : {}),
    preview: [`Blender: ${o.title}`, ...(o.ask ? [o.ask.why] : []), 'These keys, and no others:', ...keys, 'Only in this window of Blender, and only this once. Esc twice stops it.'].join('\n'), steps: o.moves.map((m) => ({ text: told(m) })), binding: JSON.stringify([main.hwnd, main.path ?? '', o.title, o.moves, lists.map((l) => [l.keys, !!l.click])]),
  });
  let used = false, at = 0; const asks = rig.gate.decide(action(), run.labels, undefined, run.origin).do !== 'run';
  /** How far it came, for a thing of many parts. */ const part = (m: Move): boolean => m.do === 'line' && !!m.hand?.some((h) => h.do === 'part'), far = (): string => { const n = o.moves.filter(part).length; return n < 2 ? '' : ` ${o.moves.slice(0, at).filter(part).length} of ${n} parts stand.`; };
  try { return await rig.gate.execute(action(), ctx, async () => {
    if (used) throw new Refused('block', 'This yes was used already.'); used = true; await fetch();
    const kept = code || parts ? await rig.clip.read() : ''; if (kept === undefined && (code || parts)) throw new Refused('now', FULL);
    const seat = new Keys(main, rig, who, wins, judge, mine), hand = new Builder(seat, () => {}, rig.memory);
    try {
      await hand.ready(o.moves[0]?.do === 'play' || o.moves[0]?.do === 'start' || (o.moves[0]?.do === 'line' && coded(o.moves[0]) && o.moves[0].line.t === 'play' && (o.moves[0].line.on || rig.memory.has('console')) /* else Esc stops it first: while the picture runs, the search cannot be read */), coded(o.moves[0]));
      for (const [i, m] of o.moves.entries()) { const t = performance.now(); let ok = false; at = i; seat.allow(lists[i]!); const l = writes(m), file = l && place(l), t1 = Date.now(); if (file && !l.over && fs.lstatSync(file, { throwIfNoEntry: false })) throw new Taken(l.name); try { await hand.do(m); if (file) { const s = fs.statSync(file, { throwIfNoEntry: false }); if (!s?.size || s.mtimeMs < t1 - 3000) throw new Unseen(`Blender says it saved, but I do not find the new file ${file}.`, true); } if (!coded(o.moves[i + 1])) await hand.shut(); ok = true; } finally { rig.note(run, `Blender: ${told(m)}`, performance.now() - t, ok); } }
      return o.moves.reduce((t, m) => { const l = writes(m); return l ? t.replace(`Saved as ${l.name.replace(/\.blend$/, '')}.`, `Saved as ${l.name.replace(/\.blend$/, '')} in Documents.`) : t; }, o.done) + (hand.fell ? ` ${hand.fell === 1 ? 'One step' : `${hand.fell} steps`} did not work by hand, so I did ${hand.fell === 1 ? 'it' : 'them'} through Blender’s console.` : '');
    } catch (e) {
      await seat.back().catch(() => {}); if (signal.aborted && !(e instanceof Stopped)) throw new Stopped((signal.reason instanceof Error ? signal.reason.message : 'Stopped.') + far()); if (e instanceof Stopped && far()) throw new Stopped(e.message + far());
      if (e instanceof Taken) throw e; if (e instanceof Unseen) { seat.allow({ keys: [['n'], ['shift+enter', 'ctrl+v', 'enter'], ...Object.values(BACK).map((k) => [k])] }); await hand.shut().catch(() => {}); await hand.tidy().catch(() => {}); throw new Refused('now', e.message + far() + (hand.half ? ' The part I was at is only half done: "undo" takes it back.' : '')); } throw e;
    } finally { if (kept !== undefined && (code || parts)) await seat.putBack(kept).catch(() => {}); }
  }, { title: `${o.title[0]!.toUpperCase()}${o.title.slice(1)} in Blender?`, ttlMs: rig.ttlMs, recheck: async () => { if (asks) await rig.quiet(signal); /* only after a question: the owner's hand was just on the mouse. Before every key their hands are looked at anyway */ await fetch(); const now = (await wins()).windows.find((x) => x.hwnd === main.hwnd); if (!now || !isBlender(now)) throw new Replan('That window of Blender is gone.'); return action(); } }); } catch (e) {
    // A file with that name is there. Writing over it is a question of its own, never part of another order.
    if (!(e instanceof Taken) || o.ask) throw e; const named = (m: Move): Move => (writes(m) && m.do === 'line' ? m.hand![0]! : m), m = named(o.moves[at]!), rest = o.moves.slice(at + 1).map(named); if (m.do !== 'save') throw e;
    await drive({ title: `write over the file "${e.file}"`, moves: [{ ...m, over: true }], done: o.done, ask: { kind: 'delete', why: `There is already a file called "${e.file}". What is in it now will be lost.` } }, who, rig); return rest.length ? drive({ ...o, moves: rest }, who, rig) : o.done;
  }
}

/** The keyboard and the eyes for one order in one window. */
class Keys implements Seat {
  private main: Win; private at: Win; private rig: Rig; private who: Who; private wins: () => Promise<{ front: number; windows: Win[] }>; private judge: (s: Step, f: Found) => boolean; private mine: (f: Found) => boolean;
  private left = new Map<string, number>(); private clicks = 0; /** a key of ours went out that Esc has not followed yet: a search, a tool or a small window may stand open */ private half = false; private fresh = 0;
  constructor(main: Win, rig: Rig, who: Who, wins: Keys['wins'], judge: Keys['judge'], mine: Keys['mine']) { this.main = this.at = main; this.rig = rig; this.who = who; this.wins = wins; this.judge = judge; this.mine = mine; }
  /** The keys of the next move. What was left over from the one before is gone. */
  allow(l: { keys: string[][]; click?: number }): void { this.left.clear(); for (const k of l.keys) { const id = k.join(' '); this.left.set(id, (this.left.get(id) ?? 0) + 3); } this.clicks = l.click ?? 0; }
  private get rect(): Rect { const r = this.at.rect!; return [r[0]!, r[1]!, r[2]! & ~1, r[3]! & ~1]; }
  get size(): [number, number] { return [this.rect[2], this.rect[3]]; }
  async nap(ms: number): Promise<void> { await sleep(ms, this.who.signal); }
  async shot(r?: Rect, half = false): Promise<ReturnType<typeof readJpeg>> {
    const [x, y, w, h] = this.rect, [a, b, c, e] = r ? r.map(Math.round) as Rect : [0, 0, w, h], X = Math.max(0, a), Y = Math.max(0, b); this.who.signal.throwIfAborted();
    const s = await this.rig.hands.ask('shot', { rect: [x + X, y + Y, Math.min(c, w - X), Math.min(e, h - Y)], half, q: half ? 70 : 90 }); if (typeof s.jpeg !== 'string' || !s.jpeg) throw new Refused('now', 'I cannot see the picture of Blender’s window.'); return readJpeg(Buffer.from(s.jpeg, 'base64'));
  }
  /** The owner's hands are off, and this Blender window is in front. */
  private async sure(): Promise<void> {
    const { signal } = this.who; signal.throwIfAborted(); if ((await this.rig.clear(signal)) === 'owner') throw new OwnerMoved(); if (this.rig.gate.pending > 0) throw new Replan('Another question is open.');
  }
  private async front(): Promise<void> { const w = await this.wins(); if (w.front !== this.at.hwnd) throw new Refused('now', 'Another window came in front of Blender, so I stopped.'); const n = w.windows.find((x) => x.hwnd === this.at.hwnd); if (!n || !isBlender(n)) throw new Refused('now', 'That window of Blender is gone.'); this.at = n; this.fresh = Date.now(); }
  async tap(keys: string[]): Promise<void> {
    const id = keys.join(' '), free = keys.every((k) => k === 'esc'); if (!free) { const n = this.left.get(id) ?? 0; if (n < 1) throw new Refused('block', 'That key does not belong to this order in Blender.'); this.left.set(id, n - 1); } await this.sure();
    for (let n = 0; ; n++) {
      const steps = []; for (const k of keys) { const s: Step = { do: 'keys', chord: k }, f = await this.rig.desktop.fact(s, this.who.signal); if (Number(f.ticket.windowId) !== this.at.hwnd || !this.mine(await this.rig.identify(f))) throw new Refused('now', 'Another window came in front of Blender, so I stopped.'); this.judge(s, f); steps.push({ s, f }); }
      try { await this.rig.desktop.quick(steps, this.who.signal); break; } catch (e) { if (n > 1 || !(e instanceof Replan) || (e as Error & { done?: number }).done) throw e; } // the title changed between the look and the key: nothing was pressed yet
    }
    this.half = !free;
  }
  /** Something of ours stands half open: Esc takes it back. Only while Blender is still in front. */
  async back(): Promise<void> { if (!this.half) return; this.half = false; const w = await this.wins(); if (w.front !== this.at.hwnd || this.who.signal.aborted) return; await this.tap(['esc']); }
  async point(x: number, y: number): Promise<void> { await this.sure(); if (Date.now() - this.fresh > 400) await this.front(); const [a, b] = this.rect; await this.rig.desktop.point(a + x, b + y, this.who.signal); }
  async click(x: number, y: number): Promise<void> {
    if (this.clicks-- < 1) throw new Refused('block', 'A click does not belong to this order in Blender.'); await this.sure(); await this.front(); const [a, b] = this.rect, s: Step = { do: 'press', at: { x: a + x, y: b + y } }, f = await this.rig.desktop.fact(s, this.who.signal);
    if (Number(f.ticket.windowId) !== this.at.hwnd || !this.mine(await this.rig.identify(f))) throw new Refused('now', 'Another window came in front of Blender, so I stopped.'); this.judge(s, f);
    // The helper looks for a change in the controls of a window. Blender has none, so to it nothing ever changes; whether the click did something is seen in the picture, by the hand.
    await this.rig.desktop.quick([{ s, f }], this.who.signal).catch((e: unknown) => { if ((e as { code?: string }).code !== 'unchanged') throw e; }); this.half = true;
  }
  private got = '';
  /** What Blender copied from the field under the pointer. A mark of ours goes there first: an old copy never counts as a new one. */
  async copied(one = false): Promise<string | undefined> {
    const key = [one ? 'ctrl+c' : 'ctrl+alt+c'];
    const read = async (): Promise<string | undefined> => (await this.rig.clip.read())?.trimEnd(), mark = `JV-${randomBytes(6).toString('hex')}`; if ((await read()) === undefined) return undefined; this.mark = mark; await this.sure(); await this.rig.clip.write(mark);
    for (const ms of [140, 300, 2000]) /* copying twice does no harm */ { await this.tap(key); for (const end = Date.now() + ms; Date.now() < end; await this.nap(8)) { const t = await read(); if (t && t !== mark) return (this.got = t); } } return '';
  }
  /** Numbers for the field under the pointer. Nothing else than numbers can go this way. */
  async dip(text: string): Promise<void> { if (!/^(\[[\d., ]{1,60}\]|\d(\.\d{1,3})?)$/.test(text)) throw new Refused('block', 'That is no number.'); await this.sure(); await this.rig.clip.write(text); if ((await this.rig.clip.read())?.trimEnd() !== text) throw new Refused('now', 'The clipboard was busy, so I stopped.'); this.got = text; this.mark ||= 'JV-nothing'; await this.tap(['ctrl+v']); }
  private mark = '';
  /** The text comes from lines.ts and from these values alone, and it is what stands on the clipboard at the moment of the key. */
  async paste(l: Line): Promise<() => Promise<Scene | undefined>> {
    const id = randomBytes(6).toString('hex'), text = render(l, id); this.mark = id; await this.sure(); await this.rig.clip.write(text); if ((await this.rig.clip.read())?.trimEnd() !== text) throw new Refused('now', 'The clipboard was busy, so I stopped.'); await this.tap(['shift+enter', 'ctrl+v', 'enter']) /* Shift+Enter: what the owner may have typed there is not mixed with it */; return async () => answer(await this.rig.clip.read(), id);
  }
  /** What the owner had copied comes back, unless something new was copied in the meantime. */
  async putBack(kept: string): Promise<void> { if (!this.mark) return; const now = await this.rig.clip.read(); if (now !== undefined && (now === '' || now.trimEnd() === this.got || now.includes(this.mark))) await this.rig.clip.write(kept); }
  async title(): Promise<string> { return (await this.wins()).windows.find((x) => x.hwnd === this.at.hwnd)?.title ?? (await this.wins()).windows.find((x) => x.hwnd === this.main.hwnd)?.title ?? ''; }
  async other(name: RegExp, ms: number): Promise<boolean> {
    for (const end = Date.now() + ms; Date.now() < end; await this.nap(60)) { const w = await this.wins(), x = w.windows.find((x) => x.hwnd !== this.main.hwnd && isBlender(x) && x.pid === this.main.pid && name.test(x.title)); if (x) { if (w.front !== x.hwnd) await this.rig.desktop.raise(x.hwnd, this.who.signal); this.at = x; this.half = false; await this.front(); for (let was = '', n = 0; n < 10 && was !== String(this.at.rect); n++) { was = String(this.at.rect); await this.nap(70); await this.front(); } /* a new window is still being put in its place */ return true; } } return false;
  }
  async home(): Promise<void> { this.at = this.main; const w = await this.wins(); if (w.front !== this.main.hwnd) for (const end = Date.now() + 1500; Date.now() < end; await this.nap(50)) if ((await this.wins()).front === this.main.hwnd) return; }
}
