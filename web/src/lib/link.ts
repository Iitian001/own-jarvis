/** The page's one connection to Jarvis: pairing, HTTP, and a socket that reconnects and catches up. No React here. */
import { packBinary, unpackBinary, type ClientMessage, type HttpApi, type ServerEvent, type ServerEventType, type VoiceLink, type Wire } from '../../../shared/index.ts';

export type LinkState = 'connecting' | 'open' | 'lost' | 'signed-out';
type Fn = (e: never) => void;

/** Uses the one-time ticket from the address bar, then removes it. False = the owner must run "npm start" again. */
export async function pair(): Promise<boolean> {
  const t = /^#ticket=([\w-]+)$/.exec(location.hash)?.[1];
  if (t) { history.replaceState(null, '', location.pathname); await fetch('/pair', { method: 'POST', body: JSON.stringify({ ticket: t }) }).catch(() => {}); }
  return (await fetch('/api/health')).ok;
}

export async function call<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) });
  const j = (await r.json().catch(() => null)) as T & { error?: string }; if (!r.ok) throw new Error(r.status === 404 && (!j?.error || j.error === 'not found') ? 'This part of Jarvis is not running.' : (j?.error ?? `Jarvis answered ${r.status}.`)); return j;
}
/** Pictures, files and sound, as bytes. */
export async function bytes(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Blob> {
  const r = await fetch(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) }); if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That file is gone.'); return r.blob();
}
export const getFile = (id: string): Promise<Blob> => bytes('GET', `/api/artifacts/${encodeURIComponent(id)}`);
/** Typed for the core's own routes: api('GET /api/tools'). */
export const api = <K extends keyof HttpApi>(route: K, params: Record<string, string> = {}, body?: unknown): Promise<HttpApi[K]> => { const [m, p] = route.split(' ') as ['GET', string]; return call<HttpApi[K]>(m, p.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(params[k] ?? '')), body); };

export class Link implements VoiceLink {
  state: LinkState = 'connecting';
  private ws?: WebSocket; private seq?: number; private tries = 0; private fns = new Map<string, Set<Fn>>(); private any = new Set<(e: Wire) => void>(); private bins = new Map<number, Set<(d: Uint8Array, tag: number) => void>>(); private states = new Set<(s: LinkState) => void>(); private timer?: number; private closed = false;
  connect(): void {
    this.closed = false; clearTimeout(this.timer); const ws = (this.ws = new WebSocket(`ws://${location.host}/ws`)); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.tries = 0; this.set('open'); this.send({ type: 'hello', since: this.seq }); };
    ws.onmessage = (m) => {
      if (m.data instanceof ArrayBuffer) { const f = unpackBinary(new Uint8Array(m.data)); if (f) for (const h of this.bins.get(f.channel) ?? []) h(f.data, f.tag); return; }
      const e = JSON.parse(m.data as string) as Wire; this.seq = Math.max(this.seq ?? 0, e.seq); if (e.type === 'hello') this.seq = e.seq;
      for (const f of this.fns.get(e.type) ?? []) f(e as never); for (const f of this.any) f(e);
    };
    ws.onclose = () => { if (this.closed || this.ws !== ws) return; void this.lost(); };
  }
  private async lost(): Promise<void> {
    this.set('lost'); const signedOut = await fetch('/api/health').then((r) => r.status === 401, () => false); if (signedOut) return this.set('signed-out');
    this.timer = window.setTimeout(() => this.connect(), Math.min(5000, 250 * 2 ** this.tries++));
  }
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
