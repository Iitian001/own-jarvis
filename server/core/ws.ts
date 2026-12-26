import type * as z from 'zod';
import { WebSocketServer, type WebSocket } from 'ws';
import { ClientMessages, packBinary, unpackBinary, type ClientMessageType, type ParsedClientMessage, type ServerEvent } from '../../shared/index.ts';
import type { Bus } from './bus.ts';
import type { HttpServer } from './http.ts';

export type Conn = { id: number; send(e: ServerEvent): void; sendBinary(channel: number, tag: number, data: Uint8Array): void };
type Handler = { schema: z.ZodType; fns: Set<(m: never, c: Conn) => unknown> };
const KEEP = 1500, KEEP_CHARS = 8 << 20, MAX_BUFFER = 8 << 20, KEY_MS = 5000, MAX_STRANGERS = 16;
/** The page closes for good on this code: its session key is not valid. */
export const SIGNED_OUT = 4401;

/** Sends every bus event to the owner's pages, and hands checked messages to the parts. */
export class WsHub {
  private wss = new WebSocketServer({ noServer: true, maxPayload: 24 << 20 }); private conns = new Map<Conn, WebSocket>(); private handlers = new Map<string, Handler>();
  private binary = new Map<number, Set<(data: Uint8Array, tag: number, c: Conn) => void>>(); private ring: { seq: number; json: string }[] = []; private held = 0; private seq = 0; private n = 0; private beat: NodeJS.Timeout;
  private closers = new Set<(c: Conn) => void>(); private strangers = new Set<WebSocket>(); private asides = new Set<Conn>(); private valid: (key: string) => boolean; private onError: (e: unknown, where: string) => void; private closed = false;
  constructor(d: { bus: Bus; http: HttpServer; valid: (key: string) => boolean; onError: (e: unknown, where: string) => void; hello: (stale: boolean, seq: number) => Extract<ServerEvent, { type: 'hello' }> }) {
    this.onError = d.onError; this.valid = d.valid;
    for (const [type, schema] of Object.entries(ClientMessages)) this.handlers.set(type, { schema, fns: new Set() });
    this.on('hello', (m, c) => {
      const ws = this.conns.get(c), since = m.since; const stale = since !== undefined && since !== this.seq && (since > this.seq || !this.ring.length || since < this.ring[0]!.seq - 1);
      c.send(d.hello(stale, this.seq)); if (since !== undefined && !stale) for (const e of this.ring) if (e.seq > since) ws?.send(e.json);
    });
    d.bus.onAny((e) => { const json = JSON.stringify({ ...e, seq: ++this.seq }); if (e.type !== 'telemetry') { this.ring.push({ seq: this.seq, json }); this.held += json.length; while (this.ring.length > KEEP || (this.held > KEEP_CHARS && this.ring.length)) this.held -= this.ring.shift()!.json.length; } for (const ws of this.conns.values()) if (ws.readyState === 1) ws.send(json); });
    d.http.onSocket = (q, sock, head) => this.wss.handleUpgrade(q, sock, head, (ws) => this.greet(ws));
    this.beat = setInterval(() => { for (const ws of this.wss.clients) { const x = ws as WebSocket & { alive?: boolean }; if (x.alive === false) { ws.terminate(); continue; } x.alive = false; ws.ping(); } }, 30_000); this.beat.unref();
  }
  /** The first message must be { type: 'key', key }. Until then the socket gets nothing and can do nothing. */
  private greet(ws: WebSocket): void {
    ws.on('error', () => {}); if (this.strangers.size >= MAX_STRANGERS) return ws.terminate();
    this.strangers.add(ws); const timer = setTimeout(() => ws.terminate(), KEY_MS); timer.unref(); const known = () => { clearTimeout(timer); this.strangers.delete(ws); }; ws.once('close', known);
    ws.once('message', (raw, isBinary) => {
      known(); let key: unknown; try { const m = JSON.parse(isBinary ? 'null' : (raw as Buffer).toString()) as { type?: unknown; key?: unknown } | null; if (m?.type === 'key') key = m.key; } catch { /* refused below */ }
      if (typeof key === 'string' && this.valid(key)) this.open(ws); else ws.close(SIGNED_OUT, 'not signed in');
    });
  }
  private open(ws: WebSocket): void {
    const c: Conn = { id: ++this.n, send: (e) => { if (ws.readyState === 1) ws.send(JSON.stringify({ ...e, seq: this.seq })); }, sendBinary: (ch, tag, data) => { if (ws.readyState === 1 && ws.bufferedAmount < MAX_BUFFER) ws.send(packBinary(ch, tag, data)); } };
    this.conns.set(c, ws); ws.on('pong', () => { (ws as WebSocket & { alive?: boolean }).alive = true; });
    ws.on('close', () => this.gone(c));
    ws.on('message', (raw, isBinary) => {
      if (this.closed) return; // was on its way when Jarvis closed
      (ws as WebSocket & { alive?: boolean }).alive = true; const buf = Array.isArray(raw) ? Buffer.concat(raw) : Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      if (isBinary) { const f = unpackBinary(buf); if (f) for (const h of this.binary.get(f.channel) ?? []) { try { h(f.data, f.tag, c); } catch (e) { this.onError(e, `ws binary ${f.channel}`); } } return; }
      let m: { type?: unknown }; try { m = JSON.parse(buf.toString()) as { type?: unknown }; } catch { return c.send({ type: 'error', message: 'That message was not valid.' }); }
      const type = String(m?.type), h = this.handlers.get(type); if (!h?.fns.size) return c.send({ type: 'error', message: `Jarvis cannot do "${type}" right now.`, replyTo: type });
      const p = h.schema.safeParse(m); if (!p.success) return c.send({ type: 'error', message: p.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), replyTo: type });
      for (const f of h.fns) Promise.resolve().then(() => f(p.data as never, c)).catch((e: unknown) => { this.onError(e, `ws ${type}`); c.send({ type: 'error', message: e instanceof Error ? e.message : String(e), replyTo: type }); });
    });
  }
  /** Handle a message from shared/ws.ts. */
  on<T extends ClientMessageType>(type: T, fn: (m: ParsedClientMessage<T>, c: Conn) => unknown): void { this.handlers.get(type)!.fns.add(fn as (m: never, c: Conn) => unknown); }
  /** Handle a message type of your own (its schema must include `type`). */
  onCustom<S extends z.ZodType>(type: string, schema: S, fn: (m: z.output<S>, c: Conn) => unknown): void { if (this.handlers.has(type)) throw new Error(`Message "${type}" exists already`); this.handlers.set(type, { schema, fns: new Set([fn as (m: never, c: Conn) => unknown]) }); }
  onBinary(channel: number, fn: (data: Uint8Array, tag: number, c: Conn) => void): void { let s = this.binary.get(channel); if (!s) this.binary.set(channel, (s = new Set())); s.add(fn); }
  onClose(fn: (c: Conn) => void): void { this.closers.add(fn); }
  broadcastBinary(channel: number, tag: number, data: Uint8Array): void { for (const c of this.conns.keys()) if (!this.asides.has(c)) c.sendBinary(channel, tag, data); }
  /** This one is no page: it draws the command bar. It gets the events, but no sound and no pictures, and nobody counts it as a page that is open. */
  aside(c: Conn): void { if (this.conns.has(c)) this.asides.add(c); }
  /** Only to the command bar. */
  toAsides(e: ServerEvent): void { for (const c of this.asides) c.send(e); }
  get pages(): number { return this.conns.size - this.asides.size; }
  /** Says once that a page is gone. */
  private gone(c: Conn): void { if (!this.conns.delete(c)) return; this.asides.delete(c); for (const f of this.closers) { try { f(c); } catch (e) { this.onError(e, 'ws close'); } } }
  /** The sockets themselves end a moment later, when the database is closed already. So the parts hear now that their pages are gone, and nothing after that. */
  close(): void { clearInterval(this.beat); this.closed = true; for (const ws of this.wss.clients) ws.terminate(); this.wss.close(); for (const c of [...this.conns.keys()]) this.gone(c); }
}
export type WsApi = Pick<WsHub, 'on' | 'onCustom' | 'onBinary' | 'onClose' | 'aside' | 'toAsides' | 'broadcastBinary' | 'pages'>;
