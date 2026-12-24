/** The page's one connection to Jarvis: pairing, HTTP, and a socket that reconnects and catches up. No React here. */
import { packBinary, prove, unpackBinary, type ClientMessage, type HttpApi, type ServerEvent, type ServerEventType, type VoiceLink, type Wire } from '../../../shared/index.ts';

export type LinkState = 'connecting' | 'open' | 'lost' | 'signed-out';
type Fn = (e: never) => void;

/* The session key lives in this tab only. sessionStorage belongs to one address with its port, so no other local program gets it; a cookie would go to all of them. */
const SAVED = 'jarvis.key'; let key = ((): string => { try { return sessionStorage.getItem(SAVED) ?? ''; } catch { return ''; } })();
const keep = (k: string): void => { key = k; pass = ''; try { if (k) sessionStorage.setItem(SAVED, k); else sessionStorage.removeItem(SAVED); } catch { /* storage is blocked: the key lasts until the tab is reloaded */ } };
/* The key itself is never sent. Whoever answers at this address first has to prove that it is our Jarvis; then a pass is used that ends when Jarvis stops. Another program that took the port learns nothing. */
let pass = '', proving: Promise<'ok' | 'signed-out' | 'stranger'> | undefined;
const proven = (): Promise<'ok' | 'signed-out' | 'stranger'> => (proving ??= (async () => {
  if (!key) return 'signed-out' as const; const r = await prove(key, location.port, async (b) => { const x = await fetch('/prove', { method: 'POST', body: JSON.stringify(b) }); return { status: x.status, body: await x.json().catch(() => null) as unknown }; });
  pass = r.is === 'ok' ? r.pass : ''; return r.is;
})().finally(() => { proving = undefined; }));
/** Every request to Jarvis goes through here. Never use fetch, <img src> or <a href> on /api/ directly: they have no key. A worker gets its data from the page (bytes, then postMessage). */
const ask = async (method: string, path: string, body?: unknown): Promise<Response> => {
  const go = () => fetch(path, { method, headers: { 'x-jarvis-key': pass, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (key && !pass && (await proven()) === 'stranger') throw new Error('Another program answers at the address of Jarvis. Start Jarvis again.');
  const r = await go(); return r.status === 401 && key && (await proven()) === 'ok' ? go() : r; // Jarvis was started again: a 401 did nothing, so asking once more is safe
};

const tabs = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('jarvis.tabs'); // same address and port only
type TabNote = { ask: string } | { to: string; ticket: string };
tabs?.addEventListener('message', (e: MessageEvent<TabNote>) => { const m = e.data; if ('ask' in m && key) void api('POST /api/ticket').then((r) => tabs.postMessage({ to: m.ask, ticket: r.ticket }), () => {}); });
/** A tab opened by hand gets its own ticket from a tab that is already signed in. */
const fromOtherTab = (ms = 3000): Promise<string | undefined> => new Promise((ok) => {
  if (!tabs) return ok(undefined); const me = crypto.randomUUID(), end = (t?: string) => { clearTimeout(timer); tabs.removeEventListener('message', hear); ok(t); };
  const hear = (e: MessageEvent<TabNote>) => { if ('to' in e.data && e.data.to === me) end(e.data.ticket); }, timer = setTimeout(end, ms); tabs.addEventListener('message', hear); tabs.postMessage({ ask: me });
});
const use = async (ticket: string): Promise<void> => { const r = await fetch('/pair', { method: 'POST', body: JSON.stringify({ ticket }) }).catch(() => undefined); if (r?.ok) keep(((await r.json()) as { key: string }).key); };
const works = async (): Promise<boolean> => { if (!key) return false; const r = await ask('GET', '/api/health'); if (r.status === 401) keep(''); return r.ok; };

/** Uses the one-time ticket from the address bar, then removes it. False = the owner must run "npm start" again. */
export async function pair(): Promise<boolean> {
  const t = /^#ticket=([\w-]+)$/.exec(location.hash)?.[1]; if (t) { history.replaceState(null, '', location.pathname); await use(t); }
  if (await works()) return true; const other = await fromOtherTab(); if (other) await use(other); return works();
}

export async function call<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const r = await ask(method, path, body);
  const j = (await r.json().catch(() => null)) as T & { error?: string }; if (!r.ok) throw new Error(r.status === 404 && (!j?.error || j.error === 'not found') ? 'This part of Jarvis is not running.' : (j?.error ?? `Jarvis answered ${r.status}.`)); return j;
}
/** Pictures, files and sound, as bytes. */
export async function bytes(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Blob> {
  const r = await ask(method, path, body); if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That file is gone.'); return r.blob();
}
export const getFile = (id: string): Promise<Blob> => bytes('GET', `/api/artifacts/${encodeURIComponent(id)}`);
/** Typed for the core's own routes: api('GET /api/tools'). */
export const api = <K extends keyof HttpApi>(route: K, params: Record<string, string> = {}, body?: unknown): Promise<HttpApi[K]> => { const [m, p] = route.split(' ') as ['GET', string]; return call<HttpApi[K]>(m, p.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(params[k] ?? '')), body); };

export class Link implements VoiceLink {
  state: LinkState = 'connecting';
  private ws?: WebSocket; private seq?: number; private tries = 0; private fns = new Map<string, Set<Fn>>(); private any = new Set<(e: Wire) => void>(); private bins = new Map<number, Set<(d: Uint8Array, tag: number) => void>>(); private states = new Set<(s: LinkState) => void>(); private timer?: number; private closed = false;
  private round = 0;
  connect(): void {
    this.closed = false; clearTimeout(this.timer); const n = ++this.round; // first the proof, every time: the program on this port may be another one now
    void proven().catch(() => 'stranger' as const).then((is) => { if (this.closed || n !== this.round) return; if (is === 'ok') this.open(); else if (is === 'signed-out') this.set('signed-out'); else this.lost(); });
  }
  private open(): void {
    const ws = (this.ws = new WebSocket(`ws://${location.host}/ws`)); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.send({ type: 'key', key: pass }); this.send({ type: 'hello', since: this.seq }); };
    ws.onmessage = (m) => {
      if (this.state !== 'open') { this.tries = 0; this.set('open'); } // it answers only when the key was right
      if (m.data instanceof ArrayBuffer) { const f = unpackBinary(new Uint8Array(m.data)); if (f) for (const h of this.bins.get(f.channel) ?? []) h(f.data, f.tag); return; }
      const e = JSON.parse(m.data as string) as Wire; this.seq = Math.max(this.seq ?? 0, e.seq); if (e.type === 'hello') this.seq = e.seq;
      for (const f of this.fns.get(e.type) ?? []) f(e as never); for (const f of this.any) f(e);
    };
    ws.onclose = (e) => { if (this.closed || this.ws !== ws) return; pass = ''; if (e.code === 4401) this.set('signed-out'); else this.lost(); };
  }
  private lost(): void { this.set('lost'); this.timer = window.setTimeout(() => this.connect(), Math.min(5000, 250 * 2 ** this.tries++)); }
  private set(s: LinkState): void { if (s === this.state) return; this.state = s; for (const f of this.states) f(s); }
  close(): void { this.closed = true; clearTimeout(this.timer); this.ws?.close(); }
  /** False when there is no connection; nothing is queued, so an old command never runs late. */
  send(m: ClientMessage | { type: string; [k: string]: unknown } | unknown): boolean { if (this.ws?.readyState !== 1) return false; this.ws.send(JSON.stringify(m)); return true; }
  sendBinary(channel: number, data: ArrayBuffer | Uint8Array, tag = 0): void { if (this.ws?.readyState === 1) this.ws.send(packBinary(channel, tag, data instanceof Uint8Array ? data : new Uint8Array(data))); }
  on<T extends ServerEventType>(type: T, fn: (e: Extract<ServerEvent, { type: T }>) => void): () => void { let s = this.fns.get(type); if (!s) this.fns.set(type, (s = new Set())); s.add(fn as Fn); return () => { s.delete(fn as Fn); }; }
  onAny(fn: (e: Wire) => void): () => void { this.any.add(fn); return () => { this.any.delete(fn); }; }
  onBinary(channel: number, fn: (d: Uint8Array, tag: number) => void): () => void { let s = this.bins.get(channel); if (!s) this.bins.set(channel, (s = new Set())); s.add(fn); return () => { s.delete(fn); }; }
  onState(fn: (s: LinkState) => void): () => void { this.states.add(fn); return () => { this.states.delete(fn); }; }
}
export const link = new Link();
