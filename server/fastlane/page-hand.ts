/**
 * Does on the page in front what the owner said about it (page-words.ts): press the second one, fill the form, tick, choose from a list.
 * It only finds and orders the steps. Every step goes through the gate like every other one, so what is not shown to be safe still asks. It remembers the last thing ("it") and an open question ("which one?") and no words of a page.
 */
import type { Control, Look } from '../../shared/index.ts';
import { BROWSERS, sleep, type Step } from '../screen/types.ts';
import { answerWords, mailText, pageWords, type PageAct, type Part, type Spot } from './page-words.ts';
import { labelOf, pictures, reading, resolve, rollTo, roleOf, stateOf, type Found, type Want } from './page-spots.ts';
import { pick } from './text.ts';
import { page, Unsure } from './web.ts';

/** What a job lends for this: its look, its steps and its labels. */
export type Reach = { look(): Promise<Look>; step(s: Step): Promise<unknown>; write(ref: string, text: string, title: string): Promise<void>; /** several fields in one go; how many of them are done */ all?(s: { ref: string; text: string }[]): Promise<number>; /** one picture of the page as a file; the words that say how it went */ save?(p: { page: string; picture: string; nth: number; name?: string; /** the page that was in front when the owner said it */ was?: string }): Promise<string>; mark(l: Look): void; signal: AbortSignal };
type Open = { act: PageAct; slot: string; conversation: string; until: number };
const WAIT = 1500, even = (s: string): string => s.replace(/\s+/g, ' ').trim(), NEEDS: Partial<Record<PageAct['act'], string>> = { click: 'what', fill: 'into', tick: 'what', choose: 'option', save: 'what' };
/** The names nearly every form uses. Such a field may still be on its way when the page was just opened. */
const USUAL = /^(?:your |full |first |last )?(?:name|e-?mail|message|subject|phone|surname|comment)s?$/;
/** Words from the ear have no capitals of their own: a name gets them, a message begins with one. Typed words stay as they are. */
const spoken = (text: string, name: string): string => (/\b(?:sur|first |last |full |your )?name\b/i.test(name) && !/[@\d]/.test(text) ? text.replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase()) : /message|comment|note|feedback/i.test(name) ? text.replace(/^\p{Ll}/u, (x) => x.toUpperCase()) : text);

export class PageHand {
  private last?: { ref: string; name: string }; private open?: Open; private asked?: { l: Look; at: number }; private stood?: string;
  /** Is this sentence about the page in front? Only when the page has what it names, or when the words can mean nothing else. */
  async wish(o: { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal }, look: () => Promise<Look | undefined>, other: boolean): Promise<PageAct | undefined> {
    const q = this.open?.conversation === o.conversationId && this.open.until > Date.now() ? this.open : undefined; this.open = undefined;
    const more = q && !other ? answerWords(o.text) : undefined; this.stood = undefined; let a = more ? ({ ...q!.act, [q!.slot]: { ...(q!.act as never as Record<string, Spot>)[q!.slot], ...more } } as PageAct) : pageWords(o.text);
    if (!a || !CAN.has(a.act) || (other && !a.sure)) return undefined; if (o.source === 'voice') a = heard(a);
    const slot = NEEDS[a.act], s = slot ? (a as never as Record<string, Spot>)[slot]! : undefined, usual = a.act === 'form' || (a.act === 'fill' && USUAL.test(s!.name ?? ''));
    for (const end = Date.now() + (usual ? 900 : 0); ; ) {
      const l = await look(); if (!l?.url || !BROWSERS.test(l.app)) return undefined; this.asked = { l, at: Date.now() }; this.stood ??= l.url;
      const f = a.act === 'form' ? a.parts.map((p) => resolve(l, p.into, 'form')).find((x) => !('none' in x)) ?? { none: true } : a.act === 'choose' ? (this.options(l, a.option).length || combos(l, a.from).length ? { hit: true } : { none: true }) : s ? resolve(l, s, a.act, this.last) : { hit: true };
      if (!('none' in f)) return a; if (Date.now() >= end) return a.sure || more ? a : undefined; await sleep(80, o.signal);
    }
  }
  /** Waits for it as a person does: a page that is still loading gets a moment. */
  private async find(r: Reach, s: Spot, want: Want, wait = WAIT): Promise<{ c: Control; l: Look }> {
    let l = this.asked && Date.now() - this.asked.at < 250 ? this.asked.l : await r.look(), f: Found; this.asked = undefined;
    for (const end = Date.now() + wait; ; ) { f = resolve(l, s, want, this.last); if (!('none' in f) || Date.now() > end) break; await sleep(60, r.signal); l = await r.look(); }
    r.mark(l); if ('hit' in f) return { c: f.hit, l }; if ('many' in f) throw new Many(said(s), f.many.map((m) => m.near)); throw new Unsure(`I do not see ${said(s)} on this page.`);
  }
  /** The thing to press, with its middle on the page. After a scroll it is looked for again by the same words, so nothing old is pressed. */
  private async near(r: Reach, s: Spot): Promise<{ c: Control; l: Look }> {
    let f = await this.find(r, s, 'click'); for (let n = 0; n < 3; n++) { const by = rollTo(f.c, f.l), y = f.c.box?.[1]; if (!by) return f; await r.step({ do: 'scroll', dy: by }); for (let was = y, end = Date.now() + 1200, idle = Date.now() + 400; ; await sleep(40, r.signal)) { f = await this.find(r, s, 'click'); const now = f.c.box?.[1]; if (Date.now() > end || (now === was && (now !== y || Date.now() > idle))) break; was = now; } } // browsers glide: only a place that is the same twice is the place
    if (rollTo(f.c, f.l)) throw new Unsure(`I see ${said(s)} only at the edge of the page and cannot scroll to it.`); return f;
  }
  async run(a: PageAct, r: Reach, conversation: string): Promise<string | undefined> {
    try { return await this.go(a, r); } catch (e) { const slot = NEEDS[a.act]; if (e instanceof Many && slot) this.open = { act: a, slot, conversation, until: Date.now() + 90_000 }; throw e; }
  }
  private async go(a: PageAct, r: Reach): Promise<string | undefined> {
    switch (a.act) {
      case 'click': { const { c } = await this.near(r, a.what); this.last = { ref: c.ref, name: c.name }; await r.step({ do: 'press', at: { ref: c.ref }, ...(a.how === 'double' ? { count: 2 } : a.how === 'right' ? { button: 'right' } : {}) }); return undefined; }
      case 'fill': { const { c, l } = await this.find(r, a.into, 'fill'); if (/^combo/.test(c.role) && !/edit/.test(c.role) && a.text && await this.fromList(r, c, { name: a.text })) return undefined; await this.put(r, c, l, a.text); return undefined; }
      case 'form': return this.form(r, a.parts);
      case 'tick': {
        const { c } = await this.find(r, a.what, 'tick'), on = (x: Control): boolean => /\b(on|selected)\b/.test(stateOf(x)); this.last = { ref: c.ref, name: c.name }; if (on(c) === a.on) return `It is ${a.on ? 'ticked' : 'not ticked'} already.`;
        await r.step({ do: 'press', at: { ref: c.ref } }); for (const end = Date.now() + WAIT; ; await sleep(60, r.signal)) { const now = (await r.look()).controls.find((x) => x.ref === c.ref); if (!now || on(now) === a.on) return undefined; if (Date.now() > end) throw new Unsure(`Not finished: I pressed it, but it is still ${a.on ? 'not ticked' : 'ticked'}.`); }
      }
      case 'choose': {
        const l = await r.look(); r.mark(l); const free = a.from ? [] : this.options(l, a.option); if (free.length === 1) { await r.step({ do: 'press', at: { ref: free[0]!.ref } }); return undefined; }
        const lists = combos(l, a.from); for (const c of lists.length === 1 || a.from ? lists.slice(0, 1) : lists) if (await this.fromList(r, c, a.option)) return undefined;
        throw new Unsure(lists.length ? `I do not see ${said(a.option)} in that list.` : a.from ? `I do not see ${said(a.from)} on this page.` : `I do not see ${said(a.option)} on this page.`);
      }
      case 'find': {
        let hit: { c: Control; l: Look }; try { hit = await this.find(r, SEARCH, 'fill', 600); } catch (e) { if (!(e instanceof Unsure) || e instanceof Many) throw e; const { c } = await this.find(r, { name: 'search' }, 'click', 0).catch(() => { throw new Unsure('I do not see a search field on this page.'); }); await r.step({ do: 'press', at: { ref: c.ref } }); hit = await this.find(r, SEARCH, 'fill'); } // many pages show the field only after a press on the magnifier
        if (!hit.c.focused) await r.step({ do: 'press', at: { ref: hit.c.ref } }); await this.put(r, hit.c, hit.l, a.text); await r.step({ do: 'keys', chord: 'enter' }); return undefined;
      }
      case 'save': {
        const { c, l } = await this.find(r, a.what, 'copy'); this.last = { ref: c.ref, name: c.name }; if (!c.name.trim() || !r.save) throw new Unsure('This picture has no name on the page, so I cannot tell which file it is. Use the download button of the page.');
        const { all } = page(l), twins = pictures(all).filter((x) => x.name === c.name); return r.save({ page: l.url!, picture: c.name, nth: Math.max(0, twins.findIndex((x) => x.ref === c.ref)), ...(a.as ? { name: a.as } : {}), ...(this.stood ? { was: this.stood } : {}) });
      }
      default: throw new Unsure('I cannot do that on a page yet.');
    }
  }
  private async put(r: Reach, c: Control, l: Look, text: string): Promise<void> {
    this.last = { ref: c.ref, name: c.name }; const mail = isMail(c, l) ? mailText(text) : text; await r.write(c.ref, mail, l.title); await this.holds(r, [{ ref: c.ref, text: mail }]);
  }
  /** Looks again until every field shows what was written. Never types a second time. */
  private async holds(r: Reach, want: { ref: string; text: string }[]): Promise<void> {
    for (const end = Date.now() + WAIT; ; await sleep(50, r.signal)) {
      const l = await r.look(), ok = want.every((w) => { const c = l.controls.find((x) => x.ref === w.ref); if (!c || c.secret) return true; const v = even(c.value ?? ''), t = even(w.text); return v === t || (v.endsWith('…') && t.startsWith(v.slice(0, -1))); });
      if (ok) return; if (Date.now() > end) throw new Unsure('Not finished: the field shows something else than I wrote.');
    }
  }
  private async form(r: Reach, parts: Part[]): Promise<string> {
    const missing: string[] = [], done: { ref: string; text: string }[] = [], titles: string[] = [];
    for (const p of parts) {
      let hit: { c: Control; l: Look }; try { hit = await this.find(r, p.into, 'form', done.length ? 250 : WAIT); /* the form is there already, so its other fields are too */ } catch (e) { if (e instanceof Many || !(e instanceof Unsure)) throw e; missing.push(p.into.name!); continue; }
      const { c, l } = hit; this.asked = { l, at: Date.now() }; if (done.some((d) => d.ref === c.ref)) { missing.push(p.into.name!); continue; } done.push({ ref: c.ref, text: isMail(c, l) ? mailText(p.text) : p.text }); titles.push(l.title);
    }
    // All fields were found in one look, so they are written in one go. What is left over (a question, a page that changed) goes one by one.
    this.asked = undefined; if (done.length) { const n = done.length > 1 ? await r.all?.(done) ?? 0 : 0; for (const [i, d] of done.entries()) if (i >= n) await r.write(d.ref, d.text, titles[i]!); }
    if (!done.length) throw new Unsure('I do not see such a form on this page.'); await this.holds(r, done); const no = missing.length ? ` I found no field for ${missing.join(' and ')}.` : ''; return `The form is filled in${missing.length ? ' as far as I could' : ''}.${no} I have not sent it.`;
  }
  /** Entries that can be chosen and are on show now. */
  private options(l: Look, s: Spot): Control[] {
    const all = page(l).all.filter((c) => /^(item|menuitem|radio|treeitem|option)$/.test(roleOf(c)) && c.name.trim() && c.box![2]! > 1); if (s.nth !== undefined) { const c = reading(all).at(s.nth > 0 ? s.nth - 1 : s.nth); return c ? [c] : []; }
    const m = pick(s.name ?? '', all.map((c) => ({ names: [c.name], c }))); if (m.kind === 'one') return [m.item.c]; if (m.kind === 'many') return m.items.map((x) => x.c); const w = (s.name ?? '').toLowerCase().split(' '), part = all.filter((c) => { const x = c.name.toLowerCase().split(/[^\p{L}\p{N}]+/u); return w.every((y) => x.includes(y)); }); return part.length ? part : [];
  }
  private async fromList(r: Reach, c: Control, s: Spot): Promise<boolean> {
    this.last = { ref: c.ref, name: c.name }; if (!/\bopen\b/.test(stateOf(c))) await r.step({ do: 'press', at: { ref: c.ref } });
    for (const end = Date.now() + 1000; ; await sleep(60, r.signal)) { const l = await r.look(), o = this.options(l, s); if (o.length) { r.mark(l); if (o.length > 1) { const near = o.map((x) => x.name.trim()); if (new Set(near).size > 1) throw new Many(said(s), near.map((n) => n)); } await r.step({ do: 'press', at: { ref: o[0]!.ref } }); return true; } if (Date.now() > end) { await r.step({ do: 'keys', chord: 'esc' }); return false; } }
  }
}
const isMail = (c: Control, l: Look): boolean => /e-?mail/i.test(`${c.name} ${c.automationId ?? ''} ${labelOf(c, l.controls)}`);
const CAN = new Set<PageAct['act']>(['click', 'fill', 'form', 'tick', 'choose', 'save', 'find']);
const SEARCH: Spot = { name: 'search', kind: 'field' };
/** The drop-down lists that are meant: the named one, or all. */
function combos(l: Look, s?: Spot): Control[] {
  const all = reading(page(l).all.filter((c) => roleOf(c) === 'combo')); if (!s || (s.kind === 'combo' && !s.name && s.nth === undefined && !s.side && !s.by)) return all; const f = resolve({ ...l, controls: l.controls.filter((c) => !/^(edit|spinner)/.test(c.role)) }, { ...s, kind: undefined }, 'fill'); if ('hit' in f) return [f.hit]; if ('many' in f) return f.many.map((m) => m.c); return all.length === 1 && s.name === 'sort' ? all : [];
}
const heard = (a: PageAct): PageAct => (a.act === 'fill' ? { ...a, text: spoken(a.text, a.into.name ?? '') } : a.act === 'form' ? { ...a, parts: a.parts.map((p) => ({ ...p, text: spoken(p.text, p.into.name ?? '') })) } : a);
const WORD = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
/** How it was asked for, said back. Only the owner's own words. */
export function said(s: Spot): string { const kind = { field: 'field', button: 'button', link: 'link', tick: 'tick box', combo: 'list', slider: 'slider', tab: 'tab', option: 'entry', picture: 'picture' }[s.kind ?? 'button'], n = s.nth === -1 ? 'last ' : s.nth ? `${WORD[s.nth] ?? `number ${s.nth}`} ` : '', what = s.name ? `"${s.name}"` : s.kind ? kind : 'one'; return s.it ? 'that' : `${s.name && !n && !s.side ? '' : 'the '}${n}${s.side ? `${s.side} ` : ''}${what}${s.by ? ` next to "${s.by}"` : ''}`; }
export class Many extends Unsure { constructor(what: string, near: string[]) { const l = [...new Set(near.filter(Boolean))]; super(`I see ${near.length} of them: ${what}. Which one do you mean${l.length > 1 && l.length < 6 ? `: ${l.join(', ')}` : ', the first or the last'}?`); } }
