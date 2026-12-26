/** Browser lane: Jarvis's own Chrome or Edge window with its own profile, driven over the DevTools protocol. The owner's everyday browser is never attached to. */
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type BrowserContext, type CDPSession, type Page } from 'playwright-core';
import type { Control, Look } from '../../shared/index.ts';
import type { BrowserLane } from './control.ts';
import { pick } from '../fastlane/text.ts';
import { findByAutomationId } from './automation-id.ts';
import { PAGE } from './page.ts';
import { chord, host } from './review.ts';
import { nothing, Refused, Replan, sleep, type At, type Found, type Step } from './types.ts';

type PageFact = Omit<Found, 'lane' | 'app' | 'ticket'> & { none?: boolean; rect: { x: number; y: number; w: number; h: number }; focused: boolean; value?: string };
export type BrowserOptions = { profile: string; channel(): 'auto' | 'chrome' | 'msedge'; /** tests only */ launch?: { executablePath?: string; headless?: boolean; args?: string[] }; onBlocked?(url: string): void };
const VK: Record<string, [string, string, number, string?]> = { enter: ['Enter', 'Enter', 13, '\r'], tab: ['Tab', 'Tab', 9], esc: ['Escape', 'Escape', 27], space: [' ', 'Space', 32, ' '], backspace: ['Backspace', 'Backspace', 8], delete: ['Delete', 'Delete', 46], down: ['ArrowDown', 'ArrowDown', 40], up: ['ArrowUp', 'ArrowUp', 38], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], home: ['Home', 'Home', 36], end: ['End', 'End', 35], pageup: ['PageUp', 'PageUp', 33], pagedown: ['PageDown', 'PageDown', 34], f5: ['F5', 'F5', 116] };

export class Browser implements BrowserLane {
  readonly lane = 'browser' as const; private o: BrowserOptions; private ctx?: BrowserContext; private starting?: Promise<void>; private shut?: NodeJS.Timeout; private page?: Page; private links = new WeakMap<Page, Promise<{ cdp: CDPSession; world?: number }>>(); private epoch = 0; private posts = 0; private app = 'Jarvis browser';
  constructor(o: BrowserOptions) { this.o = o; }
  get open(): boolean { return !!this.ctx; }

  private async start(): Promise<void> {
    if (this.ctx) return; return (this.starting ??= (async () => {
      fs.mkdirSync(this.o.profile, { recursive: true, mode: 0o700 }); const want = this.o.channel(), l = this.o.launch; let last: unknown;
      for (const channel of l?.executablePath ? [undefined] : want === 'auto' ? ['chrome', 'msedge'] : [want]) {
        try { this.ctx = await chromium.launchPersistentContext(path.resolve(this.o.profile), { ...(channel ? { channel } : {}), headless: false, viewport: null, args: ['--no-first-run', '--no-default-browser-check', '--disable-features=PasswordManagerOnboarding', '--disable-save-password-bubble'], ...l }); break; } catch (e) { last = e; }
      }
      if (!this.ctx) throw new Refused('now', /profile|SingletonLock|in use/i.test(String(last)) ? 'My browser window is already open in another copy of Jarvis.' : 'I could not start Chrome or Edge.');
      this.ctx.on('close', () => { this.ctx = undefined; this.page = undefined; });
      this.ctx.on('page', (p) => { this.page = p; void this.link(p); }); for (const p of this.ctx.pages()) { this.page = p; await this.link(p); }
      this.page ??= await this.ctx.newPage();
    })().finally(() => { this.starting = undefined; }));
  }
  /** Second wall: a form POST that changes the page leaves only when the owner just said yes to it. */
  private link(p: Page): Promise<{ cdp: CDPSession; world?: number }> {
    let l = this.links.get(p); if (l) return l;
    l = (async () => {
      const cdp = await this.ctx!.newCDPSession(p), s: { cdp: CDPSession; world?: number } = { cdp };
      cdp.on('Fetch.requestPaused', (e) => { const ok = e.request.method === 'GET' || this.posts > 0; if (e.request.method !== 'GET' && ok) this.posts--; if (!ok) this.o.onBlocked?.(e.request.url); (ok ? cdp.send('Fetch.continueRequest', { requestId: e.requestId }) : cdp.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'BlockedByClient' })).catch(() => {}); });
      cdp.on('Runtime.executionContextsCleared', () => { s.world = undefined; }); cdp.on('Page.frameNavigated', (e) => { if (!e.frame.parentId) s.world = undefined; });
      await cdp.send('Fetch.enable', { patterns: [{ resourceType: 'Document' }] }); await cdp.send('Runtime.enable'); await cdp.send('Page.enable');
      p.on('close', () => { if (this.page === p) this.page = this.ctx?.pages().at(-1); }); return s;
    })(); l.catch(() => this.links.delete(p)); this.links.set(p, l); return l;
  }
  private async current(): Promise<{ page: Page; cdp: CDPSession; world?: number }> { await this.start(); if (!this.page || this.page.isClosed()) this.page = this.ctx!.pages().at(-1) ?? (await this.ctx!.newPage()); const l = await this.link(this.page); return Object.assign(l, { page: this.page }); }
  /** Calls our code in the page's isolated world, building the world again after a navigation. */
  private async run<T>(expr: string, signal?: AbortSignal): Promise<T> {
    for (let n = 0; ; n++) {
      signal?.throwIfAborted(); const c = await this.current();
      try {
        if (c.world === undefined) { const { frameTree } = await c.cdp.send('Page.getFrameTree'); const w = await c.cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'jarvis', grantUniveralAccess: false }); await c.cdp.send('Runtime.evaluate', { expression: PAGE, contextId: w.executionContextId }); c.world = w.executionContextId; (await this.link(c.page)).world = c.world; }
        const r = await c.cdp.send('Runtime.evaluate', { expression: expr, contextId: c.world, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value as T;
      } catch (e) { (await this.link(c.page).catch(() => undefined) ?? c).world = undefined; if (n >= 4) throw new Replan(`The page did not answer (${e instanceof Error ? e.message.slice(0, 80) : 'closed'}).`); await sleep(40, signal); }
    }
  }
  async look(o: { picture?: boolean; signal: AbortSignal }): Promise<Look> {
    const { page, cdp } = await this.current(); await page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});
    const r = await this.run<{ url: string; title: string; controls: (Control & { href?: string })[]; text: string }>('__jarvis.look(300)', o.signal);
    const l: Look = { epoch: ++this.epoch, at: Date.now(), lane: 'browser', app: this.app, title: r.title, url: r.url, controls: r.controls, text: r.text };
    if (o.picture) { const s = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }), m = await cdp.send('Page.getLayoutMetrics'); l.jpeg = { data: s.data, width: Math.round(m.cssVisualViewport.clientWidth), height: Math.round(m.cssVisualViewport.clientHeight) }; }
    return l;
  }
  private async where(a: At, signal: AbortSignal): Promise<{ x: number; y: number; id?: string }> {
    if ('x' in a) return { x: a.x, y: a.y }; let n: number;
    if ('automationId' in a) {
      const l = await this.look({ signal }), { hit, many } = findByAutomationId(l, a.automationId, { role: a.role });
      if (many) throw new Replan(`Several things match "${a.automationId}".`); if (!hit) throw new Replan(`I cannot find "${a.automationId}" on the page.`); n = Number(hit.ref.slice(1));
    } else if ('name' in a) {
      const l = await this.look({ signal }), m = pick(a.name, l.controls.filter((c) => !a.role || c.role === a.role).map((c) => ({ names: [c.name], c })));
      if (m.kind === 'many') throw new Replan(`Several things match "${a.name}".`); if (m.kind === 'none') throw new Replan(`I cannot find "${a.name}" on the page.`); n = Number(m.item.c.ref.slice(1));
    } else n = Number(a.ref.replace(/^b/, ''));
    const p = Number.isInteger(n) ? await this.run<{ x: number; y: number; id: string } | null>(`__jarvis.place(${n})`, signal) : null; if (!p) throw new Replan('That is no longer on the page.'); return p;
  }
  private async read(at: { x: number; y: number } | undefined, signal: AbortSignal): Promise<Found & { value?: string; focused?: boolean }> {
    const v = await this.run<PageFact>(`__jarvis.fact(${JSON.stringify(at ? { x: at.x, y: at.y } : null)})`, signal); if (!v || v.none) return { ...nothing('browser', this.app), ticket: { ...at } };
    const { rect, none: _n, ...f } = v; return { ...f, lane: 'browser', app: this.app, ticket: { ...at, box: [rect.x, rect.y, rect.w, rect.h] } };
  }
  async fact(s: Step, signal: AbortSignal): Promise<Found> {
    if (s.do === 'app' || s.do === 'focus' || s.do === 'path' || s.do === 'window') throw new Refused('now', 'That only works on the desktop.');
    if (s.do === 'open') { await this.start(); return { ...nothing('browser', this.app), opaque: false, id: s.url, url: this.page?.url() }; }
    const target = s.do === 'press' ? s.at : s.do === 'type' ? s.into : undefined; if (!target) return this.read(undefined, signal);
    const p = await this.where(target, signal), f = await this.read(p, signal);
    if (p.id && p.id !== f.id && !f.id.endsWith('<' + p.id) && !p.id.endsWith('<' + f.id)) throw new Replan(`Something covers "${'name' in target ? target.name : 'automationId' in target ? target.automationId : 'it'}".`); return f;
  }
  private async move(x: number, y: number): Promise<void> { await (await this.current()).cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); }
  private async click(x: number, y: number, button: 'left' | 'right' = 'left', clickCount = 1): Promise<void> { const { cdp } = await this.current(), m = { x, y, button, clickCount }; await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...m }); await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...m }); }
  /** Hover first, then read again: pages can swap a button under the pointer. */
  private async hover(f: Found, signal: AbortSignal): Promise<{ x: number; y: number }> {
    const { x, y } = f.ticket as { x: number; y: number }; await this.move(x, y); const g = await this.read({ x, y }, signal);
    if (g.id !== f.id || g.role !== f.role || g.labels.join() !== f.labels.join() || g.href !== f.href) throw new Replan('The target changed under the pointer.'); signal.throwIfAborted(); return { x, y };
  }
  async emit(s: Step, f: Found, o: { approved: boolean; signal: AbortSignal; handed?: () => void }): Promise<void> {
    const { page, cdp } = await this.current(), { signal } = o; signal.throwIfAborted();
    // What an earlier yes allowed ends here. A yes to put the cursor in a field, or a press that did not happen, lets no form out.
    clearTimeout(this.shut); this.posts = 0; const open = (): void => { if (!o.approved) return; this.posts = 1; this.shut = setTimeout(() => { this.posts = 0; }, 3000); this.shut.unref(); };
    if (s.do === 'open') { await this.goto(page, s.url, signal); return; }
    if (s.do === 'press') {
      const button = s.button ?? 'left'; const at = await this.hover(f, signal);
      // A link to another site is opened as an address, which the gate has checked. Its click scripts do not run.
      if (button === 'left' && f.href && /^https?:/.test(f.href) && host(f.href) !== host(f.url)) { await this.goto(page, f.href, signal); return; }
      if (!f.editable) open(); o.handed?.(); await this.click(at.x, at.y, button, s.count ?? 1); return;
    }
    if (s.do === 'scroll') { const m = await cdp.send('Page.getLayoutMetrics'); await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: m.cssVisualViewport.clientWidth / 2, y: m.cssVisualViewport.clientHeight / 2, deltaX: 0, deltaY: s.dy }); return; }
    if (s.do === 'keys') { open(); await this.key(cdp, chord(s.chord)); return; }
    if (s.do === 'type') {
      if (s.into) { const at = await this.hover(f, signal); await this.click(at.x, at.y); for (let n = 0; ; n++) { const g = await this.read(undefined, signal); if (g.id === f.id) break; if (n > 40) throw new Replan('The field did not take the cursor.'); await sleep(8, signal); } }
      const now = await this.read(undefined, signal); if (!now.editable || now.secret) throw new Refused('handoff', 'Only you type passwords and codes.');
      if (s.replace !== false && now.value) await this.run('__jarvis.selectAll()', signal); else if (s.into) await this.key(cdp, 'ctrl+end');
      open(); await cdp.send('Input.insertText', { text: s.text }); // no key events, so a line break is only a line break
      const flat = (x = '') => x.replace(/\s+/g, ' ').trim(); for (let n = 0; ; n++) { const v = (await this.read(undefined, signal)).value; if (v !== undefined && (s.replace !== false ? flat(v) === flat(s.text) : flat(v).includes(flat(s.text)))) return; if (n > 25) throw new Refused('now', 'Not finished: the field shows something else than I typed.'); await sleep(10, signal); }
    }
  }
  private async goto(page: Page, url: string, signal: AbortSignal): Promise<void> {
    await Promise.race([page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch((e: unknown) => { const m = String(e); if (/ERR_ABORTED|interrupted/.test(m)) return; throw new Replan(/ERR_NAME_NOT_RESOLVED/.test(m) ? 'That website does not exist.' : 'The page did not open.'); }), new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true }))]);
  }
  private async key(c: CDPSession, k: string): Promise<void> {
    if (k === 'f5') { await this.page?.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); return; } if (k === 'alt+left') { await this.page?.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {}); return; } if (k === 'alt+right') { await this.page?.goForward({ waitUntil: 'domcontentloaded' }).catch(() => {}); return; }
    if (k === 'ctrl+t') { this.page = await this.ctx!.newPage(); return; }
    const ks = k.split('+'), last = ks.at(-1)!, mod = ks.slice(0, -1).reduce((n, m) => n | ({ alt: 1, ctrl: 2, win: 4, shift: 8 }[m] ?? 0), 0); const [key, code, vk, text] = VK[last] ?? [last, 'Key' + last.toUpperCase(), last.toUpperCase().charCodeAt(0), last];
    const e = { key, code, windowsVirtualKeyCode: vk, modifiers: mod, ...(mod === 2 && last === 'a' ? { commands: ['selectAll'] } : {}) }, t = mod & 7 ? undefined : text;
    await c.send('Input.dispatchKeyEvent', { type: t ? 'keyDown' : 'rawKeyDown', ...e, ...(t ? { text: t } : {}) }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...e });
  }
  async close(): Promise<void> { const c = this.ctx; this.ctx = undefined; await c?.close().catch(() => {}); }
}
