/**
 * The direct way into Excel, Word and PowerPoint: a whole order goes to the running program as named operations (ops.ts, server/tools/os/host.ps1), is read back there, and is done while keys would still look for the first cell.
 * It is tried first. When Office does not answer for this window, a cell is being edited or a window in it is open, nothing was touched and the keys do it as before (server/fastlane/sheets.ts, works.ts).
 * One order is one action at the gate. What can be taken back is `free`: the owner said it, nothing is lost, and "undo that" brings the old state back.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { z } from 'zod';
import type { GateAction, RunHandle } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { GateRefused } from '../core/gate.ts';
import type { ScreenControl } from '../screen/control.ts';
import { isOwnPage } from '../screen/desktop.ts';
import { Refused, Replan, sleep, Stopped } from '../screen/types.ts';
import { Unsure } from '../fastlane/web.ts';
import { firstPage, takePaper } from '../fastlane/office.ts';
import type { Act } from '../fastlane/grammar.ts';
import { officeLink, type OfficeLink } from './link.ts';
import { deckPart } from './deck.ts';
import { deckFacts, paperFacts, sheetFacts, type Answer, type OfficeApp, type Op } from './ops.ts';
import type { Order as Said } from './orders.ts';
import { figure, paperPart, spot, swap } from './paper.ts';
import { lastTotal, sheetParts, table, type Part, type Result, type Work } from './sheet.ts';

/** What the job lends: see Job in server/fastlane/plan.ts. */
export type Lent = { control: ScreenControl; run: RunHandle; signal: AbortSignal; /** brings a window to the front */ focus(windowId: string): Promise<unknown>; /** full path of "Documents" and the like, with a \ at the end */ folder(name: string): string | undefined; tool(name: string, input: unknown): Promise<{ ok: boolean; text: string }> };
type Win = { hwnd: number; app: OfficeApp };
type Done = Win & { ids: number[]; /** the last of them broke off in the middle */ half?: true } | { /** the run that did something with keys: that is taken back with a key */ keys: string };
type Order = Win & { parts: Part[]; /** the same again, right before it is done after a question */ again?: () => Promise<Part[] | undefined>; action?: Omit<Partial<GateAction>, 'free'> & { free?: boolean }; title?: string };
export type Way = { /** so many acts are done; 0: the keys do them */ n: number; say?: string };
const APPS: Record<string, OfficeApp> = { excel: 'excel', winword: 'word', powerpnt: 'powerpoint' }, NAME: Record<OfficeApp, string> = { excel: 'Excel', word: 'Word', powerpoint: 'PowerPoint' }, END: Record<OfficeApp, string> = { excel: '.xlsx', word: '.docx', powerpoint: '.pptx' };
const appOf = (exe: string): OfficeApp | undefined => APPS[exe.toLowerCase().replace(/\.exe$/, '')];
/** Nothing was touched, and the keys may still manage it. */
const KEYS = new Set(['closed', 'other', 'busy', 'noundo']), SHEET = new Set(['order', 'sum', 'stats', 'graph', 'grid', 'crown', 'office']), NONE: Way = { n: 0 };
const list = (l: string[]): string => { const s = l.length < 2 ? l.join('') : l.length === 2 ? l.join(' and ') : `${l.slice(0, -1).join(', ')}, and ${l.at(-1)}`; return s && s[0]!.toUpperCase() + s.slice(1); };
/** How long Office may take to say what is there, and to do it. The keys take over after the first; after the second nobody knows what was done, so it is said. */
const LOOK_MS = 1200, READY_MS = 500, WORK_MS = 15_000;
/** Where the script puts the picture of a chart on its way to a slide. Emptied when Jarvis starts and ends, so nothing stays after a crash. */
const TRAY = path.join(os.tmpdir(), 'jarvis-office'), CHART = /^jarvis-chart-[0-9a-f]+\.png$/;
const sweep = (): void => { try { for (const f of fs.readdirSync(TRAY)) if (CHART.test(f)) fs.rmSync(path.join(TRAY, f), { force: true }); } catch { /* there is none */ } };

/** The file as the script takes it: a drive, folders with \ between them, a name. A place in another form (a share of a network) is none for the direct way, so the keys do it; the script checks once more, and its no is the last word. */
export function place(dir: string, name: string, end: string): string | undefined { const f = path.win32.join(dir, `${name}${name.toLowerCase().endsWith(end) ? '' : end}`); return f.length <= 240 && /^[A-Za-z]:\\[^:*?"<>|/\n\t]+$/.test(f) && !/[. ](?:\\|$)/.test(f) ? f : undefined; }
/** What was heard begins a letter or a sentence with a small letter now and then. Only a plain word gets its capital: no address, no "iPhone". */
export const begin = (text: string, tail: string): string => (/(?:^|[.!?\n])\s*$/.test(tail) && /^\p{Ll}+(?=\s|[,.!?](?:\s|$)|$)/u.test(text) ? text[0]!.toUpperCase() + text.slice(1) : text);

export class OfficeHand {
  private ctx: ModuleContext; private link: () => OfficeLink | undefined; private deaf = 0; /** a question it has not answered yet */ private late = false; /** when Word, Excel or PowerPoint was last opened by an order */ private begun = 0; /** this order has no way by keys, or is on the direct way already: Office may think longer */ private only = false; /** newest last */ private done: Done[] = []; private mine = new Set<string>();
  constructor(ctx: ModuleContext, link: () => OfficeLink | undefined = officeLink) {
    this.ctx = ctx; this.link = link; sweep(); ctx.onStop(sweep); ctx.onStop(ctx.bus.on('screen.action', (e) => { const top = this.done.at(-1); if (e.ok && top && !this.mine.delete(`${e.runId} ${e.text}`) && !('keys' in top && top.keys === e.runId) && /^(?:Type into|Press (?!ctrl\+(?:home|end|z|y|s)\b|esc\b)|(?:Unt|T)ick|Choose|Drag|Double)/.test(e.text)) this.keep({ keys: e.runId }); }));
  }
  /** An Office window is there or on its way: the helper is started, so that the first order does not wait for it. */
  warm(apps: string[]): void { if (apps.some(appOf)) this.link()?.warm(); }
  private keep(d: Done): void { this.done.push(d); this.done.splice(0, this.done.length - 30); }

  /** Does the first of these acts, and as many after it as belong to it. */
  async direct(d: Lent, acts: Act[]): Promise<Way> {
    const a = acts[0], [b, c, e] = acts.slice(1); if (a?.do === 'app' && /\b(?:word|excel|powerpoint)\b/i.test(a.name)) { this.begun = Date.now(); this.link()?.warm(); } /* the helper starts beside the program */ if (!a || !likes(a, b) || !this.link() || Date.now() < this.deaf || d.control.heldByOwner || !['owner', 'voice'].includes(d.run.origin)) return NONE;
    this.only = acts.some((x) => x.do === 'work' && x.what === 'office'); const what = d.control.coming ? await d.control.landed(d.signal) : undefined; // a program that was just started has no window yet
    if (what) { if (a.do === 'type' || a.do === 'blank') throw new Refused('now', `I typed nothing: ${what} did not come to the front.`); return NONE; } // the wait is used up here: without this, the words went on to whatever was in front
    let w = await d.control.desktop.windows(); const own = w.windows.find((x) => x.hwnd === w.front); // a typed order comes from Jarvis's own page, which is in front then: the window behind it is meant, as for every key (desktop.ts, aside)
    if (a.do !== 'focus' && own && isOwnPage(own)) { await d.control.clear(d.signal); try { await d.control.desktop.aside(d.signal); } catch (e) { if (e instanceof Replan) return NONE; throw e; } w = await d.control.desktop.windows(); }
    const at = (id: number | string): Win | undefined => { const x = w.windows.find((y) => String(y.hwnd) === String(id)), app = x && !x.admin ? appOf(x.app) : undefined; return x && app && { hwnd: x.hwnd, app }; }, front = at(w.front);
    if (a.do === 'focus') {
      const win = at(a.windowId); if (!win) return NONE; if (b?.do === 'saveAs') return this.save(d, win, b, 2);
      if (b?.do === 'work' && b.what === 'lift' && c?.do === 'focus' && e?.do === 'work' && e.what === 'drop') { const to = at(c.windowId); return to ? this.carry(d, win, to, !!e.bold) : NONE; }
      if (b?.do === 'work' && b.what === 'lend' && c?.do === 'focus' && e?.do === 'work' && e.what === 'plate') { const to = at(c.windowId), rows = to?.app === 'powerpoint' && win.app === 'excel' ? await this.rows(win) : undefined; if (!to || !rows || rows.length > 25 || rows[0]!.length > 8) return NONE; const r = await this.over(d, to, { ops: [{ op: 'table', rows, head: true }], will: 'put the table on the slide', done: () => 'the table is on the slide' }); return r.n ? { ...r, n: 4 } : NONE; } return NONE;
    }
    if (!front) return NONE; if (a.do === 'keys') return a.chord === 'ctrl+z' && acts.length === 1 ? this.undo(d, front) : NONE; if (a.do === 'save') return this.save(d, front, undefined, 1); if (a.do === 'saveAs') return this.save(d, front, a, 1);
    if (a.do === 'blank') return this.fresh(d, front, false); if (a.do === 'office' && front.app === 'excel') return a.act === 'cell' ? this.cell(d, front, a.cell, a.text) : NONE;
    if (a.do === 'work' && a.what === 'office') { const r = await this.special(d, front, w.windows.flatMap((x) => at(x.hwnd) ?? []), a.order); if (r) return r; }
    if (a.do === 'work' && front.app === 'excel' && SHEET.has(a.what)) {
      const l: Work[] = []; for (const x of acts) { if (x.do !== 'work') break; l.push(x); }
      const plan = async (): Promise<Part[] | undefined> => { const f = await this.facts(front, sheetFacts); return f && !f.big && !f.locked ? sheetParts(f, l) : undefined; }; const parts = await plan(); return parts?.length ? this.order(d, { ...front, parts, again: plan }) : NONE;
    }
    if (front.app === 'word' && ((a.do === 'type' && !a.into && !a.replace) || (a.do === 'office' && a.app === 'word' && a.act === 'type'))) return this.write(d, front, a.text);
    if (a.do === 'work' && front.app === 'word') { const plan = async (): Promise<Part[] | undefined> => { const f = await this.facts(front, paperFacts), p = f && !f.locked && !(f.readonly && !f.filed) ? paperPart(f, a) : undefined; return p && [p]; }; const parts = await plan(); return parts ? this.order(d, { ...front, parts, again: plan }) : NONE; }
    if (a.do === 'work' && front.app === 'powerpoint') {
      if (a.what === 'picture') return this.picture(d, front, a.name); const f = await this.facts(front, deckFacts), p = f && deckPart(f, a); if (!p) return NONE;
      return p.over ? this.twice(d, { ...front, parts: [p] }, 'full', { ...front, parts: [{ ...p, ops: p.over.ops }], title: p.over.title }, 'Okay, it stays as it is.') : this.order(d, { ...front, parts: [p] });
    }
    return NONE;
  }
  /** Orders that are more than a few operations for the one window in front. */
  private async special(d: Lent, front: Win, all: Win[], o: Said): Promise<Way | undefined> {
    const only = (app: OfficeApp): Win | undefined => all.find((x) => x.app === app); // the list of windows begins with the front ones
    switch (o.what) {
      case 'new': return this.fresh(d, front, true);
      case 'back': { let n = 0; for (; n < o.n; n++) { const r = await this.undo(d, front).catch((e: unknown) => { if (n && e instanceof Unsure) throw new Unsure(`I took back ${n} of ${o.n}. ${e.message}`); throw e; }); if (!r.n) break; } if (!n) throw new Unsure('I have nothing here that I could take back.'); return { n: 1, say: n < o.n ? `I took back ${n}. There is nothing more of mine to take back.` : `Done. The last ${n === 1 ? 'one is' : `${n} are`} taken back.` }; }
      case 'pdf': return this.save(d, front, { pdf: true, ...(o.name ? { name: o.name } : {}), ...(o.folder ? { folder: o.folder } : {}) }, 1);
      case 'swap': {
        if (front.app !== 'word') return NONE; const seen = await this.ask(front, [{ op: 'seek', phrase: o.find }]); if (!seen) return NONE; const n = seen.n as number; if (!n) throw new Unsure(`I do not find "${o.find}" in the letter.`);
        // Said once and found many times: which one is meant is the owner's to say.
        const p = swap(o.find, o.put, n); return this.order(d, { ...front, parts: [p], ...(n > 1 && !o.all ? { title: `"${o.find}" stands in the letter ${n} times. Replace all of them with "${o.put}"?`, action: { free: false } } : {}) }).catch((e: unknown) => { if (e instanceof GateRefused && e.code === 'owner') throw new Unsure('Okay, the letter stays as it is.'); throw e; });
      }
      case 'chart2slide': {
        const from = only('excel'), to = only('powerpoint'); if (!from || !to) return NONE; const f = await this.facts(to, deckFacts); if (!f) return NONE; if (f.showing) throw new Unsure('The slide show is running. End it first, then I can write.'); if (!f.slides) throw new Unsure('There is no slide yet.');
        const r = await this.look(from, [{ op: 'picture' }], WORK_MS); if (!r || (r.stop && KEYS.has(r.stop.code))) return NONE; if (r.stop) throw new Unsure(r.stop.raw ? 'Excel did not give me the chart.' : r.stop.say); const { path: file, title } = r.did[0] as { path: string; title: string };
        try { const [way] = await Promise.all([this.order(d, { ...to, parts: [{ ops: [{ op: 'picture', path: file, about: title }], will: 'put the chart on the slide', done: () => 'the chart is on the slide' }] }), d.focus(String(to.hwnd)).catch((e: unknown) => { if (e instanceof Stopped) throw e; })]); return way; } finally { sweep(); }
      }
      case 'table2paper': { const from = only('excel'), to = only('word'); if (!from || !to) return NONE; const rows = await this.rows(from); return rows ? this.over(d, to, { ops: [{ op: 'table', rows, head: true }], will: 'put the table into the letter', done: () => 'the table is in the letter' }) : NONE; }
      default: return undefined;
    }
  }
  /** The whole table of the sheet as it is shown, with what stands under it. */
  private async rows(from: Win): Promise<string[][] | undefined> { const f = await this.facts(from, sheetFacts); if (!f || f.big) return undefined; const t = table(f); if ((t.end - t.top + 1) * (t.right - t.left + 1) > 400) throw new Unsure('That table is too large for this.'); return (await this.ask(from, [{ op: 'grid', area: [t.top, t.left, t.end, t.right] }]))?.rows as string[][] | undefined; }
  private async over(d: Lent, to: Win, part: Part): Promise<Way> { const [way] = await Promise.all([this.order(d, { ...to, parts: [part] }), d.focus(String(to.hwnd)).catch((e: unknown) => { if (e instanceof Stopped) throw e; })]); return way; }
  /** A picture of the owner on the slide: the newest, or the one of this name. */
  private async picture(d: Lent, w: Win, name?: string): Promise<Way> {
    const f = await this.facts(w, deckFacts); if (!f) return NONE; if (f.showing) throw new Unsure('The slide show is running. End it first, then I can write.'); const r = await d.tool('find_files', { type: 'picture', max: 5, ...(name ? { name } : {}) }), at = r.text.indexOf('{"files"'), files = r.ok && at >= 0 ? (JSON.parse(r.text.slice(at, r.text.lastIndexOf('}') + 1)) as { files: { path: string }[] }).files.map((x) => x.path) : [], same = name ? files.filter((x) => path.win32.parse(x).name.toLowerCase() === name.toLowerCase()) : [], pick = same[0] ?? (name && files.length > 1 ? undefined : files[0]);
    if (!files.length) throw new Unsure(name ? `I find no picture called ${name}.` : 'I find no picture in your folders.'); if (!pick) throw new Unsure(`I find ${files.length} pictures with that name. Say the whole name of one.`); if (!/\.(?:png|jpe?g|gif|bmp)$/i.test(pick)) return NONE;
    return this.order(d, { ...w, parts: [{ ops: [{ op: 'picture', path: path.win32.normalize(pick) }], will: 'put a picture on the slide', done: () => `the picture ${path.win32.parse(pick).name} is on the slide` }] });
  }
  /** One value into one cell. What Excel would read as a formula, a date or something else of its own is typed as before, so that Excel decides. */
  private async cell(d: Lent, w: Win, cell: string, text: string): Promise<Way> {
    const m = /^([A-Z]{1,3})([1-9]\d*)$/.exec(cell), n = /^-?\d+(?:\.\d+)?$/.test(text.trim()) ? Number(text) : undefined; if (!m || (n === undefined && !/^\p{L}[\p{L}\p{M}\p{N} ,.()'&-]*$/u.test(text.trim())) || /^(?:true|false|wahr|falsch|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* ?\d+)$/i.test(text.trim())) return NONE;
    const op = { op: 'put' as const, r: +m[2]!, c: [...m[1]!].reduce((q, ch) => q * 26 + ch.charCodeAt(0) - 64, 0), rows: [[n ?? text.trim()]] }, part = (o: Op): Part[] => [{ ops: [o], will: `write ${text} into ${cell}`, done: (r) => `${cell} shows ${String(r[0]!.text)}` }];
    return this.twice(d, { ...w, parts: part(op) }, 'full', { ...w, parts: part({ ...op, over: true }), title: `There is something in ${cell} already. Write ${text} over it?` }, `Okay, ${cell} stays as it is.`);
  }
  /** A new, empty document. When the one in front is new and empty, that is the one. `asked`: the owner said "new". */
  private async fresh(d: Lent, w: Win, asked: boolean): Promise<Way> {
    let r = await this.ask(w, [{ op: 'facts' }]); if (!r && this.only) { if (await this.start(d)) return { n: 1, say: 'A new, empty one is open.' }; r = await this.ask(w, [{ op: 'facts' }]); } if (!r) return NONE; const kind = { excel: sheetFacts, word: paperFacts, powerpoint: deckFacts }[w.app].safeParse(r), f = kind.success ? kind.data : undefined; if (!f && r.open !== false) return NONE;
    if (!asked && f && !f.filed && (f.app === 'word' ? f.whole && !f.tail.trim() && !f.tables : f.app === 'excel' ? !f.tables.length && !f.charts && f.saved : !f.shapes.some((s) => s.text.trim()) && f.slides < 2)) return { n: 1 };
    return this.order(d, { ...w, parts: [{ ops: [{ op: 'new' }], will: 'open a new, empty one', done: () => (asked ? 'a new, empty one is open' : '') }] });
  }
  /** A program that was just opened stands on its first page, and there Office answers nobody (Excel and PowerPoint on the laptop, 29 Dec 2026): the empty paper is taken from that page. False: no first page came. */
  private async start(d: Lent): Promise<boolean> {
    const who = { run: d.run, by: 'owner' as const, ownerText: '', signal: d.signal }, look = () => d.control.look('desktop', { signal: d.signal, run: d.run, bare: true });
    for (const end = Date.now() + 6000; Date.now() < end; await sleep(150, d.signal)) {
      const l = await look().catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }); if (!l) continue; if (firstPage(l)) { await takePaper({ look, act: (s) => d.control.act(s, 'desktop', who), signal: d.signal }); return true; }
      if (/ [-–] /.test(l.title)) return false; // a paper is open
    }
    return false;
  }
  /** First without losing anything. When something is in the way, the owner is asked whether it may go. */
  private async twice(d: Lent, first: Order, code: 'exists' | 'full', then: Order, no: string): Promise<Way> {
    return this.order(d, first, code).catch((e: unknown) => { if (!(e instanceof Taken)) throw e; return this.order(d, { ...then, action: { kind: 'delete', risk: 2, reversible: code === 'full' } }).catch((e: unknown) => { if (e instanceof GateRefused && e.code === 'owner') throw new Unsure(no); throw e; }); });
  }
  private async facts<T>(w: Win, kind: z.ZodType<T>): Promise<T | undefined> { const f = kind.safeParse(await this.ask(w, [{ op: 'facts' }])); return f.success ? f.data : undefined; }
  /** Something is only read. A helper that still starts, or an Office that thinks long about its first answer, must not make the order slower than keys are: then the keys do this one, and the answer is waited for beside it. */
  private async look(w: Win, ops: Op[], ms = LOOK_MS): Promise<Answer | undefined> {
    const link = this.link()!, young = Date.now() - this.begun < 30_000; /* just opened: it needs a moment for its first answer, and the keys are slower still */ if (this.only || young) ms = Math.max(ms, 6000); if (this.late || !(await link.within(this.only || young ? 6000 : READY_MS))) return undefined; let t: NodeJS.Timeout | undefined; this.late = true;
    const p = link.ask(w.app, w.hwnd, ops, Math.max(ms, 15_000)).catch((): undefined => { this.deaf = Date.now() + 60_000; }).finally(() => { this.late = false; }); try { return await Promise.race([p, new Promise<undefined>((ok) => { t = setTimeout(() => ok(undefined), ms); })]); } finally { clearTimeout(t); }
  }

  /** What is said goes on where the letter ends. Somewhere in the middle only the cursor of the owner knows the place, so the keys do it. */
  private async write(d: Lent, w: Win, text: string): Promise<Way> {
    const f = await this.facts(w, paperFacts); if (!f || f.locked || (f.readonly && !f.filed) || !f.atEnd || f.selected) return NONE; const [one, ...more] = begin(text, f.tail).split(/\r?\n/), space = f.tail && !/\s$/.test(f.tail) && /^[\p{L}\p{N}]/u.test(one!) ? ' ' : '';
    return this.order(d, { ...w, parts: [{ ops: [{ op: 'write', on: true, lines: [{ text: space + one!, style: 'plain' }, ...more.map((t) => ({ text: t, style: 'plain' as const }))] }], will: `write in the letter: ${text}`, done: () => '' }] });
  }
  /** The total of the table into the sentence of the letter that waits for it. */
  private async carry(d: Lent, from: Win, to: Win, bold: boolean): Promise<Way> {
    if (from.app !== 'excel' || to.app !== 'word') return NONE; const front = d.focus(String(to.hwnd)).then(() => undefined, (e: unknown) => e), f = await this.facts(from, sheetFacts); if (!f || f.big) { await front; return NONE; }
    const cell = lastTotal(f), v = (await this.ask(from, [{ op: 'read', r: cell.r, c: cell.c }])) as { text: string; value: unknown } | undefined; if (!v) { await front; return NONE; } if (typeof v.value !== 'number') throw new Unsure('The total under this table shows no figure.');
    const say = figure(v.text, v.value), plan = async (): Promise<Part[] | undefined> => { const p = await this.facts(to, paperFacts); if (!p || p.locked || (p.readonly && !p.filed)) return undefined; const s = spot(p, say); return [{ ops: [{ op: 'slip', text: s.text, back: s.back, take: s.take, was: s.was, ...(bold ? { bold } : {}) }], will: `write the total ${say} into the letter${bold ? ', in bold' : ''}`, done: () => `${say} is in the letter${bold ? ', in bold' : ''}` }]; };
    const parts = await plan(); if (!parts) { await front; return NONE; } const [way, seen] = await Promise.all([this.order(d, { ...to, parts, again: plan }), front]); if (seen instanceof Stopped) throw seen; return way.n ? { ...way, n: 4 } : NONE;
  }

  /** Under a new name, as a PDF beside it, or the same file again. Another file with that name is lost only after a yes. */
  private async save(d: Lent, w: Win, a: { name?: string; folder?: string; pdf?: boolean } | undefined, n: number): Promise<Way> {
    if (!a) { const f = await this.ask(w, [{ op: 'facts' }]); if (!f) return NONE; if (!f.filed) throw new Unsure('It has no name yet. Tell me one, for example: save it as shopping list in documents.'); return this.order(d, { ...w, parts: [{ ops: [{ op: 'save' }], will: 'save it', done: () => 'saved' }] }); }
    const end = a.pdf ? '.pdf' : END[w.app]; let { name } = a, dir = a.folder === undefined ? undefined : d.folder(a.folder); if (a.folder !== undefined && !dir) { if (a.pdf) throw new Unsure(`I cannot find the folder ${a.folder}.`); return NONE; }
    if (!name || !dir) { const f = (await this.ask(w, [{ op: 'facts' }])) as { filed?: boolean; name?: string; path?: string } | undefined; if (!f) return NONE; if (f.filed && !a.pdf) return NONE; /* the keys keep it beside the old file */ name ??= f.filed ? path.win32.parse(String(f.name)).name : undefined; if (!name) throw new Unsure('It has no name yet. Tell me one, for example: save it as a PDF called shopping list.'); dir ??= f.filed && /^[A-Za-z]:\\/.test(String(f.path)) ? path.win32.dirname(String(f.path)) : d.folder('Documents'); }
    if (!dir || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()&'-]*$/u.test(name) || /[. ]$/.test(name) || /\.(?:xls|xlsm|xlsb|csv|doc|docm|rtf|txt|ppt|pptm)$/i.test(name) || (!a.pdf && /\.pdf$/i.test(name))) return NONE;
    const file = place(dir, name, end); if (!file) return NONE; const where = path.win32.basename(path.win32.dirname(file)), op: Op = { op: 'save', path: file, ...(a.pdf ? { pdf: true } : {}) }, part = (o: Op): Part[] => [{ ops: [o], will: `save it as ${a.pdf ? 'a PDF called ' : ''}${name} in ${where}`, done: () => `${a.pdf ? 'the PDF is' : 'saved as'} ${name} in ${where}` }];
    // A new file where there was none, as a new folder: nothing is lost, and nobody is asked.
    const way = await this.twice(d, { ...w, parts: part(op), action: { kind: 'write', risk: 1, reversible: false } }, 'exists', { ...w, parts: part({ ...op, over: true }), title: `Replace the file ${name}${end} in ${where}? What is in it now is lost.` }, `Okay, the old ${name} stays, and I did not save. Tell me another name.`); return way.n ? { ...way, n } : NONE;
  }
  private async ask(w: Win, ops: Op[]): Promise<Result | undefined> { const r = await this.look(w, ops); return !r || r.stop ? undefined : r.did[0]; }

  /** Takes back what was done last on the direct way, in one go. What the owner changed since is left alone. */
  private async undo(d: Lent, front: Win): Promise<Way> {
    const top = this.done.at(-1); if (!top) return NONE; if ('keys' in top) { this.done.pop(); return NONE; } if (top.hwnd !== front.hwnd) return NONE; const ids = [...top.ids].reverse(), text = top.half ? `Put ${NAME[top.app]} back as it was before the order that broke off? What you wrote in the same place since then is lost.` : `${NAME[top.app]}: take back the last order`; let ok = false; const t0 = performance.now();
    try {
      const r = await this.ctx.gate.execute(this.action(top, ids.map((id) => ({ op: 'undo', id })), text, top.half ? { kind: 'delete', risk: 2 } : {}), { runId: d.run.id, origin: d.run.origin, labels: d.run.labels, signal: d.signal, agentId: d.run.agentId }, () => this.link()!.ask(top.app, top.hwnd, ids.map((id) => ({ op: 'undo', id })), WORK_MS), { title: text, ttlMs: d.control.askMs });
      if (!r.stop) { this.done.pop(); ok = true; return { n: 1, say: 'Done. It is as it was before.' }; }
      if (KEYS.has(r.stop.code) && !r.did.length) return NONE; top.ids = top.ids.slice(0, top.ids.length - r.did.length); if (r.stop.code === 'changed') this.done.pop();
      throw new Unsure(`${r.did.length ? 'I took back only a part. ' : 'I did not take it back. '}${r.stop.raw ? `${NAME[top.app]} refused.` : r.stop.say}`);
    } finally { this.tell1(d, text, t0, ok); }
  }
  private tell1(d: Lent, text: string, t0: number, ok: boolean): void { this.mine.add(`${d.run.id} ${text}`); this.ctx.bus.emit({ type: 'screen.action', runId: d.run.id, text, ms: Math.round(performance.now() - t0), ok }); this.mine.clear(); }
  private action(w: Win, ops: Op[], preview: string, more: Omit<Partial<GateAction>, 'free'> & { free?: boolean } = {}): GateAction { const { free: _free, ...rest } = more; return { tool: 'office', kind: 'unclear', risk: 2, reversible: true, ...(more.kind || more.free === false ? {} : { free: true as const }), args: { app: w.app, window: w.hwnd, ops }, preview, ...rest }; }

  /** One order, one question at most, one line in the log. */
  private async order(d: Lent, o: Order, taken?: 'exists' | 'full'): Promise<Way> {
    const t0 = performance.now(), ops = o.parts.flatMap((p) => p.ops), text = `${NAME[o.app]}: ${o.parts.map((p) => p.will).join('; ')}`, link = this.link()!; let ok = false; d.signal.throwIfAborted(); d.control.labels(d.run, {}); // what a sheet or a letter says is private, and it is outside text
    if (o.parts.every((p) => p.reads)) { const r = await this.look(o, ops); return r ? this.tell(o, r) : NONE; }
    try {
      this.only = true; // the direct way is chosen: a slow answer while it is checked again is not a change
      const r = await this.ctx.gate.execute(this.action(o, ops, o.title ?? text, o.action), { runId: d.run.id, origin: d.run.origin, labels: d.run.labels, signal: d.signal, agentId: d.run.agentId }, () => { if (d.signal.aborted) throw new Stopped(); return link.ask(o.app, o.hwnd, ops, WORK_MS); }, { title: o.title ?? text, ttlMs: d.control.askMs, ...(o.again ? { recheck: async () => this.action(o, (await o.again!())?.flatMap((p) => p.ops) ?? [], o.title ?? text, o.action) } : {}) })
        .catch((e: unknown) => { if (/did not answer in time|helper stopped/i.test(e instanceof Error ? e.message : '')) throw new Unsure(`${NAME[o.app]} did not answer, so I do not know how far it came. Please have a look before you say it again.`); throw e; });
      if (taken && r.stop?.code === taken) throw new Taken(); const end = this.tell(o, r); ok = !r.stop; return end;
    } finally { this.tell1(d, o.app === 'word' && o.parts.some((p) => p.ops.some((x) => x.op === 'write')) ? 'Word: write in the letter' : text, t0, ok); }
  }
  /** What was really done, in words. Everything said here was read back by the script before it answered. */
  private tell(w: Order, r: Answer): Way {
    if (r.stop && !r.did.length && !r.stop.left && (KEYS.has(r.stop.code) || r.stop.raw)) return NONE; // nothing was touched: the keys do it all
    const ids = [...r.did.flatMap((x) => (typeof x.undo === 'number' ? [x.undo] : [])), ...(r.stop?.undo ? [r.stop.undo] : [])]; if (ids.length) this.keep({ app: w.app, hwnd: w.hwnd, ids, ...(r.stop?.undo ? { half: true as const } : {}) });
    const said: string[] = []; let at = 0, n = 0; for (const p of w.parts) { const got = r.did.slice(at, at + p.ops.length) as Result[]; if (got.length < p.ops.length) break; const s = p.done(got); if (s) said.push(s); at += p.ops.length; n++; }
    if (!r.stop) return { n, ...(said.length ? { say: `Done. ${list(said)}.` } : {}) };
    // Broken off in the middle: exactly what is done, what is not, and why. The keys do not go on from here: what stopped Office, a cell being written in or an open window, would swallow them.
    const why = r.stop.raw ? `${NAME[w.app]} refused.` : r.stop.say, begun = r.did.length > at, open = w.parts.slice(n).map((p) => p.will), more = w.parts.length > 1 || begun;
    throw new Unsure([...(said.length ? [`${list(said)}.`] : []), more ? `Not done: ${open.join('; ')}.` : 'Not done.', why, ...(begun ? ['Of the first of these a part is there.'] : []), ...(r.stop.left ? [r.stop.undo ? 'Something half done is still there. Say undo that, and I put it back.' : 'Something half done is still there. Ctrl and Z takes it back.'] : ids.length ? ['Say undo that to take back what is done.'] : [])].join(' '));
  }
}
class Taken extends Error {}
/** Is it worth asking which window is in front? Most acts have nothing to do with Office. */
const likes = (a: Act, b?: Act): boolean => a.do === 'work' || a.do === 'save' || a.do === 'saveAs' || a.do === 'type' || a.do === 'blank' || a.do === 'office' || (a.do === 'keys' && a.chord === 'ctrl+z') || (a.do === 'focus' && (b?.do === 'saveAs' || (b?.do === 'work' && (b.what === 'lift' || b.what === 'lend'))));
