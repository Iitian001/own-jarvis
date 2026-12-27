/**
 * The direct way into Excel, Word and PowerPoint: a whole order goes to the running program as named operations (ops.ts, server/tools/os/host.ps1), is read back there, and is done while keys would still look for the first cell.
 * It is tried first. When Office does not answer for this window, a cell is being edited or a window in it is open, nothing was touched and the keys do it as before (server/fastlane/sheets.ts, works.ts).
 * One order is one action at the gate. What can be taken back is `free`: the owner said it, nothing is lost, and "undo that" brings the old state back.
 */
import path from 'node:path';
import type { z } from 'zod';
import type { GateAction, RunHandle } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { GateRefused } from '../core/gate.ts';
import type { ScreenControl } from '../screen/control.ts';
import { Stopped } from '../screen/types.ts';
import { Unsure } from '../fastlane/web.ts';
import type { Act } from '../fastlane/grammar.ts';
import { officeLink, type OfficeLink } from './link.ts';
import { paperFacts, sheetFacts, type Answer, type OfficeApp, type Op } from './ops.ts';
import { figure, spot } from './paper.ts';
import { lastTotal, sheetParts, type Part, type Result, type Work } from './sheet.ts';

/** What the job lends: see Job in server/fastlane/plan.ts. */
export type Lent = { control: ScreenControl; run: RunHandle; signal: AbortSignal; /** brings a window to the front */ focus(windowId: string): Promise<unknown>; /** full path of "Documents" and the like, with a \ at the end */ folder(name: string): string | undefined };
type Win = { hwnd: number; app: OfficeApp };
type Done = Win & { ids: number[] } | { /** the run that did something with keys: that is taken back with a key */ keys: string };
type Order = Win & { parts: Part[]; /** the same again, right before it is done after a question */ again?: () => Promise<Part[] | undefined>; action?: Partial<GateAction>; title?: string };
export type Way = { /** so many acts are done; 0: the keys do them */ n: number; say?: string };
const APPS: Record<string, OfficeApp> = { excel: 'excel', winword: 'word', powerpnt: 'powerpoint' }, NAME: Record<OfficeApp, string> = { excel: 'Excel', word: 'Word', powerpoint: 'PowerPoint' }, END: Record<OfficeApp, string> = { excel: '.xlsx', word: '.docx', powerpoint: '.pptx' };
const appOf = (exe: string): OfficeApp | undefined => APPS[exe.toLowerCase().replace(/\.exe$/, '')];
/** Nothing was touched, and the keys may still manage it. */
const KEYS = new Set(['closed', 'other', 'busy', 'noundo']), SHEET = new Set(['order', 'sum', 'stats', 'graph']), NONE: Way = { n: 0 };
const list = (l: string[]): string => { const s = l.length < 2 ? l.join('') : l.length === 2 ? l.join(' and ') : `${l.slice(0, -1).join(', ')}, and ${l.at(-1)}`; return s && s[0]!.toUpperCase() + s.slice(1); };
/** How long Office may take to say what is there, and to do it. The keys take over after the first; after the second nobody knows what was done, so it is said. */
const LOOK_MS = 2500, WORK_MS = 15_000;

export class OfficeHand {
  private ctx: ModuleContext; private link: () => OfficeLink | undefined; private deaf = 0; /** newest last */ private done: Done[] = []; private mine = new Set<string>();
  constructor(ctx: ModuleContext, link: () => OfficeLink | undefined = officeLink) {
    this.ctx = ctx; this.link = link; ctx.onStop(ctx.bus.on('screen.action', (e) => { const top = this.done.at(-1); if (e.ok && top && !this.mine.delete(`${e.runId} ${e.text}`) && !('keys' in top && top.keys === e.runId) && /^(?:Type into|Press (?!ctrl\+(?:home|end|z|y|s)\b|esc\b)|(?:Unt|T)ick|Choose|Drag|Double)/.test(e.text)) this.keep({ keys: e.runId }); }));
  }
  /** An Office window is there or on its way: the helper is started, so that the first order does not wait for it. */
  warm(apps: string[]): void { if (apps.some(appOf)) this.link()?.warm(); }
  private keep(d: Done): void { this.done.push(d); this.done.splice(0, this.done.length - 30); }

  /** Does the first of these acts, and as many after it as belong to it. */
  async direct(d: Lent, acts: Act[]): Promise<Way> {
    const a = acts[0], [b, c, e] = acts.slice(1); if (!a || !likes(a, b) || !this.link() || Date.now() < this.deaf || d.control.heldByOwner || !['owner', 'voice'].includes(d.run.origin)) return NONE;
    if (d.control.coming && (await d.control.landed(d.signal))) return NONE; // a program that was just started has no window yet
    const w = await d.control.desktop.windows(), at = (id: number | string): Win | undefined => { const x = w.windows.find((y) => String(y.hwnd) === String(id)), app = x && !x.admin ? appOf(x.app) : undefined; return x && app && { hwnd: x.hwnd, app }; }, front = at(w.front);
    if (a.do === 'focus') {
      const win = at(a.windowId); if (!win) return NONE; if (b?.do === 'saveAs') return this.save(d, win, b, 2);
      if (b?.do === 'work' && b.what === 'lift' && c?.do === 'focus' && e?.do === 'work' && e.what === 'drop') { const to = at(c.windowId); return to ? this.carry(d, win, to, !!e.bold) : NONE; } return NONE;
    }
    if (!front) return NONE; if (a.do === 'keys') return a.chord === 'ctrl+z' && acts.length === 1 ? this.undo(d, front) : NONE; if (a.do === 'save') return this.save(d, front, undefined, 1); if (a.do === 'saveAs') return this.save(d, front, a, 1);
    if (a.do === 'work' && front.app === 'excel' && SHEET.has(a.what)) {
      const l: Work[] = []; for (const x of acts) { if (x.do !== 'work') break; l.push(x); }
      const plan = async (): Promise<Part[] | undefined> => { const f = await this.facts(front, sheetFacts); return f && !f.big && !f.locked ? sheetParts(f, l) : undefined; }; const parts = await plan(); return parts?.length ? this.order(d, { ...front, parts, again: plan }) : NONE;
    }
    if (front.app === 'word' && ((a.do === 'type' && !a.into && !a.replace) || (a.do === 'office' && a.app === 'word' && a.act === 'type'))) return this.write(d, front, a.text);
    return NONE;
  }
  private async facts<T>(w: Win, kind: z.ZodType<T>): Promise<T | undefined> {
    const r = await this.link()!.ask(w.app, w.hwnd, [{ op: 'facts' }], LOOK_MS).catch(() => { this.deaf = Date.now() + 60_000; return undefined; }), f = kind.safeParse(r?.did[0]); return f.success ? f.data : undefined;
  }

  /** What is said goes on where the letter ends. Somewhere in the middle only the cursor of the owner knows the place, so the keys do it. */
  private async write(d: Lent, w: Win, text: string): Promise<Way> {
    const f = await this.facts(w, paperFacts); if (!f || f.locked || (f.readonly && !f.filed) || !f.atEnd || f.selected) return NONE; const [one, ...more] = text.split(/\r?\n/), space = f.tail && !/\s$/.test(f.tail) && /^[\p{L}\p{N}]/u.test(one!) ? ' ' : '';
    return this.order(d, { ...w, parts: [{ ops: [{ op: 'write', on: true, lines: [{ text: space + one!, style: 'plain' }, ...more.map((t) => ({ text: t, style: 'plain' as const }))] }], will: `write in the letter: ${text}`, done: () => '' }] });
  }
  /** The total of the table into the sentence of the letter that waits for it. */
  private async carry(d: Lent, from: Win, to: Win, bold: boolean): Promise<Way> {
    if (from.app !== 'excel' || to.app !== 'word') return NONE; const front = d.focus(String(to.hwnd)).then(() => undefined, (e: unknown) => e), f = await this.facts(from, sheetFacts); if (!f || f.big) { await front; return NONE; }
    const cell = lastTotal(f), r = await this.link()!.ask('excel', from.hwnd, [{ op: 'read', r: cell.r, c: cell.c }], LOOK_MS).catch(() => undefined), v = r?.did[0] as { text: string; value: unknown } | undefined; if (!v) { await front; return NONE; } if (typeof v.value !== 'number') throw new Unsure('The total under this table shows no figure.');
    const say = figure(v.text, v.value), plan = async (): Promise<Part[] | undefined> => { const p = await this.facts(to, paperFacts); if (!p || p.locked || (p.readonly && !p.filed)) return undefined; const s = spot(p, say); return [{ ops: [{ op: 'slip', text: s.text, back: s.back, take: s.take, was: s.was, ...(bold ? { bold } : {}) }], will: `write the total ${say} into the letter${bold ? ', in bold' : ''}`, done: () => `${say} is in the letter${bold ? ', in bold' : ''}` }]; };
    const parts = await plan(); if (!parts) { await front; return NONE; } const [way, seen] = await Promise.all([this.order(d, { ...to, parts, again: plan }), front]); if (seen instanceof Stopped) throw seen; return way.n ? { ...way, n: 4 } : NONE;
  }

  /** Under a new name, or the same file again. Another file with that name is lost only after a yes. */
  private async save(d: Lent, w: Win, a: { name: string; folder?: string } | undefined, n: number): Promise<Way> {
    const ops: Op[] = []; let where = ''; if (a) {
      if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()&'-]*$/u.test(a.name) || /[. ]$/.test(a.name)) return NONE; const dir = d.folder(a.folder ?? 'Documents'); if (!dir) return NONE; const p = `${dir}${dir.endsWith('\\') ? '' : '\\'}${a.name}${a.name.toLowerCase().endsWith(END[w.app]) ? '' : END[w.app]}`; if (/\.(?:xls|xlsm|xlsb|csv|doc|docm|rtf|txt|pdf|ppt|pptm)$/i.test(a.name)) return NONE;
      if (!a.folder) { const f = await this.ask(w, [{ op: 'facts' }]); if (!f || (f as { filed?: boolean }).filed) return NONE; /* the keys keep it beside the old file */ } where = path.win32.basename(dir.replace(/\\+$/, '')); ops.push({ op: 'save', path: p });
    } else { const f = await this.ask(w, [{ op: 'facts' }]); if (!f) return NONE; if (!f.filed) throw new Unsure('It has no name yet. Tell me one, for example: save it as shopping list in documents.'); ops.push({ op: 'save' }); }
    const said = a ? `saved as ${a.name}${where ? ` in ${where}` : ''}` : 'saved', part = (ops: Op[]): Part[] => [{ ops, will: a ? `save it as ${a.name} in ${where}` : 'save it', done: () => said }];
    // A new file where there was none, as a new folder: nothing is lost, and nobody is asked.
    const way = await this.order(d, { ...w, parts: part(ops), action: a ? { kind: 'write', risk: 1, reversible: false } : {} }, true).catch(async (e: unknown) => {
      if (!(e instanceof Taken) || !a) throw e; const title = `Replace the file ${a.name}${END[w.app]} in ${where}? What is in it now is lost.`;
      return this.order(d, { ...w, parts: part([{ ...ops[0]!, over: true } as Op]), title, action: { kind: 'delete', risk: 2, reversible: false } }).catch((e: unknown) => { if (e instanceof GateRefused && e.code === 'owner') throw new Unsure(`Okay, the old ${a.name} stays, and I did not save. Tell me another name.`); throw e; });
    }); return way.n ? { ...way, n } : NONE;
  }
  private async ask(w: Win, ops: Op[]): Promise<Result | undefined> { return this.link()!.ask(w.app, w.hwnd, ops, LOOK_MS).then((r) => (r.stop ? undefined : r.did[0]), () => undefined); }

  /** Takes back what was done last on the direct way, in one go. What the owner changed since is left alone. */
  private async undo(d: Lent, front: Win): Promise<Way> {
    const top = this.done.at(-1); if (!top) return NONE; if ('keys' in top) { this.done.pop(); return NONE; } if (top.hwnd !== front.hwnd) return NONE; const ids = [...top.ids].reverse(), text = `${NAME[top.app]}: take back the last order`; let ok = false; const t0 = performance.now();
    try {
      const r = await this.ctx.gate.execute(this.action(top, ids.map((id) => ({ op: 'undo', id })), text), { runId: d.run.id, origin: d.run.origin, labels: d.run.labels, signal: d.signal, agentId: d.run.agentId }, () => this.link()!.ask(top.app, top.hwnd, ids.map((id) => ({ op: 'undo', id })), WORK_MS), { title: text, ttlMs: d.control.askMs });
      if (!r.stop) { this.done.pop(); ok = true; return { n: 1, say: 'Done. It is as it was before.' }; }
      if (KEYS.has(r.stop.code) && !r.did.length) return NONE; top.ids = top.ids.slice(0, top.ids.length - r.did.length); if (r.stop.code === 'changed') this.done.pop();
      throw new Unsure(`${r.did.length ? 'I took back only a part. ' : 'I did not take it back. '}${r.stop.raw ? `${NAME[top.app]} refused.` : r.stop.say}`);
    } finally { this.tell1(d, text, t0, ok); }
  }
  private tell1(d: Lent, text: string, t0: number, ok: boolean): void { this.mine.add(`${d.run.id} ${text}`); this.ctx.bus.emit({ type: 'screen.action', runId: d.run.id, text, ms: Math.round(performance.now() - t0), ok }); this.mine.clear(); }
  private action(w: Win, ops: Op[], preview: string, more: Partial<GateAction> = {}): GateAction { return { tool: 'office', kind: 'unclear', risk: 2, reversible: true, ...(more.kind ? {} : { free: true as const }), args: { app: w.app, window: w.hwnd, ops }, preview, ...more }; }

  /** One order, one question at most, one line in the log. */
  private async order(d: Lent, o: Order, taken = false): Promise<Way> {
    const t0 = performance.now(), ops = o.parts.flatMap((p) => p.ops), text = `${NAME[o.app]}: ${o.parts.map((p) => p.will).join('; ')}`, link = this.link()!; let ok = false; d.signal.throwIfAborted(); d.control.labels(d.run, {}); // what a sheet or a letter says is private, and it is outside text
    try {
      const r = await this.ctx.gate.execute(this.action(o, ops, o.title ?? text, o.action), { runId: d.run.id, origin: d.run.origin, labels: d.run.labels, signal: d.signal, agentId: d.run.agentId }, () => { if (d.signal.aborted) throw new Stopped(); return link.ask(o.app, o.hwnd, ops, WORK_MS); }, { title: o.title ?? text, ttlMs: d.control.askMs, ...(o.again ? { recheck: async () => this.action(o, (await o.again!())?.flatMap((p) => p.ops) ?? [], o.title ?? text, o.action) } : {}) })
        .catch((e: unknown) => { if (/did not answer in time|helper stopped/i.test(e instanceof Error ? e.message : '')) throw new Unsure(`${NAME[o.app]} did not answer, so I do not know how far it came. Please have a look before you say it again.`); throw e; });
      if (taken && r.stop?.code === 'exists') throw new Taken(); const end = this.tell(o, r); ok = !r.stop; return end;
    } finally { this.tell1(d, o.app === 'word' && o.parts.some((p) => p.ops.some((x) => x.op === 'write')) ? 'Word: write in the letter' : text, t0, ok); }
  }
  /** What was really done, in words. Everything said here was read back by the script before it answered. */
  private tell(w: Order, r: Answer): Way {
    const ids = r.did.flatMap((x) => (typeof x.undo === 'number' ? [x.undo] : [])); if (ids.length) this.keep({ app: w.app, hwnd: w.hwnd, ids });
    const said: string[] = []; let at = 0, n = 0; for (const p of w.parts) { const got = r.did.slice(at, at + p.ops.length) as Result[]; if (got.length < p.ops.length) break; const s = p.done(got); if (s) said.push(s); at += p.ops.length; n++; }
    const so = said.length ? `Done. ${list(said)}.` : ''; if (!r.stop) return { n, ...(so ? { say: so } : {}) };
    if (!r.stop.left && (KEYS.has(r.stop.code) || r.stop.raw) && r.did.length === at) return { n, ...(so ? { say: so } : {}) }; // from this order on the keys go on
    throw new Unsure(`${so ? `${so.slice(6)} ` : ''}Not finished: ${r.stop.raw ? `${NAME[w.app]} refused the next step.` : r.stop.say}${r.stop.left ? ' Something half done is still there, so please have a look.' : ''}`);
  }
}
class Taken extends Error {}
/** Is it worth asking which window is in front? Most acts have nothing to do with Office. */
const likes = (a: Act, b?: Act): boolean => a.do === 'work' || a.do === 'save' || a.do === 'saveAs' || a.do === 'type' || a.do === 'office' || (a.do === 'keys' && a.chord === 'ctrl+z') || (a.do === 'focus' && (b?.do === 'saveAs' || (b?.do === 'work' && b.what === 'lift')));
