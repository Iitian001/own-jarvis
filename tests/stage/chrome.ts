/**
 * Reads a visible Chromium the way the Windows helper reads the owner's browser: names, roles, addresses and places from the accessibility tree.
 * It comes over DevTools, because UI Automation exists on Windows only. Reading only: nothing here clicks or types. TESTS ONLY.
 */
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { nap, type Screen, type XWin } from './screen.ts';

export const CHROMIUM = process.env.STAGE_CHROMIUM ?? '/opt/pw-browsers/chromium';
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
/** One line to a running browser. */
export class DevTools {
  private ws: WebSocket; private n = 0; private open = new Map<number, (m: Any) => void>(); on: (method: string, params: Any, session?: string) => void = () => {}; gone = false;
  private constructor(ws: WebSocket) {
    this.ws = ws; ws.on('message', (d) => { const m = JSON.parse((d as Buffer).toString()) as Any; if (m.id) { this.open.get(m.id as number)?.(m); this.open.delete(m.id as number); } else this.on(m.method as string, m.params as Any, m.sessionId as string | undefined); });
    ws.on('close', () => { this.gone = true; for (const f of this.open.values()) f({ error: { message: 'closed' } }); this.open.clear(); }); ws.on('error', () => {});
  }
  static async to(profile: string, ms = 20_000): Promise<DevTools> {
    for (const end = Date.now() + ms; ; await nap(60)) { try { const [port, at] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'), ws = new WebSocket(`ws://127.0.0.1:${port}${at}`, { perMessageDeflate: false, maxPayload: 1 << 28 }); await new Promise((ok, no) => { ws.once('open', ok); ws.once('error', no); }); return new DevTools(ws); } catch (e) { if (Date.now() > end) throw new Error(`The browser of the stage did not start: ${String(e)}`); } }
  }
  /** An answer, or undefined when the browser says no or takes too long. A page that is just loading does both. */
  ask(method: string, params: Any = {}, session?: string, ms = 4000): Promise<Any | undefined> {
    if (this.gone) return Promise.resolve(undefined); const id = ++this.n;
    return new Promise((ok) => { const t = setTimeout(() => { this.open.delete(id); ok(undefined); }, ms); this.open.set(id, (m) => { clearTimeout(t); ok(m.error ? undefined : (m.result as Any)); }); this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) })); });
  }
  async value<T>(session: string, expression: string, ms = 2500): Promise<T | undefined> { return (await this.ask('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, session, ms))?.result?.value as T | undefined; }
  close(): void { this.ws.close(); }
}

export type Box = [x: number, y: number, w: number, h: number];
/** One control, with what the helper knows about it. `node`: where it is in the page. */
export type Ctl = { id: number; role: string; name: string; value: string; /** the whole text of a field */ full: string; state: string; aid: string; box: Box; off: boolean; enabled: boolean; focus: boolean; password: boolean; readonly: boolean; hasValue: boolean; press: boolean; expand: boolean; toggle: boolean; select: boolean; native: boolean; node?: { session: string; backend: number }; /** part of the browser itself: what a press does */ ui?: { tab: string } | { keys: string } };
export type Tab = { id: string; no: number; session: string; title: string; url: string; window?: number; opened: number; /** in a private window */ dark?: boolean };
export type Page = { tab: Tab; url: string; title: string; at: Box; ctls: Ctl[]; };

/** Chromium's own names for things, as its Windows version tells them to UI Automation. What is missing here is a plain group. */
const ROLE: Record<string, string> = { link: 'link', button: 'button', popupbutton: 'button', switch: 'button', togglebutton: 'button', StaticText: 'text', heading: 'text', LabelText: 'text', Legend: 'text', textbox: 'edit', searchbox: 'edit', combobox: 'combo', checkbox: 'checkbox', radio: 'radio', tab: 'tab', tablist: 'tabs', menuitem: 'menuitem', menuitemcheckbox: 'menuitem', menuitemradio: 'menuitem', menu: 'menu', menubar: 'menubar', listitem: 'item', option: 'item', MenuListOption: 'item', list: 'list', listbox: 'list', image: 'image', img: 'image', slider: 'slider', spinbutton: 'spinner', table: 'table', grid: 'grid', treegrid: 'grid', row: 'row', cell: 'row', gridcell: 'row', columnheader: 'headeritem', rowheader: 'headeritem', progressbar: 'progress', tree: 'tree', treeitem: 'treeitem', toolbar: 'toolbar', status: 'status', article: 'group', dialog: 'pane', alertdialog: 'pane' };
const FIELD = /^(edit|combo|spinner|slider|document)$/, clip = (s: string, n: number): string => { const x = s.replace(/[\r\n\t]/g, ' '), c = [...x]; return c.length > n ? c.slice(0, n).join('') + '…' : x; };

/** How badly a window of the browser fits a window of the screen: the way between their corners and sizes in pixels, and more when the title is another one. */
export const away = (b: Any | undefined, w: XWin, title: string): number => (b ? Math.abs(b.left - w.rect[0]) + Math.abs(b.top - w.rect[1]) + Math.abs(b.width - w.rect[2]) + Math.abs(b.height - w.rect[3]) : 4000) + (title && w.title.startsWith(title) ? 0 : 60);
export class Chrome {
  readonly screen: Screen; readonly profile: string; /** more words for the command line */ private flags: string[]; private p?: ChildProcess; private dt?: DevTools; tabs: Tab[] = []; private n = 0; private ids = new Map<string, number>(); private static next = 1000; private starting?: Promise<void>;
  constructor(screen: Screen, profile: string, flags: string[] = []) { this.screen = screen; this.profile = profile; this.flags = flags; }
  get pid(): number { return this.p?.pid ?? 0; }
  get alive(): boolean { return !!this.p && this.p.exitCode === null && !this.p.signalCode; }
  get tools(): DevTools | undefined { return this.dt; }

  private args(more: string[]): string[] { return ['--no-first-run', '--no-default-browser-check', '--test-type', '--disable-infobars', '--lang=en-GB', '--accept-lang=en-GB,en', '--password-store=basic', '--disable-features=Translate,MediaRouter', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), `--user-data-dir=${this.profile}`, ...this.flags, ...more]; }
  /** Opens an address like Windows does: in a new tab of the browser that is open, or in a new browser. No address: the browser itself. */
  async open(url?: string, env: NodeJS.ProcessEnv = {}): Promise<void> {
    if (this.starting) await this.starting; if (this.alive) { this.screen.run(CHROMIUM, this.args(url ? [url] : []), env); return; }
    this.dt?.close(); this.tabs = []; this.n = 0; fs.mkdirSync(this.profile, { recursive: true }); fs.rmSync(path.join(this.profile, 'DevToolsActivePort'), { force: true }); this.p = this.screen.run(CHROMIUM, this.args(['--remote-debugging-port=0', ...(url ? [url] : [])]), env);
    await (this.starting = this.join().finally(() => { this.starting = undefined; }));
  }
  private async join(): Promise<void> {
    const d = (this.dt = await DevTools.to(this.profile));
    d.on = (m, x, sess) => {
      if (m === 'Fetch.requestPaused') this.request(d, x, sess); else if (m === 'Target.targetCreated' || m === 'Target.targetInfoChanged') void this.seen(d, x.targetInfo as Any); else if (m === 'Target.targetDestroyed') this.tabs = this.tabs.filter((t) => t.id !== x.targetId);
      else if (m === 'Page.javascriptDialogOpening') this.asking = String(x.message ?? ''); else if (m === 'Page.javascriptDialogClosed') this.asking = undefined;
    };
    await d.ask('Target.setDiscoverTargets', { discover: true });
  }
  /** A question of the page itself ("Leave site?") is open. */ asking?: string;
  /** A lock on this browser, below everything Jarvis does: which requests never leave it, and a practice page that is answered here. `kept`: what was asked for and held back; `posts`: every request that carries something away. */
  private rule?: (r: { url: string; method: string; body?: string }) => 'no' | { html: string } | undefined; readonly kept: string[] = []; readonly posts: string[] = [];
  lock(rule: NonNullable<Chrome['rule']>): void { this.rule = rule; for (const t of this.tabs) void this.locked(t); }
  private async locked(t: Tab): Promise<void> { if (!this.rule || !this.dt) return; await this.dt.ask('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, t.session); const r = this.rule({ url: t.url, method: 'GET' }); if (r && r !== 'no') void this.dt.ask('Page.navigate', { url: t.url }, t.session); /* its first request was faster than the lock */ }
  private request(d: DevTools, x: Any, session?: string): void {
    const q = x.request as Any, r = this.rule?.({ url: q.url as string, method: q.method as string, body: (q.postData as string | undefined) ?? (q.postDataEntries as { bytes?: string }[] | undefined)?.map((e) => Buffer.from(e.bytes ?? '', 'base64').toString('utf8')).join('') }), id = { requestId: x.requestId as string }; if (!/^(GET|HEAD|OPTIONS)$/.test(q.method as string)) this.posts.push(`${q.method as string} ${q.url as string}`);
    if (r === 'no') { this.kept.push(`${q.method as string} ${q.url as string}`); void d.ask('Fetch.failRequest', { ...id, errorReason: 'BlockedByClient' }, session); } else if (r) void d.ask('Fetch.fulfillRequest', { ...id, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/html; charset=utf-8' }], body: Buffer.from(r.html).toString('base64') }, session); else void d.ask('Fetch.continueRequest', id, session);
  }
  /** the ordinary profile: the one of the first tab */ private home?: string; private known = new Set<string>();
  private async seen(d: DevTools, i: Any): Promise<void> {
    if (i.type !== 'page' || /^devtools:/.test(i.url as string)) return; const old = this.tabs.find((t) => t.id === i.targetId); if (old) { old.title = i.title as string; old.url = i.url as string; return; }
    if (this.known.has(i.targetId as string)) return; this.known.add(i.targetId as string); const s = await d.ask('Target.attachToTarget', { targetId: i.targetId, flatten: true }); if (!s) { this.known.delete(i.targetId as string); return; }
    const session = s.sessionId as string, t: Tab = { id: i.targetId as string, no: ++Chrome.next, session, title: i.title as string, url: i.url as string, opened: ++this.n, dark: (this.home ??= String(i.browserContextId ?? '')) !== String(i.browserContextId ?? '') }; this.tabs.push(t); this.tabs.sort((a, b) => a.opened - b.opened);
    void d.ask('Page.enable', {}, session); void d.ask('Accessibility.enable', {}, session); void this.locked(t); t.window = (await d.ask('Browser.getWindowForTarget', { targetId: t.id }))?.windowId as number | undefined;
  }
  /** The number of a control: the same for as long as it lives in its page. */
  no(key: string): number { let n = this.ids.get(key); if (!n) { n = ++Chrome.next; this.ids.set(key, n); if (this.ids.size > 60_000) this.ids.clear(); } return n; }

  /** The tabs of one window in the order they were opened, and the one that is on show. */
  async strip(w: XWin): Promise<{ tabs: Tab[]; on?: Tab }> {
    const d = this.dt; if (!d) return { tabs: [] }; const all = this.tabs, wins = [...new Set(all.map((t) => t.window))];
    // Several windows: the one whose page on show has the name that stands in the title of this window.
    const shown = (await Promise.all(all.map(async (t) => ((await d.value<string>(t.session, 'document.visibilityState', 1200)) === 'visible' ? t : undefined)))).filter((t) => !!t);
    // Two windows can show pages of the same name, so the browser is asked where each of its windows stands.
    const far = wins.length > 1 ? await Promise.all(shown.map(async (t) => away((await d.ask('Browser.getWindowForTarget', { targetId: t.id }, undefined, 1200))?.bounds as Any | undefined, w, t.title))) : [], on = shown.length < 2 ? shown[0] : shown[far.indexOf(Math.min(...far))] ?? shown.at(-1); return { tabs: wins.length > 1 && on ? all.filter((t) => t.window === on.window) : all, ...(on ? { on } : {}) };
  }
  /** Everything the accessibility tree says about the page in this tab, with places on the screen. `off`: it is there, but scrolled away. */
  async read(t: Tab, w: XWin): Promise<Page | undefined> {
    const d = this.dt; if (!d) return undefined; const s = t.session;
    const [size, frame, tree] = await Promise.all([d.value<number[]>(s, '[innerWidth,innerHeight,outerWidth,outerHeight]', 1500), d.ask('Page.getFrameTree', {}, s, 1500), d.ask('Accessibility.getFullAXTree', {}, s, 3000)]); if (!size || !frame || !tree) return undefined;
    const [iw, ih, ow, oh] = size as [number, number, number, number], edge = Math.max(0, Math.round((ow - iw) / 2)), at: Box = [w.rect[0] + edge, w.rect[1] + (oh - ih - edge), iw, ih], f = frame.frameTree.frame as Any, url = `${f.url as string}${(f.urlFragment as string | undefined) ?? ''}`, doc = `${t.id}/${f.loaderId as string}/`;
    // Pages inside the page: those of the same site live in the same session, and Windows lists what is in them like the rest. Where they stand cuts off what is scrolled away in them.
    type Branch = { frame: Any; childFrames?: Branch[] }; const inner = ((frame.frameTree as Branch).childFrames ?? []).slice(0, 6), more = await Promise.all(inner.map(async (b) => { const id = b.frame.id as string, [own, t2] = await Promise.all([d.ask('DOM.getFrameOwner', { frameId: id }, s, 1500), d.ask('Accessibility.getFullAXTree', { frameId: id }, s, 2000)]), q = own?.backendNodeId ? ((await d.ask('DOM.getContentQuads', { backendNodeId: own.backendNodeId }, s, 1500))?.quads as number[][] | undefined)?.[0] : undefined; return q && t2 ? (t2.nodes as Any[]).map((n): Any => ({ ...n, cut: [q[0]!, q[1]!, q[2]! - q[0]!, q[5]! - q[1]!] as Box })) : []; }));
    type Raw = { n: Any; role: string; p: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const want: Raw[] = []; for (const n of [...(tree.nodes as Any[]), ...more.flat()]) { if (n.ignored || !n.backendDOMNodeId) continue; const role = ROLE[n.role?.value as string]; if (!role) continue; want.push({ n, role, p: Object.fromEntries(((n.properties as Any[]) ?? []).map((x) => [x.name, x.value?.value])) }); }
    const quads = await Promise.all(want.map((x) => d.ask('DOM.getContentQuads', { backendNodeId: x.n.backendDOMNodeId }, s, 2500)));
    const boxes = quads.map((q): Box | undefined => { const l = q?.quads as number[][] | undefined; if (!l?.length) return undefined; const xs = l.flatMap((v) => [v[0]!, v[2]!, v[4]!, v[6]!]), ys = l.flatMap((v) => [v[1]!, v[3]!, v[5]!, v[7]!]), x = Math.min(...xs), y = Math.min(...ys); return [Math.round(x), Math.round(y), Math.round(Math.max(...xs) - x), Math.round(Math.max(...ys) - y)]; });
    const keep = want.flatMap((x, i) => { const b = boxes[i]; if (!b || b[2] <= 0 || b[3] <= 0) return FIELD.test(x.role) ? [{ ...x, b: [0, 0, 0, 0] as Box, off: true }] : []; const [l, t2, r2, b2] = x.n.cut ? [Math.max(0, x.n.cut[0]), Math.max(0, x.n.cut[1]), Math.min(iw, x.n.cut[0] + x.n.cut[2]), Math.min(ih, x.n.cut[1] + x.n.cut[3])] : [0, 0, iw, ih], off = b[0] >= r2 || b[1] >= b2 || b[0] + b[2] <= l || b[1] + b[3] <= t2; return off && !FIELD.test(x.role) && x.role !== 'checkbox' && x.role !== 'radio' ? [] : [{ ...x, b, off }]; });
    const attrs = await Promise.all(keep.map((x) => (x.n.role?.value === 'StaticText' ? undefined : d.ask('DOM.describeNode', { backendNodeId: x.n.backendDOMNodeId }, s, 2500))));
    const ctls = keep.map((x, i): Ctl => {
      const a = (attrs[i]?.node?.attributes as string[] | undefined) ?? [], attr = (k: string): string => { for (let j = 0; j < a.length; j += 2) if (a[j] === k) return a[j + 1]!; return ''; }, { p, role } = x, password = role === 'edit' && attr('type').toLowerCase() === 'password';
      const toggle = p.checked !== undefined || p.pressed !== undefined, on = String(p.checked ?? p.pressed ?? ''), expand = p.expanded !== undefined, select = p.selected !== undefined || ['tab', 'radio'].includes(role) || x.n.role?.value === 'option', field = /^(edit|combo|spinner|slider)$/.test(role), raw = field ? String(x.n.value?.value ?? '') : role === 'link' ? String(p.url ?? '') : '';
      return { id: this.no(doc + (x.n.backendDOMNodeId as number)), role, name: clip(String(x.n.name?.value ?? ''), 160), full: password ? '' : raw, value: password ? '(hidden)' : clip(raw, 200), state: toggle ? (on === 'true' ? 'on' : on === 'mixed' ? 'mixed' : 'off') : expand ? (p.expanded ? 'open' : 'closed') : p.selected ? 'selected' : '', aid: clip(attr('id'), 160), box: [x.b[0] + at[0], x.b[1] + at[1], x.b[2], x.b[3]], off: x.off, enabled: !p.disabled, focus: !!p.focused, password, readonly: role === 'link' || !!p.readonly, hasValue: field || role === 'link', press: ['button', 'link', 'menuitem', 'checkbox', 'radio', 'tab', 'treeitem'].includes(role) || toggle, expand, toggle, select, native: false, node: { session: s, backend: x.n.backendDOMNodeId as number } };
    }).filter((c) => !(['group', 'pane'].includes(c.role) && !c.toggle && !c.select) && !(c.role === 'image' && !c.name) && !(c.role === 'text' && !c.name.trim()));
    return { tab: t, url, title: t.title, at, ctls };
  }
  /** The parts of the browser around the page: its tabs, buttons and address. DevTools does not tell their places, so they stand where this browser draws them. */
  frame(w: XWin, s: { tabs: Tab[]; on?: Tab }, page?: Page): Ctl[] {
    const base = { state: '', aid: '', off: false, enabled: true, focus: false, password: false, readonly: false, hasValue: false, press: true, expand: false, toggle: false, select: false, native: false, value: '', full: '' }, [x, y, width] = w.rect, wide = Math.min(232, Math.floor((width - 190) / Math.max(1, s.tabs.length))), out: Ctl[] = [];
    for (const [i, t] of s.tabs.entries()) out.push({ ...base, id: t.no, role: 'tab', name: clip(t.title || 'New Tab', 160), state: t === s.on ? 'selected' : '', select: true, box: [x + 44 + i * wide, y + 6, wide - 2, 32], ui: { tab: t.id } });
    const b = (name: string, at: Box, keys: string): Ctl => ({ ...base, id: this.no(`ui/${w.id}/${name}`), role: 'button', name, box: [x + at[0], y + at[1], at[2], at[3]], ui: { keys } });
    out.push(b('New Tab', [50 + s.tabs.length * wide, 8, 28, 28], 'ctrl+t'), b('Back', [12, 48, 30, 30], 'alt+left'), b('Forward', [48, 48, 30, 30], 'alt+right'), b('Reload', [84, 48, 30, 30], 'f5')); if (s.on?.dark) out.push(b('Incognito', [width - 130, 48, 96, 30], '')); // as Chrome says it
    const url = page && /^https?:/.test(page.url) ? page.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : ''; out.push({ ...base, id: this.no(`ui/${w.id}/address`), role: 'edit', name: 'Address and search bar', value: clip(url, 200), full: url, hasValue: true, press: false, box: [x + 126, y + 47, Math.max(100, width - 370), 32], ui: { keys: 'ctrl+l' } }); return out;
  }
  /** A place inside this control that nothing covers, as [x, y] on the screen. */
  /** The parts of a date field stand inside the field itself: the page only knows that the field was hit. */
  async spot(c: Ctl, at: Box): Promise<[number, number] | undefined> {
    const d = this.dt, n = c.node; if (!d || !n) return [Math.round(c.box[0] + c.box[2] / 2), Math.round(c.box[1] + c.box[3] / 2)]; const me = (await d.ask('DOM.resolveNode', { backendNodeId: n.backend }, n.session))?.object?.objectId as string | undefined; if (!me) return undefined;
    const [l, t, r, b] = [Math.max(c.box[0], at[0]), Math.max(c.box[1], at[1]), Math.min(c.box[0] + c.box[2], at[0] + at[2]), Math.min(c.box[1] + c.box[3], at[1] + at[3])]; if (r - l < 2 || b - t < 2) return undefined;
    for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.75], [0.5, 0.25], [0.2, 0.5], [0.8, 0.5], [0.1, 0.85]] as const) {
      const x = Math.round(l + (r - l) * fx), y = Math.round(t + (b - t) * fy), hit = await d.ask('Runtime.callFunctionOn', { objectId: me, returnByValue: true, arguments: [{ value: x - at[0] }, { value: y - at[1] }], functionDeclaration: 'function(x,y){for(let w=window;w!==w.top;w=w.parent){const f=w.frameElement;if(!f)break;const q=f.getBoundingClientRect();x-=q.left+f.clientLeft;y-=q.top+f.clientTop}let r=document,n=null;for(;;){const e=r.elementFromPoint(x,y);if(!e||e===n)break;n=e;if(!e.shadowRoot)break;r=e.shadowRoot}const me=this.nodeType===3?this.parentElement:this;for(let e=n;e;e=e.parentNode||e.host)if(e===me)return true;return!!n&&me.getRootNode().host===n}' }, n.session);
      if (hit?.result?.value === true) return [x, y];
    } return undefined;
  }
  /** UI Automation's "press" without a mouse: the page's own default action of the control. */
  async invoke(c: Ctl): Promise<boolean> { const n = c.node; if (!n) return false; const o = (await this.dt?.ask('DOM.resolveNode', { backendNodeId: n.backend }, n.session))?.object?.objectId as string | undefined; return !!o && !!(await this.dt!.ask('Runtime.callFunctionOn', { objectId: o, userGesture: true, functionDeclaration: 'function(){(this.nodeType===3?this.parentElement:this).click()}' }, n.session)); }
  async show(tab: string): Promise<void> { await this.dt?.ask('Target.activateTarget', { targetId: tab }); }
  close(): void { this.dt?.close(); if (this.alive) this.p!.kill(); }
}
