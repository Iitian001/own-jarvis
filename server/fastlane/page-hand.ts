/**
 * Does on the page in front what the owner said about it (page-words.ts): press the second one, fill the form, tick, choose from a list.
 * It only finds and orders the steps. Every step goes through the gate like every other one, so what is not shown to be safe still asks. It remembers the last thing ("it") and an open question ("which one?") and no words of a page.
 */
import type { Control, Look } from '../../shared/index.ts';
import { BROWSERS, sleep, type Step } from '../screen/types.ts';
import { cutForm, dayOf, slot as fieldOf, type Item } from './form-words.ts';
import { answerWords, formRest, mailText, pageWords, type PageAct, type Part, type Spot } from './page-words.ts';
import { labelOf, pictures, reading, resolve, rollTo, roleOf, stateOf, type Found, type Want } from './page-spots.ts';
import { pick } from './text.ts';
import { barOf } from './any-player.ts';
import { LongPage } from './long-page.ts';
import { calendar, clipMark, copy, dayText, drag, popup, readTable, same, seek, table, turn, wordsOf, type Held } from './page-more.ts';
import { looksSecret } from '../tools/web.ts';
import { page, Unsure } from './web.ts';

/** What a job lends for this: its look, its steps and its labels. */
export type Reach = { look(): Promise<Look>; step(s: Step, /** what comes right after it, so that one question can cover all of it */ next?: Step[]): Promise<unknown>; write(ref: string, text: string, title: string): Promise<void>; /** several fields in one go; how many of them are done */ all?(s: { ref: string; text: string }[]): Promise<number>; /** one picture of the page as a file; the words that say how it went */ save?(p: { page: string; picture: string; nth: number; name?: string; /** the page that was in front when the owner said it */ was?: string }): Promise<string>; mark(l: Look): void; signal: AbortSignal; /** words of another page, into this field or to the cursor. They are not the owner's own words, and the gate is told where they come from */ paste?(h: Held, ref: string | undefined, title: string): Promise<void> };
type Open = { act: PageAct; slot: string; conversation: string; until: number };
const WAIT = 1500, even = (s: string): string => s.replace(/\s+/g, ' ').trim(), NEEDS: Partial<Record<PageAct['act'], string>> = { click: 'what', fill: 'into', tick: 'what', choose: 'option', save: 'what', slide: 'what', play: 'what', drag: 'what', copy: 'what', paste: 'into' };
/** The names nearly every form uses. Such a field may still be on its way when the page was just opened. */
const USUAL = /^(?:your |full |first |last )?(?:name|e-?mail|message|subject|phone|surname|comment)s?$/;
/** Words from the ear have no capitals of their own: a name gets them, a message begins with one. Typed words stay as they are. */
const spoken = (text: string, name: string): string => (/\b(?:sur|first |last |full |your )?name\b/i.test(name) && !/[@\d]/.test(text) ? text.replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase()) : /message|comment|note|feedback/i.test(name) ? text.replace(/^\p{Ll}/u, (x) => x.toUpperCase()) : text);

export class PageHand {
  private last?: { ref: string; name: string }; private open?: Open; private asked?: { l: Look; at: number }; private stood?: string; private ear = false; /** the page in front, when it goes on below the window */ private far?: LongPage; /** what was copied from a page, until something else is copied */ private held?: Held; private mark: () => Promise<string>;
  constructor(mark: () => Promise<string> = clipMark) { this.mark = mark; }
  /** The owner copied something with the keys: that is what "paste" means from now on. */
  drop(): void { this.held = undefined; }
  async holding(): Promise<Held | undefined> { return this.held && (await same(this.held, this.mark)) ? this.held : (this.held = undefined); }
  /** Is this sentence about the page in front? Only when the page has what it names, or when the words can mean nothing else. */
  async wish(o: { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal }, look: () => Promise<Look | undefined>, other: boolean): Promise<PageAct | undefined> {
    const q = this.open?.conversation === o.conversationId && this.open.until > Date.now() ? this.open : undefined; this.open = undefined;
    const more = q && !other ? answerWords(o.text) : undefined; this.stood = undefined; this.ear = o.source === 'voice'; let a = more ? ({ ...q!.act, [q!.slot]: { ...(q!.act as never as Record<string, Spot>)[q!.slot], ...more } } as PageAct) : pageWords(o.text); if (a?.act === 'form') a = { ...a, rest: formRest(o.text) };
    if (!a || !CAN.has(a.act) || (other && !a.sure)) return undefined; if (o.source === 'voice') a = heard(a);
    if (a.act === 'seek' && a.text) return a; // the browser looks for it, so the page need not be read first
    const slot = NEEDS[a.act], s = slot ? (a as never as Record<string, Spot>)[slot]! : undefined, usual = a.act === 'form' || (a.act === 'fill' && USUAL.test(s!.name ?? ''));
    for (const end = Date.now() + (usual ? 900 : 0); ; ) {
      const now = await look(); if (!now?.url || !BROWSERS.test(now.app)) return undefined; this.asked = { l: now, at: Date.now() }; if (this.far?.url !== now.url) this.far = undefined; else this.far!.see(now); const l = this.far?.whole() ?? now; this.stood ??= l.url;
      const f = a.act === 'form' && !(a.rest && cutForm(a.rest, l).items.length) ? a.parts.map((p) => resolve(l, p.into, 'form')).find((x) => !('none' in x)) ?? { none: true } : a.act === 'fix' ? (a.pairs.some((p) => fieldOf(p.name, p.text, l)) || (a.ticks ?? []).some((t) => 'hit' in resolve(l, { name: t.name }, 'tick')) ? { hit: true } : { none: true }) : a.act === 'choose' ? (this.options(l, a.option).length || combos(l, a.from).length ? { hit: true } : { none: true }) : a.act === 'copy' ? (wordsOf(now, s!) ? { hit: true } : { none: true }) : a.act === 'month' || a.act === 'day' ? (calendar(now) ? { hit: true } : { none: true }) : a.act === 'read' ? (table(now) ? { hit: true } : { none: true }) : a.act === 'paste' ? ((await this.holding()) && (!s || 'hit' in resolve(l, s, 'paste', this.last)) ? { hit: true } : { none: true }) : s ? resolve(l, s, a.act, this.last) : { hit: true };
      if (!('none' in f) || (a.act === 'play' && s && below(s) && !pictures(page(l).all).length)) return a; if (Date.now() >= end) return a.sure || more ? a : undefined; await sleep(80, o.signal);
    }
  }
  /** Waits for it as a person does: a page that is still loading gets a moment. */
  private async find(r: Reach, s: Spot, want: Want, wait = WAIT): Promise<{ c: Control; l: Look }> {
    let l = this.asked && Date.now() - this.asked.at < 250 ? this.asked.l : await r.look(), f: Found; this.asked = undefined;
    for (const end = Date.now() + wait; ; ) { f = resolve(l, s, want, this.last); if (!('none' in f) || Date.now() > end) break; await sleep(60, r.signal); l = await r.look(); }
    r.mark(l); if ('hit' in f) return { c: f.hit, l };
    if ('none' in f && FURTHER.test(want) && (s.name || s.nth)) { const x = await this.further(r, l, (w) => { const g = resolve(w, s, want, this.last); return 'hit' in g ? g.hit : undefined; }); if (x) return x; }
    if ('many' in f) throw new Many(said(s), f.many.map((m) => m.near)); throw new Unsure(`I do not see ${said(s)} on this page.`);
  }
  /** Not on the screen: it can stand further down or up on the same page. Looked for there, and brought into view. */
  private async further(r: Reach, l: Look, which: (whole: Look) => Control | undefined): Promise<{ c: Control; l: Look } | undefined> {
    const far = (this.far = this.far?.url === l.url ? this.far! : new LongPage(l)); far.see(l); const has = (): boolean => !!which(far.whole()); if (!has()) await far.read(r, has); if (!has()) await far.rise(r, has); const c = which(far.whole()); return c && far.bring(r, c.ref);
  }
  /** "Play the first video" on a page that shows none yet: they begin further down, so it is scrolled until the first ones come, and counted from there. */
  private async lower(r: Reach, s: Spot): Promise<{ c: Control; l: Look }> {
    for (let n = 0; n < 5; n++) {
      const was = await r.look(), { all, at } = page(was); if (!at || pictures(all).length) break; r.mark(was); await r.step({ do: 'scroll', dy: Math.round(at[3]! * 0.6) });
      for (const end = Date.now() + 900; Date.now() < end; await sleep(60, r.signal)) { const l = await r.look(); if (pictures(page(l).all).length) return this.find(r, s, 'click'); }
    } throw new Unsure(`I do not see ${said(s)} on this page.`);
  }
  /** The thing to press, with its middle on the page. After a scroll it is looked for again by the same words, so nothing old is pressed. */
  private async near(r: Reach, s: Spot, want: Want = 'click'): Promise<{ c: Control; l: Look }> {
    let f = await this.find(r, s, want, WAIT / 2).catch((e: unknown) => { if (!(e instanceof Unsure) || e instanceof Many || !below(s)) throw e; return this.lower(r, s); }); for (let n = 0; n < 3; n++) { const by = rollTo(f.c, f.l), y = f.c.box?.[1]; if (!by) return f; await r.step({ do: 'scroll', dy: by }); for (let was = y, end = Date.now() + 1200, idle = Date.now() + 400; ; await sleep(40, r.signal)) { f = await this.find(r, s, want); const now = f.c.box?.[1]; if (Date.now() > end || (now === was && (now !== y || Date.now() > idle))) break; was = now; } } // browsers glide: only a place that is the same twice is the place
    if (rollTo(f.c, f.l)) throw new Unsure(`I see ${said(s)} only at the edge of the page and cannot scroll to it.`); return f;
  }
  async run(a: PageAct, r: Reach, conversation: string): Promise<string | undefined> {
    try { return await this.go(a, r); } catch (e) { const slot = NEEDS[a.act]; if (e instanceof Many && slot) this.open = { act: a, slot, conversation, until: Date.now() + 90_000 }; throw e; }
  }
  private async go(a: PageAct, r: Reach): Promise<string | undefined> {
    switch (a.act) {
      case 'click': { const { c } = await this.near(r, a.what); this.last = { ref: c.ref, name: c.name }; await r.step({ do: 'press', at: { ref: c.ref }, ...(a.how === 'double' ? { count: 2 } : a.how === 'right' ? { button: 'right' } : {}) }); return undefined; }
      case 'play': { // the page may play by itself; if it only shows its Play button, that one is pressed, once
        const { c, l: was } = await this.near(r, a.what), title = even(c.name).replace(/^watch (?:the )?video:? /i, '').slice(0, 90); await r.step({ do: 'press', at: { ref: c.ref } }); let since = 0, pressed = false;
        for (const end = Date.now() + 9000; Date.now() < end; await sleep(120, r.signal)) { const l = await r.look(), b = l.url !== was.url || l.title !== was.title ? barOf(l) : undefined; if (b?.pause) return `Playing "${title}".`; if (!b?.play) since = 0; else if (Date.now() - (since ||= Date.now()) > 1200 && !pressed) { pressed = true; r.mark(l); await r.step({ do: 'press', at: { ref: b.play.ref }, is: { name: b.play.name } }); } }
        return `I opened "${title}", but I cannot see that it plays.`; }
      case 'fill': { const { c, l } = await this.find(r, a.into, 'fill'); if (/^combo/.test(c.role) && !/edit/.test(c.role) && a.text && await this.fromList(r, c, { name: a.text })) return undefined; await this.put(r, c, l, a.text); return undefined; }
      case 'form': return (a.rest && await this.whole(r, a.rest, a.parts)) || this.form(r, a.parts);
      case 'fix': {
        let l = await r.look(); r.mark(l); const all = (w: Look): boolean => a.pairs.every((p) => fieldOf(p.name, p.text, w)) && (a.ticks ?? []).every((t) => 'hit' in resolve(w, { name: t.name }, 'tick'));
        const far = !all(l) ? (this.far = this.far?.url === l.url ? this.far! : new LongPage(l)) : undefined; if (far) { far.see(l); const ok = (): boolean => all(far.whole()); if (!ok()) await far.read(r, ok); if (!ok()) await far.rise(r, ok); l = far.whole(); }
        const items: Item[] = [], no: string[] = [], add = (name: string, i: Item | undefined): void => { if (i) items.push(i); else no.push(name); };
        for (const p of a.pairs) add(p.name, fieldOf(p.name, p.text, l)); for (const t of a.ticks ?? []) { const f = resolve(l, { name: t.name }, 'tick'); add(t.name, 'hit' in f ? { c: f.hit, text: t.name, how: 'tick', on: t.on } : undefined); }
        if (no.length) throw new Unsure(`I do not see ${no.map((n) => `"${n}"`).join(' and ')} on this page, so I changed nothing.`); await (far ? this.along(r, items, far) : this.fillIn(r, items, l)); return undefined;
      }
      case 'slide': { const { c } = await this.find(r, a.what, 'slide'), v = Number(c.value); await this.slide(r, c, a.to !== undefined ? { to: a.to } : a.percent !== undefined ? { percent: a.percent } : { to: v + (a.by ?? 0) }); return undefined; }
      case 'tick': { const { c } = await this.find(r, a.what, 'tick'); if (ticked(c) === a.on) { this.last = { ref: c.ref, name: c.name }; return `It is ${a.on ? 'ticked' : 'not ticked'} already.`; } await this.tick(r, c, a.on); return undefined; }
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
      case 'popup': return popup(r, !!a.cookies);
      case 'copy': { const x = await copy(r, a.what, this.mark, (u) => { try { return looksSecret(new URL(u)); } catch { return true; } }); this.held = x.held; return x.say; }
      case 'paste': {
        const h = await this.holding(); if (!h || !r.paste) throw new Unsure('I have copied nothing yet.'); const into = a.into ? await this.find(r, a.into, 'paste') : undefined; const l = into?.l ?? await r.look(); r.mark(l); if (into) this.last = { ref: into.c.ref, name: into.c.name };
        await r.paste(h, into?.c.ref, l.title); if (into) await this.holds(r, [{ ref: into.c.ref, text: h.text }]); return undefined;
      }
      case 'drag': { const any = (s: Spot): Spot => (s.kind === 'field' ? { ...s, kind: undefined } : s) /* "the red box" is no field here */, { c, l } = await this.near(r, any(a.what), 'drag'), to = a.to && (await this.find(r, any(a.to), 'drag')).c; if (to?.ref === c.ref) throw new Unsure('That is the same thing twice.'); this.last = { ref: c.ref, name: c.name }; return drag(r, { from: c, ...(to ? { to } : {}), ...(a.dir ? { dir: a.dir } : {}), ...(a.far ? { far: a.far } : {}) }, l); }
      case 'month': case 'day': return turn(r, a);
      case 'seek': return seek(r, a);
      case 'read': { const l = await r.look(); r.mark(l); return readTable(l, a); }
      default: throw new Unsure('I cannot do that on a page yet.');
    }
  }
  private async tick(r: Reach, c: Control, on: boolean, next: Step[] = []): Promise<void> {
    this.last = { ref: c.ref, name: c.name }; if (ticked(c) === on) return; await r.step({ do: 'press', at: { ref: c.ref } }, next);
    for (const end = Date.now() + WAIT; ; await sleep(60, r.signal)) { const now = (await r.look()).controls.find((x) => x.ref === c.ref); if (!now || ticked(now) === on) return; if (Date.now() > end) throw new Unsure(`Not finished: I pressed it, but it is still ${on ? 'not ticked' : 'ticked'}.`); }
  }
  /** Where a value stands on a slider only the slider knows: pressed once or twice to learn its scale, the last bit with the arrow keys. */
  private async slide(r: Reach, c: Control, to: { to: number } | { percent: number }): Promise<void> {
    this.last = { ref: c.ref, name: c.name }; const calm = (e: unknown): void => { if ((e as { code?: string }).code !== 'unchanged') throw e; };
    const value = async (): Promise<number> => { const v = Number((await r.look()).controls.find((k) => k.ref === c.ref)?.value); if (!Number.isFinite(v)) throw new Unsure('This slider does not tell its value, so I cannot set it.'); return v; }, key = async (chord: string): Promise<number> => { await r.step({ do: 'keys', chord }).catch(calm); return value(); };
    await r.step({ do: 'press', at: { ref: c.ref } }).catch(calm); let v = await value(); // its middle; from here only keys: a press at a bare point of the page is never known to be safe
    let goal: number; if ('to' in to) goal = to.to; else { if (to.percent === 50) return; if (to.percent <= 0) { await key('home'); return; } const top = await key('end'); if (to.percent >= 100) return; const low = await key('home'); v = low; goal = low + ((top - low) * to.percent) / 100; }
    const near = async (up: string, down: string, most: number): Promise<number> => { // goes there with one pair of keys, as near as its steps allow, and tells how wide such a step is
      let wide = 0; for (let n = 0; n < most && v !== goal; ) {
        const from = v, chord = v < goal ? up : down, many = wide ? Math.min(most - n, Math.max(1, Math.floor(Math.abs(goal - v) / wide))) : 1; for (let k = 1; k < many; k++) await r.step({ do: 'keys', chord }).catch(calm);
        const now = await key(chord); n += many; if (now === from) return wide; wide = Math.abs(now - from) / many; v = now; if (Math.abs(goal - v) < wide || (v - goal) * (from - goal) < 0) return wide;
      } return wide;
    };
    await near('pageup', 'pagedown', 12); const step = await near('right', 'left', 40); if (v !== goal && !('percent' in to && step && Math.abs(v - goal) < step)) throw new Unsure(`Not finished: the slider stands at ${v}.`);
  }
  /** Writes, ticks, chooses and moves one after the other what was found on one look. Texts go first, in one go. */
  private async fillIn(r: Reach, items: Item[], l: Look): Promise<void> {
    const text = items.filter((i) => i.how === 'write').map((i) => ({ ref: i.c.ref, text: isMail(i.c, l) ? mailText(i.text) : NUMBER.test(roleOf(i.c)) ? figure(i.text) : this.ear ? spoken(dayText(i.text, i.c, l), i.c.name) : dayText(i.text, i.c, l) })), n = text.length > 1 ? await r.all?.(text) ?? 0 : 0; for (const t of text.slice(n)) await r.write(t.ref, t.text, l.title); if (text.length) await this.holds(r, text);
    const now = async (c: Control): Promise<Control> => { const x = await r.look(); return x.controls.find((k) => k.ref === c.ref) ?? c; };
    for (const i of items) {
      if (i.how === 'choose') { if (!(await this.fromList(r, await now(i.c), { name: i.text }))) throw new Unsure(`I do not see "${i.text}" in the list ${i.c.name}.`); }
      else if (i.how === 'slide') { const v = Number(figure(i.text).replace(/[^\d.-]/g, '')); if (!/\d/.test(i.text) || !Number.isFinite(v)) throw new Unsure(`I need a number for ${i.c.name}.`); await this.slide(r, await now(i.c), /%|percent/i.test(i.text) ? { percent: v } : { to: v }); }
      else if (i.how === 'date') { const d = dayOf(i.text); if (!d) throw new Unsure(`"${i.text}" is no day I know.`); const want = (['day', 'month', 'year'] as const).flatMap((k) => (i.parts[k] ? [{ ref: i.parts[k].ref, text: String(d[k]) }] : [])); for (const w of want) await r.write(w.ref, w.text, l.title); await this.holds(r, want); }
    }
    // Ticks last and one behind the other: when they need the owner's yes, it is one question that names all of them.
    const ticks = items.flatMap((i) => (i.how === 'tick' ? [i] : [])), k = ticks.length ? (await r.look()).controls : [], left = ticks.flatMap((i) => { const c = k.find((x) => x.ref === i.c.ref) ?? i.c; return ticked(c) === i.on ? [] : [{ c, on: i.on }]; });
    for (const [n, i] of left.entries()) await this.tick(r, await now(i.c), i.on, left.slice(n + 1).map((x) => ({ do: 'press', at: { ref: x.c.ref } })));
  }
  /** The same on a page longer than its window: what is on the screen now, then the next part. Ticks last, those that show together in one question. */
  private async along(r: Reach, items: Item[], far: LongPage): Promise<void> {
    for (let left = [...items]; left.length; ) {
      far.see(await r.look()); const rest = left.filter((i) => i.how !== 'tick'), pool = rest.length ? rest : left, first = [...pool].sort((a, b) => far.off(a.c.ref) - far.off(b.c.ref))[0]!;
      const at = await far.bring(r, first.c.ref); if (!at) throw new Unsure(`Not finished: I cannot scroll to ${first.c.name || 'the next field'}.`); const here = pool.filter((i) => far.shows(i.c.ref, at.l)); await this.fillIn(r, here.map((i) => ({ ...i, c: at.l.controls.find((c) => c.ref === i.c.ref)! })), at.l); left = left.filter((i) => !here.includes(i));
    }
  }
  /** "Fill the form: ..." with everything the page asks for, also lists, ticks, days and sliders. undefined: only plain fields, which form() does and tells better. */
  private async whole(r: Reach, rest: string, parts: Part[]): Promise<string | undefined> {
    let l = this.asked && Date.now() - this.asked.at < 250 ? this.asked.l : await r.look(), cut = cutForm(rest, l); this.asked = undefined; for (const end = Date.now() + WAIT; !cut.items.length && !parts.length && Date.now() < end; ) { await sleep(60, r.signal); l = await r.look(); cut = cutForm(rest, l); }
    r.mark(l); let far: LongPage | undefined; if (cut.items.length && !clean(cut)) { far = this.far = new LongPage(l); await far.read(r, () => clean(cutForm(rest, far!.whole()))); l = far.whole(); cut = cutForm(rest, l); } // the form goes on below the window: its other names say where each answer ends
    if (cut.items.length <= parts.length && cut.items.every((i) => i.how === 'write') && !far) return undefined; const no = [...cut.lost, ...parts.filter((p) => !cut.items.some((i) => { const f = resolve(l, p.into, 'form'); return !('hit' in f) || f.hit.ref === i.c.ref; })).map((p) => p.into.name!)];
    await (far ? this.along(r, cut.items, far) : this.fillIn(r, cut.items, l)); return `The form is filled in${no.length ? ' as far as I could' : ''}.${no.length ? ` I found no place for ${no.join(' and ')}.` : ''} I have not sent it.`;
  }
  private async put(r: Reach, c: Control, l: Look, text: string): Promise<void> {
    this.last = { ref: c.ref, name: c.name }; const mail = isMail(c, l) ? mailText(text) : dayText(text, c, l); await r.write(c.ref, mail, l.title); await this.holds(r, [{ ref: c.ref, text: mail }]);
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
  /** A closed list goes to the entry whose letters are typed. What it shows afterwards decides; if that is another entry, the old one is put back the same way. */
  private async byLetters(r: Reach, c: Control, name: string): Promise<boolean> {
    const now = async (): Promise<string> => even((await r.look()).controls.find((x) => x.ref === c.ref)?.value ?? '').toLowerCase(), want = even(name).toLowerCase(), was = c.value ?? '', fits = (v: string): boolean => v === want || v.startsWith(`${want} `) || choice(v, name);
    await r.step({ do: 'type', text: name }); for (const end = Date.now() + 900; Date.now() < end; await sleep(50, r.signal)) if (fits(await now())) return true;
    // "Price low to high" stands there as "Price (Low - High)": its first word leads near it, and from there it is one entry after the other, until the list ends.
    const word = want.split(' ')[0]!; if (want.includes(' ')) for (let v = await now(), n = 0; n < 12 && (v.startsWith(word) || n === 0); n++) { await r.step({ do: 'keys', chord: 'down' }); let x = await now(); for (const end = Date.now() + 250; x === v && Date.now() < end; await sleep(40, r.signal)) x = await now(); if (fits(x)) return true; if (x === v) break; v = x; }
    if (!was && (await now())) await r.step({ do: 'keys', chord: 'home' }).catch(() => {}); if ((await now()) !== even(was).toLowerCase() && was) await r.step({ do: 'type', text: was }).catch(() => {}); return false;
  }
  /** Entries that can be chosen and are on show now. */
  private options(l: Look, s: Spot): Control[] {
    const all = page(l).all.filter((c) => /^(item|menuitem|radio|treeitem|option)$/.test(roleOf(c)) && c.name.trim() && c.box![2]! > 1); if (s.nth !== undefined) { const c = reading(all).at(s.nth > 0 ? s.nth - 1 : s.nth); return c ? [c] : []; }
    const same = all.filter((c) => choice(c.name, s.name ?? '')); if (same.length === 1) return same;
    const m = pick(s.name ?? '', all.map((c) => ({ names: [c.name], c }))); if (m.kind === 'one') return [m.item.c]; if (m.kind === 'many') return m.items.map((x) => x.c); const w = (s.name ?? '').toLowerCase().split(' '), part = all.filter((c) => { const x = c.name.toLowerCase().split(/[^\p{L}\p{N}]+/u); return w.every((y) => x.includes(y)); }); return part.length ? part : [];
  }
  private async fromList(r: Reach, c: Control, s: Spot): Promise<boolean> {
    this.last = { ref: c.ref, name: c.name }; if (!/\bopen\b/.test(stateOf(c))) await r.step({ do: 'press', at: { ref: c.ref } });
    const plain = s.name && s.nth === undefined && !/edit/.test(c.role); // a list of the system, which many browsers draw outside of the page
    for (const end = Date.now() + (plain ? 450 : 1000); ; await sleep(60, r.signal)) { const l = await r.look(), o = this.options(l, s); if (o.length) { r.mark(l); if (o.length > 1) { const near = o.map((x) => x.name.trim()); if (new Set(near).size > 1) throw new Many(said(s), near.map((n) => n)); } await r.step({ do: 'press', at: { ref: o[0]!.ref } }); return true; } if (Date.now() > end) { await r.step({ do: 'keys', chord: 'esc' }); return plain ? this.byLetters(r, c, s.name!) : false; } }
  }
}
const isMail = (c: Control, l: Look): boolean => /e-?mail/i.test(`${c.name} ${c.automationId ?? ''} ${labelOf(c, l.controls)}`);
/** What is asked for in a form, and may be scrolled away. A button that is not in view is told, not looked for. */
const FURTHER = /^(fill|tick|slide)$/;
/** Did every answer end where the next name began? A comma or "and" inside a short answer means that a name was not on the screen. */
const clean = (cut: ReturnType<typeof cutForm>): boolean => !cut.lost.length && cut.items.every((i) => i.how === 'tick' || /message|comment|note|feedback|request|description|remark|address/i.test(i.c.name) || (!/[,;]|\b(?:and|aur|tick)\b/i.test(i.text) && i.text.split(' ').length < 7));
/** Does this entry mean what was said? The same words in the same order, without those that only join: "Price (Low - High)" is "price low to high", and "cheapest first" too. */
const choice = (entry: string, said: string): boolean => {
  const w = (s: string): string => s.toLowerCase().replace(/\b(?:the )?(?:cheapest|lowest(?: price)?|sasta)(?: first| pehle)?\b/g, 'price low high').replace(/\b(?:the )?(?:most expensive|highest(?: price)?|mehnga)(?: first| pehle)?\b/g, 'price high low').split(/[^\p{L}\p{N}]+/u).filter((x) => x && !/^(?:to|by|the|first|from|of|and|in|order|se|tak|sort)$/.test(x)).join(' '), a = w(said);
  return !!a && w(entry) === a;
};
const NUMBER = /^spinner$/, ticked = (c: Control): boolean => /\b(on|selected)\b/.test(stateOf(c));
/** What the ear writes for a number that stands alone. */
const SOUNDS: Record<string, string> = { for: 'four', fore: 'four', to: 'two', too: 'two', won: 'one', ate: 'eight', tree: 'three', ek: 'one', do: 'two', teen: 'three', char: 'four', chaar: 'four', paanch: 'five' };
const NUMERAL = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
/** "two guests" for a field that takes a number. */
const figure = (s: string): string => { const w = s.trim().toLowerCase().split(/[^a-z]/)[0]!, n = NUMERAL.indexOf(SOUNDS[w] ?? w); return n >= 0 ? String(n) : /-?\d+(?:[.,]\d+)?/.exec(s)?.[0] ?? s; };
/** A picture by its number: where it stands is not known, only that it comes in a list. */
const below = (s: Spot): boolean => s.kind === 'picture' && s.nth !== undefined && s.nth > 0;
const CAN = new Set<PageAct['act']>(['click', 'play', 'fill', 'form', 'fix', 'slide', 'tick', 'choose', 'save', 'find', 'popup', 'copy', 'paste', 'drag', 'seek', 'read', 'month', 'day']);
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
