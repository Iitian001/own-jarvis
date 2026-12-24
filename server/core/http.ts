import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import * as z from 'zod';
import type { Sessions } from './auth-session.ts';
import type { Config } from './config.ts';

export class HttpError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
/** Return this when the handler wrote to `res` itself (files, streams). */
export const HANDLED = Symbol('handled');

export type RouteRequest<B = unknown, Q = unknown> = { params: Record<string, string>; query: Q; body: B; signal: AbortSignal; req: IncomingMessage; res: ServerResponse };
export type RouteOptions<B extends z.ZodType, Q extends z.ZodType> = { body?: B; query?: Q; /** bytes, default 1 MB */ maxBody?: number; /** body is then a Buffer */ rawBody?: boolean };
type Route = { method: string; parts: string[]; o: RouteOptions<z.ZodType, z.ZodType>; run: (r: RouteRequest<never, never>) => unknown };
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.wav': 'audio/wav', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const eq = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export type ServerDeps = {
  config: Config; sessions: Sessions; launchKey: string; onError: (e: unknown, where: string) => void;
  /** Vite in dev mode: serves the page and its modules. */
  devMiddleware?: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
};

/** Every request of our page carries this. A page on another address cannot send it: the browser asks us first, and we never say yes. */
export const KEY_HEADER = 'x-jarvis-key';

/** Only this laptop, only our own page, only with the owner's session. */
export class HttpServer {
  readonly server: http.Server; private routes: Route[] = []; private d: ServerDeps; port = 0;
  /** Set by the WebSocket hub. Host and Origin are checked here; the hub hears nothing else until the session key has come. */
  onSocket?: (req: IncomingMessage, socket: Duplex, head: Buffer) => void;
  constructor(d: ServerDeps) {
    this.d = d; this.server = http.createServer((q, s) => { this.handle(q, s).catch((e: unknown) => { d.onError(e, `${q.method} ${q.url}`); if (!s.headersSent) this.end(s, 500, { error: 'Something went wrong inside Jarvis.' }); else s.destroy(); }); });
    this.server.on('upgrade', (q, sock, head) => {
      sock.on('error', () => {});
      const bad = (code: number, m: string) => sock.end(`HTTP/1.1 ${code} ${http.STATUS_CODES[code]}\r\nconnection: close\r\n\r\n${m}`);
      if (d.devMiddleware && q.headers['sec-websocket-protocol']?.startsWith('vite-')) return; // Vite handles its own socket
      if (!this.hostOk(q)) return void bad(421, 'wrong host');
      if (!this.originOk(q)) return void bad(403, 'wrong origin');
      if (new URL(q.url ?? '/', 'http://x').pathname !== '/ws') return void bad(404, 'not found');
      if (this.onSocket) this.onSocket(q, sock, head); else bad(503, 'not ready');
    });
  }
  async listen(): Promise<number> {
    const { port, fixedPort } = this.d.config, tries = fixedPort || port === 0 ? [port] : Array.from({ length: 10 }, (_, i) => port + i);
    for (const p of tries) {
      try { await new Promise<void>((ok, no) => { this.server.once('error', no); this.server.listen({ port: p, host: '127.0.0.1', exclusive: true }, () => { this.server.off('error', no); ok(); }); }); const a = this.server.address(); this.port = typeof a === 'object' && a ? a.port : p; return this.port; }
      catch (e) { const code = (e as NodeJS.ErrnoException).code; if ((code !== 'EADDRINUSE' && code !== 'EACCES') || p === tries.at(-1)) throw e; }
    }
    throw new Error('no free port');
  }
  close(): Promise<void> { return new Promise((r) => { this.server.close(() => r()); this.server.closeAllConnections(); }); }

  /** `spec` is like "GET /api/memory/:id". Every route needs the owner's session; changes also need our own page's Origin. */
  route<B extends z.ZodType = z.ZodUnknown, Q extends z.ZodType = z.ZodUnknown>(spec: `${Method} /api/${string}`, o: RouteOptions<B, Q>, run: (r: RouteRequest<z.output<B>, z.output<Q>>) => unknown): void {
    const [method, p] = spec.split(' ') as [string, string]; const parts = p.split('/').slice(1);
    if (this.routes.some((r) => r.method === method && r.parts.map((x) => (x.startsWith(':') ? ':' : x)).join('/') === parts.map((x) => (x.startsWith(':') ? ':' : x)).join('/'))) throw new Error(`Route ${spec} is registered twice`);
    this.routes.push({ method, parts, o: o as Route['o'], run: run as Route['run'] });
  }

  private hostOk(q: IncomingMessage): boolean { return q.headers.host === `127.0.0.1:${this.port}` || q.headers.host === `localhost:${this.port}`; }
  private originOk(q: IncomingMessage): boolean { return q.headers.origin === `http://${q.headers.host}` && this.hostOk(q); }
  private end(s: ServerResponse, code: number, body: unknown): void { s.statusCode = code; s.setHeader('content-type', 'application/json'); s.setHeader('cache-control', 'no-store'); s.end(JSON.stringify(body ?? null)); }
  private body(q: IncomingMessage, max: number): Promise<Buffer> {
    return new Promise((ok, no) => { const c: Buffer[] = []; let n = 0; q.on('data', (d: Buffer) => { n += d.length; if (n > max) { no(new HttpError(413, 'That is too big.')); q.pause(); } else c.push(d); }); q.on('end', () => ok(Buffer.concat(c))); q.on('error', no); });
  }

  private headers(s: ServerResponse): void {
    const dev = !!this.d.devMiddleware, hosts = `ws://127.0.0.1:${this.port} ws://localhost:${this.port}`;
    s.setHeader('content-security-policy', [
      "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval'${dev ? " 'unsafe-inline'" : ''}`, "worker-src 'self' blob:", `connect-src 'self' blob: data: ${hosts}${dev ? ' ws://127.0.0.1:* ws://localhost:*' : ''}`,
      "img-src 'self' data: blob:", "media-src 'self' blob: data:", "font-src 'self' data:", "style-src 'self' 'unsafe-inline'", "frame-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'"].join('; '));
    s.setHeader('x-content-type-options', 'nosniff'); s.setHeader('referrer-policy', 'no-referrer'); s.setHeader('x-frame-options', 'DENY');
    s.setHeader('cross-origin-opener-policy', 'same-origin'); s.setHeader('cross-origin-resource-policy', 'same-origin'); s.setHeader('cross-origin-embedder-policy', 'require-corp');
    s.setHeader('permissions-policy', 'microphone=(self), camera=(self), display-capture=(self), geolocation=(), payment=(), usb=()');
  }

  private async handle(q: IncomingMessage, s: ServerResponse): Promise<void> {
    this.headers(s);
    if (!this.hostOk(q)) return this.end(s, 421, { error: 'wrong host' });
    const u = new URL(q.url ?? '/', 'http://x'), method = q.method ?? 'GET', reading = method === 'GET' || method === 'HEAD';
    const old = `jarvis_${this.port}`; if (q.headers.cookie?.includes(old + '=')) s.setHeader('set-cookie', `${old}=; Path=/; Max-Age=0`); // left by versions that used a cookie; it opens nothing any more
    // A second "npm start" asks the running copy for a new sign-in link. Needs the key file in the data folder; browsers always send Origin here.
    if (u.pathname === '/launch' && method === 'POST') {
      if (q.headers.origin || !eq(String(q.headers['x-jarvis-launch'] ?? ''), this.d.launchKey)) return this.end(s, 403, { error: 'no' });
      return this.end(s, 200, { url: `http://127.0.0.1:${this.port}/#ticket=${this.d.sessions.ticket()}` });
    }
    if (!reading && !this.originOk(q)) return this.end(s, 403, { error: 'wrong origin' });
    if (u.pathname === '/pair' && method === 'POST') {
      let t = ''; try { t = String((JSON.parse((await this.body(q, 4096)).toString()) as { ticket?: unknown }).ticket ?? ''); } catch { /* handled below */ }
      const r = this.d.sessions.pair(t); if ('error' in r) return this.end(s, r.error === 'slow down' ? 429 : 401, { error: r.error });
      return this.end(s, 200, { key: r.key });
    }
    // The page asks this before it says anything: see shared/prove.ts.
    if (u.pathname === '/prove' && method === 'POST') {
      let id = '', nonce = ''; try { const b = JSON.parse((await this.body(q, 1024)).toString()) as { id?: unknown; nonce?: unknown }; id = String(b.id ?? ''); nonce = String(b.nonce ?? ''); } catch { /* handled below */ }
      const r = this.d.sessions.prove(id, nonce); return r ? this.end(s, 200, r) : this.end(s, 401, { error: 'not signed in' });
    }
    if (!u.pathname.startsWith('/api/')) { if (!reading) return this.end(s, 405, { error: 'not allowed' }); return this.page(q, s, u.pathname); }

    const site = q.headers['sec-fetch-site']; if (site === 'cross-site' || site === 'same-site') return this.end(s, 403, { error: 'cross-site' });
    if (!this.d.sessions.valid(q.headers[KEY_HEADER] as string | undefined)) return this.end(s, 401, { error: 'not signed in' });
    const parts = u.pathname.split('/').slice(1); let known = false;
    for (const r of this.routes) {
      if (r.parts.length !== parts.length || !r.parts.every((p, i) => p.startsWith(':') || p === parts[i])) continue; known = true;
      if (r.method !== method) continue;
      const params: Record<string, string> = {}; const ac = new AbortController(); s.on('close', () => { if (!s.writableFinished) ac.abort(); });
      try {
        r.parts.forEach((p, i) => { if (p.startsWith(':')) { try { params[p.slice(1)] = decodeURIComponent(parts[i]!); } catch { throw new HttpError(400, 'Bad address.'); } } });
        let body: unknown; if (!reading) { const raw = await this.body(q, r.o.maxBody ?? 1 << 20); if (r.o.rawBody) body = raw; else if (raw.length) { try { body = JSON.parse(raw.toString()); } catch { throw new HttpError(400, 'The request is not valid JSON.'); } } }
        const check = (what: z.ZodType | undefined, v: unknown) => { if (!what) return v; const p = what.safeParse(v); if (!p.success) throw new HttpError(400, p.error.issues.slice(0, 4).map((i) => `${i.path.join('.') || 'value'}: ${i.message}`).join('; ')); return p.data; };
        const out = await r.run({ params, query: check(r.o.query, Object.fromEntries(u.searchParams)), body: r.o.rawBody ? body : check(r.o.body, body), signal: ac.signal, req: q, res: s } as RouteRequest<never, never>);
        if (out !== HANDLED && !s.headersSent) this.end(s, 200, out);
      } catch (e) { if (e instanceof HttpError) return this.end(s, e.status, { error: e.message }); throw e; }
      return;
    }
    this.end(s, known ? 405 : 404, { error: known ? 'not allowed' : 'not found' });
  }

  private page(q: IncomingMessage, s: ServerResponse, pathname: string): void {
    if (this.d.devMiddleware) return this.d.devMiddleware(q, s, () => this.end(s, 404, { error: 'not found' }));
    const dist = this.d.config.webDist; let rel: string; try { rel = decodeURIComponent(pathname); } catch { return this.end(s, 400, { error: 'bad address' }); }
    let file = path.join(dist, rel === '/' ? 'index.html' : rel);
    if (rel.includes('\0') || (file !== dist && !file.startsWith(dist + path.sep))) return this.end(s, 404, { error: 'not found' });
    let st = fs.statSync(file, { throwIfNoEntry: false });
    if (!st?.isFile()) { if (path.extname(rel)) return this.end(s, 404, { error: 'not found' }); file = path.join(dist, 'index.html'); st = fs.statSync(file, { throwIfNoEntry: false }); if (!st) return this.end(s, 503, { error: 'The page is not built yet. Run "npm run build".' }); }
    s.setHeader('content-type', TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream'); s.setHeader('content-length', st.size);
    s.setHeader('cache-control', rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (q.method === 'HEAD') { s.end(); return; }
    fs.createReadStream(file).on('error', () => s.destroy()).pipe(s);
  }
}
export type HttpApiServer = Pick<HttpServer, 'route'>;
