/** Guarded outbound HTTP for addresses the owner typed: one origin, one kind of network, no redirects, warm connections. */
import dns from 'node:dns';
import http, { type IncomingHttpHeaders, type IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction, type Socket } from 'node:net';

import { wayTo } from '../core/way.ts';

export type NetClass = 'public' | 'loopback' | 'lan';
export class BlockedAddress extends Error { override name = 'BlockedAddress'; }

const list = (v4: string[], v6: string[]) => { const b = new BlockList(); for (const [xs, f] of [[v4, 'ipv4'], [v6, 'ipv6']] as const) for (const x of xs) { const [a, n] = x.split('/') as [string, string]; b.addSubnet(a, Number(n), f); } return b; };
const never = list(['0.0.0.0/8', '169.254.0.0/16', '100.100.100.200/32', '192.0.0.0/24', '192.0.2.0/24', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3'], ['::/128', 'fe80::/10', 'ff00::/8', '2001:db8::/32', '2001::/32', '2002::/16', 'fd00:ec2::254/128']);
const loop = list(['127.0.0.0/8'], ['::1/128']);
const lan = list(['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10'], ['fc00::/7']); // 100.64/10 = Tailscale

/** The IPv4 address inside ::ffff:a.b.c.d or 64:ff9b::a.b.c.d (IPv6-only networks), else the address itself. */
function unwrap(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const h = new URL(`http://[${ip}]`).hostname.slice(1, -1), m = /^(?:::ffff|64:ff9b:):([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h); if (!m) return h;
  const a = parseInt(m[1]!, 16), b = parseInt(m[2]!, 16); return [a >> 8, a & 255, b >> 8, b & 255].join('.');
}
export function classify(raw: string): NetClass | 'forbidden' {
  const ip = unwrap(raw.replace(/^\[|\]$/g, '')), f = isIP(ip) === 6 ? 'ipv6' : 'ipv4'; if (!isIP(ip)) return 'forbidden';
  return never.check(ip, f) ? 'forbidden' : loop.check(ip, f) ? 'loopback' : lan.check(ip, f) ? 'lan' : 'public';
}
/** Cleans what the owner typed or pasted: adds https://, drops a trailing endpoint path. */
export function parseBase(input: string): URL {
  const s = input.trim(); if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !/^https?:/i.test(s)) throw new Error('Only http and https addresses work here.');
  let u: URL; try { u = new URL(/^https?:\/\//i.test(s) ? s : (/^(localhost|127\.|\[::1\])/i.test(s) ? 'http://' : 'https://') + s); } catch { throw new Error('That is not a valid address.'); }
  if (u.username || u.password) throw new Error('Put the key in the key box, not in the address.');
  if (u.search || u.hash) throw new Error('The address must not contain ? or #.');
  u.pathname = u.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|responses|messages|models)$/, ''); return u;
}
export const baseText = (u: URL): string => u.href.replace(/\/+$/, '');
export async function networkOf(u: URL): Promise<NetClass> {
  const h = u.hostname.replace(/^\[|\]$/g, ''); let ips: string[];
  try { ips = isIP(h) ? [h] : (await dns.promises.lookup(h, { all: true })).map((x) => x.address); } catch { if (u.protocol === 'https:' && wayTo(u).proxyEnv) return 'public'; /* such a network often finds names only at its proxy; the certificate proves the server */ throw new BlockedAddress(`I cannot find ${h}. Check the address and your internet connection.`); }
  const c = new Set(ips.map(classify));
  if (c.has('forbidden')) throw new BlockedAddress(ips.some((i) => /^198\.1[89]\./.test(i)) ? `${h} is hidden behind a VPN or proxy app, so I cannot check it. Turn off "fake IP" mode there.` : `${h} points to an address Jarvis never connects to.`);
  if (c.size !== 1) throw new BlockedAddress(`${h} points to both internet and private addresses.`);
  const net = [...c][0] as NetClass; if (net === 'public' && u.protocol !== 'https:') throw new BlockedAddress('Internet addresses must start with https://.'); return net;
}

export type Reply = { status: number; headers: IncomingHttpHeaders; body: IncomingMessage; text(max?: number): Promise<string> };
export type Ask = { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string; signal?: AbortSignal };

const guarded = new WeakSet<object>();
/** A socket between two requests has no error handler for a moment. One of our own keeps a late error from ending the program. */
const guard = (s: Socket) => { if (!guarded.has(s)) { guarded.add(s); s.on('error', () => {}); } };

/** Requests to one origin only. The address is checked again on every new connection, so a changed DNS answer cannot move it. */
export class Origin {
  readonly base: URL; private agent: http.Agent; private lib: typeof http | typeof https; lastUsed = 0;
  constructor(base: URL, net: NetClass) {
    this.base = base; this.lib = base.protocol === 'https:' ? https : http;
    const check = (ip: string) => { if (classify(ip) !== net) throw new BlockedAddress(`${base.hostname} now points somewhere else (${ip}), so I did not connect.`); };
    const h = base.hostname.replace(/^\[|\]$/g, ''); if (isIP(h)) check(h);
    const lookup: LookupFunction = (host, o, cb) => { dns.lookup(host, { ...o, all: true }, (e, as) => { if (e) return cb(e, '', 0); try { for (const a of as) check(a.address); } catch (x) { return cb(x as Error, '', 0); } if (o.all) (cb as (e: null, a: dns.LookupAddress[]) => void)(null, as); else cb(null, as[0]!.address, as[0]!.family); }); };
    this.agent = new (this.lib as typeof https).Agent({ keepAlive: true, maxFreeSockets: 4, scheduling: 'lifo', timeout: 55_000 /* a connection that rests this long is let go: after sleep or in another network it is dead, and nobody says so */, lookup, ...(net === 'public' && base.protocol === 'https:' ? wayTo(base) : {}) /* the proxy looks the name up then; the certificate still proves who answers */ } as https.AgentOptions);
  }
  async request(path: string, o: Ask = {}): Promise<Reply> {
    this.lastUsed = Date.now();
    for (let again = false; ; again = true) {
      let req!: http.ClientRequest, reply: IncomingMessage | undefined;
      // Not http's own `signal`: that also fires after the answer is complete, when the kept socket has no error handler, and ends the program.
      const stop = () => { const e = new DOMException('Stopped', 'AbortError'); if (reply) reply.destroy(e); else req.destroy(e); };
      const done = () => o.signal?.removeEventListener('abort', stop);
      try {
        o.signal?.throwIfAborted();
        const res = await new Promise<IncomingMessage>((ok, no) => {
          req = this.lib.request(new URL(baseText(this.base) + path), { method: o.method ?? 'GET', agent: this.agent, headers: { 'user-agent': 'Jarvis', accept: '*/*', ...(o.body === undefined ? {} : { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(o.body)) }), ...o.headers } }, ok);
          req.on('error', no); req.on('socket', guard); o.signal?.addEventListener('abort', stop, { once: true }); req.setNoDelay(true); req.end(o.body);
        });
        reply = res; res.once('end', done); res.once('close', done);
        res.on('error', () => {}); // readers get it too; without this, stopping a finished answer would crash the program
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) { const to = String(res.headers.location ?? '').slice(0, 200); res.resume(); throw new BlockedAddress(`The server wants to send me to ${to || 'another address'}. Enter the final address instead.`); }
        return { status, headers: res.headers, body: res, text: async (max = 200_000) => { let s = ''; res.setEncoding('utf8'); for await (const d of res) { s += d as string; if (s.length > max) { res.destroy(); break; } } return s; } };
      } catch (e) {
        done();
        // A kept connection that the server had already closed: nothing was sent to a model yet, so use a new one.
        if (!again && req?.reusedSocket && /ECONNRESET|EPIPE|ECONNABORTED|ENOTCONN|ENETDOWN/.test((e as NodeJS.ErrnoException).code ?? '') && !o.signal?.aborted) continue;
        throw e;
      }
    }
  }
  close(): void { this.agent.destroy(); }
}
