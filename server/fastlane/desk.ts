/**
 * Write to a chat in WhatsApp Desktop, Telegram Desktop or Teams, using the control maps.
 * The web fast lane stays in web.ts. This file runs only when the desktop app is the one to use, or for Teams.
 * Sending still asks. Chat history is never read into the model.
 */
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { windowNames } from './grammar.ts';
import { chatApp, chatRows, composer, mapOf, openChat, plain, searchBox, sendButton, signedOutApp, stranger, type ChatApp } from './maps.ts';
import { choose, isApp, siteById } from './sites.ts';
import { sim } from './text.ts';
import { Unsure } from './web.ts';
import { norm, one } from '../screen/review.ts';
import { Pressed, Refused, Replan, sleep, Stopped, type By, type Step, type Who } from '../screen/types.ts';

type Deps = { control: ScreenControl; who(by: By): Who; prefer?(id: string): 'app' | 'web' | undefined };
const inBox = (c: Control): string => { const v = norm(c.value ?? ''); return v === norm(c.name) || /^(type a message|message|write a message|broadcast)$/i.test(v) ? '' : v; };
const holds = (v: string, text: string): boolean => { if (v === text) return true; const cut = v.replace(/(…|\.\.\.)$/, ''); return cut !== v && cut.length > 180 && text.length > cut.length && text.startsWith(cut.trimEnd()); };

/** The program is in front, but it tells Windows nothing about its fields and chats: it paints everything itself, as Telegram Desktop did on the laptop (26 Dec 2026). Nothing is pressed or typed in a window like that. */
export class Unreadable extends Refused { constructor(readonly program: string) { super('now', `I cannot read the ${program} program: it shows me no text field and no chats, so I typed nothing there. Say "always use the web version of ${program}" and I write in your browser instead.`); this.name = 'Unreadable'; } }
/** True when this chat should go through the desktop map, not the web fast lane. Teams has no web chat lane, so Teams always uses the map. */
export async function useDesktopChat(c: ScreenControl, id: ChatApp, prefer?: (id: string) => 'app' | 'web' | undefined): Promise<boolean> {
  if (id === 'teams') return true;
  const x = siteById(id); if (!x) return false; if (prefer?.(id) === 'web') return false;
  const apps = (await c.desktop.apps()).map((a) => a.name), w = await c.desktop.windows();
  const open = w.windows.filter((o) => !o.admin).map((o) => ({ app: o.app, names: windowNames(o.app, o.title) }));
  const go = choose(x, { apps, open, prefer }).act; return go.do === 'app' || go.do === 'front';
}

export class DeskChat {
  private d: Deps; private c: ScreenControl; constructor(d: Deps) { this.d = d; this.c = d.control; }
  private act(s: Step, by: By) { return this.c.act(s, 'desktop', this.d.who(by)); }
  private look(by: By): Promise<Look> { const w = this.d.who(by); return this.c.look('desktop', { signal: w.signal, run: w.run, bare: true }); }
  private async until<T extends object>(by: By, f: (l: Look) => T | string, ms = this.c.pageWaitMs): Promise<T> {
    const { signal } = this.d.who(by); for (const end = Date.now() + ms; ; ) {
      let why: string; try { const r = f(await this.look(by)); if (typeof r !== 'string') return r; why = r; } catch (e) { if (!(e instanceof Replan)) throw e; why = e.message; }
      if (Date.now() > end) throw new Refused('now', why); await sleep(90, signal); await this.c.clear(signal);
    }
  }
  private async tries<T>(by: By, f: () => Promise<T>): Promise<T> { for (let n = 0; ; n++) try { return await f(); } catch (e) { if (!(e instanceof Replan) || n >= 4) throw e; await sleep(80, this.d.who(by).signal); } }
  private async on<T extends object>(by: By, f: (l: Look) => T | string, step: (x: T) => Step): Promise<T> {
    return this.tries(by, async () => { const x = await this.until(by, f); await this.act(step(x), by); return x; });
  }

  /** The first wait for the program's chats. A window that stays without any text field is not waited for to the end and never guessed in: see Unreadable. A program that was only just started gets more time before that is said. */
  private async first(s: ChatApp, by: By, ready: (l: Look) => Control | string, fresh: boolean): Promise<Control> {
    const { signal } = this.d.who(by), patience = Math.min(fresh ? 8000 : 2500, this.c.pageWaitMs / 2); let blind = 0;
    for (const end = Date.now() + this.c.pageWaitMs; ; ) {
      let why: string; try { const l = await this.look(by), r = ready(l); if (typeof r !== 'string') return r; why = r; blind = s !== 'teams' && chatApp(l) === s && !l.controls.some((c) => /^(edit|document)\b/.test(c.role)) ? blind || Date.now() : 0; }
      catch (e) { if (!(e instanceof Replan)) throw e; why = e.message; const w = await this.c.desktop.windows(), f = w.windows.find((x) => x.hwnd === w.front); blind = s !== 'teams' && f && chatApp({ app: f.app, title: f.title }) === s ? blind || Date.now() : 0; } // its window cannot be read at all
      if (blind && Date.now() - blind > patience) throw new Unreadable(mapOf(s).name);
      if (Date.now() > end) throw new Refused('now', why); await sleep(90, signal); await this.c.clear(signal);
    }
  }

  /** Bring the desktop app (or Teams on the web, when that is what is open) to the front. True: it was started just now. */
  async open(id: ChatApp, by: By): Promise<boolean> {
    const x = siteById(id)!, apps = await this.c.desktop.apps(), w = await this.c.desktop.windows();
    const open = w.windows.filter((o) => !o.admin).map((o) => ({ app: o.app, names: windowNames(o.app, o.title), hwnd: o.hwnd }));
    const hit = open.find((o) => chatApp({ app: o.app, title: o.names[0] ?? '' }) === id || x.names.some((n) => o.names.some((m) => m.toLowerCase() === n)));
    if (hit) { await this.act({ do: 'focus', windowId: String(hit.hwnd) }, by); return false; }
    const app = apps.find((a) => isApp(x, a.name)); if (app) { await this.act({ do: 'app', name: app.name }, by); return true; }
    if (id === 'teams') { await this.act({ do: 'open', url: x.url, built: true }, by); return true; }
    throw new Refused('now', `${mapOf(id).name} is not installed as a program here.`);
  }

  async chat(a: { service: ChatApp; name: string; text: string }, by: By): Promise<string> {
    const s = a.service, m = mapOf(s), who = this.d.who(by), { signal } = who, said = plain(a.name), text = norm(a.text);
    if (!said) throw new Unsure('Who should I write to?'); if (!text) throw new Unsure('What should I write?');
    const fresh = await this.open(s, by);
    const here = (l: Look): string | undefined => { if (chatApp(l) !== s) return `${m.name} did not come to the front.`; const out = signedOutApp(s, l); if (out) throw new Refused('now', out); return undefined; };
    const ready = (l: Look): Control | string => { const no = here(l); if (no) return no; const f = searchBox(s, l); return f && (chatRows(s, l).length || composer(s, l)) ? f : `I cannot see your chats in ${m.name}. It may still be loading, or it wants you to sign in.`; };
    const its = (c: { name: string; line: string }): boolean => plain(c.name) === said && !stranger(c.line); // "~Rahul" only calls himself Rahul
    let f = await this.first(s, by, ready, fresh);
    if (inBox(f) && plain(f.value ?? '') !== said) await this.on(by, ready, (c) => ({ do: 'type', into: { ref: c.ref }, text: '' }));
    if (plain((await this.until(by, ready)).value ?? '') !== said) await this.on(by, ready, (c) => ({ do: 'type', into: { ref: c.ref }, text: a.name, replace: false }));
    let seen = '', since = Date.now(); const t0 = Date.now();
    const done = (l: Look): ReturnType<typeof chatRows> | string => {
      const no = here(l); if (no) return no; const typed = searchBox(s, l), r = chatRows(s, l), k = JSON.stringify(r.map((c) => c.name));
      if (k !== seen) { seen = k; since = Date.now(); }
      if (!typed || (inBox(typed) && plain(typed.value ?? '') !== said)) return `The search box in ${m.name} shows something else than I typed.`;
      return Date.now() - since > 350 && Date.now() - t0 > 400 ? r : `${m.name} did not finish searching.`;
    };
    const all = await this.until(by, done), hits = all.filter((c) => its(c)), like = [...new Set(all.filter((c) => !hits.includes(c) && (` ${plain(c.name)} `.includes(` ${said} `) || sim(c.name, a.name) >= 0.8)).map((c) => one(c.name, 50)))];
    const twins = (n: number): Unsure => new Unsure(`There are ${n} chats called "${a.name}" in ${m.name}, and I cannot tell them apart. Open the right one yourself. I sent nothing.`);
    if (hits.length > 1) throw twins(hits.length);
    if (!hits.length && all.some((c) => plain(c.name) === said)) throw new Unsure(`Somebody in ${m.name} calls himself "${a.name}", but he is not in your contacts, so it can be anybody. Open that chat yourself if you mean him. I sent nothing.`);
    if (!hits.length) throw new Unsure(like.length > 1 ? `Which one do you mean: ${like.slice(0, 5).join(', ')}? Say the message again with the full name. I sent nothing.` : like.length ? `There is no chat called exactly "${a.name}" in ${m.name}, only ${like[0]}. Say the message again with that name if you mean it. I sent nothing.` : `I see no chat called "${a.name}" in ${m.name}. Say the name exactly as it stands in your chat list. I sent nothing.`);
    const hit = hits[0]!;
    const mine = (l: Look): { box: Control } | string => { const no = here(l); if (no) return no; const box = composer(s, l); if (!box) return `The chat with ${one(hit.name, 60)} did not open.`; if (!openChat(s, l, hit.name) && (plain(l.title) !== said || stranger(l.title))) return `The open chat is not the one with ${one(hit.name, 60)}.`; return { box }; };
    const line = (l: Look): { ref: string; line: string } | string => { const n = chatRows(s, l).filter((c) => its(c)); return n.length === 1 ? n[0]! : `The list in ${m.name} changed while I looked. I sent nothing.`; };
    if (typeof mine(await this.look(by)) === 'string') await this.on(by, line, (c) => ({ do: 'press', at: { ref: c.ref }, shows: true }));
    const chat = await this.until(by, mine); let old = inBox(chat.box);
    if (old && !holds(old, text)) throw new Refused('now', `There is already unfinished text in the message box for ${one(hit.name, 60)}. Send it or clear it, then ask me again.`);
    const name = one(hit.name, 80);
    const check = (l: Look): string | undefined => { const n = chatRows(s, l).filter((c) => its(c)).length; if (n > 1) throw twins(n); const o = mine(l); return typeof o === 'string' ? o : !holds(inBox(o.box), text) ? 'The text in the message box is not the one you said yes to.' : undefined; };
    try {
      await this.tries(by, async () => { const b = (await this.until(by, mine)).box, v = inBox(b); if (holds(v, text)) return; if (v) throw new Refused('now', 'The message box changed while I was writing. I sent nothing.'); await this.act({ do: 'type', into: { ref: b.ref }, text, replace: false }, by); });
      await this.until(by, (l) => check(l) ?? l, Math.min(this.c.pageWaitMs, 4000));
      const send = sendButton(s, await this.look(by), (await this.until(by, mine)).box);
      await this.c.finish({
        title: `Send this ${m.name} message to ${name}?`, preview: `Person: ${name}\nService: ${m.name}\nText: ${text}`, want: [text, hit.name], buttons: m.send, args: { service: s, chat: hit.name, text, app: m.name },
        page: new RegExp(m.name.split(' ').pop()!, 'i'), normal: /^(chats|all|unread|favou?rites|groups|status|channels|communities|activity|calendar|calls)$/i, check, sent: (l) => { const o = mine(l); return typeof o !== 'string' && !inBox(o.box); },
        only: (c, l) => { const o = mine(l), b = sendButton(s, l, typeof o === 'string' ? undefined : o.box); return !!b && b.ref === c.ref; },
      }, 'desktop', who);
    } catch (e) {
      if (signal.aborted) throw new Stopped(`${e instanceof Error && e.message ? e.message : 'Stopped.'} Please look at the message box for ${name}: my text may still stand there.`);
      if (!(e instanceof Pressed)) await this.unwrite(mine, text, by); throw e; // after the press the box is the only witness, so it stays as it is
    }
    const gone = await this.until(by, (l) => { const o = mine(l); return typeof o === 'string' ? l : holds(inBox(o.box), text) ? 'still there' : l; }, 3000).catch(() => null);
    return gone ? `Sent to ${name} on ${m.name}.` : `I pressed Send, but your text is still in the box for ${name}. Please check it.`;
  }

  private async unwrite(mine: (l: Look) => { box: Control } | string, text: string, by: By): Promise<void> {
    try { for (let n = 0; ; n++) try { const l = await this.look(by), o = mine(l); if (typeof o === 'string') return; const v = inBox(o.box); if (!v || !holds(v, text)) return; await this.act({ do: 'type', into: { ref: o.box.ref }, text: '' }, by); } catch (e) { if (!(e instanceof Replan) || n > 5) throw e; } } catch { /* draft stays */ }
  }
}
