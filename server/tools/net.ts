import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { netWords } from '../../scripts/way.mjs';
import { wayTo } from '../core/way.ts';

/** Everything that is not the open internet: this laptop, the home network, cloud metadata, test ranges. */
const closed = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) closed.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) closed.addSubnet(a, n, 'ipv6');
/** The only part of IPv6 that is the open internet. */
const world = new net.BlockList(); world.addSubnet('2000::', 3, 'ipv6');

/** The IPv4 address hidden in a mapped or NAT64 address, if there is one. */
function inner4(a: string): string | null {
  const m = /^(?:::ffff:|64:ff9b::)(.+)$/i.exec(new URL(`http://[${a.split('%')[0]}]`).hostname.slice(1, -1)); if (!m) return null;
  if (net.isIPv4(m[1]!)) return m[1]!;
  const p = m[1]!.split(':'); if (p.length > 2) return null;
  const hi = parseInt(p.length === 2 ? p[0]! : '0', 16), lo = parseInt(p.at(-1)!, 16); return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
}
export function isPublic(a: string): boolean {
  try { if (net.isIPv4(a)) return !closed.check(a, 'ipv4'); if (!net.isIPv6(a)) return false; const v4 = inner4(a); if (v4) return !closed.check(v4, 'ipv4'); const p = a.split('%')[0]!; return world.check(p, 'ipv6') && !closed.check(p, 'ipv6'); } catch { return false; }
}
/** The check runs inside the connection's own lookup, so the address checked is the address used. */
const lookup: net.LookupFunction = (host, o, cb) => {
  dns.lookup(host, { ...o, all: true }, (e, list) => {
    if (e) return cb(e, '', 4);
    const bad = list.find((x) => !isPublic(x.address)); if (bad || !list[0]) return cb(new Error('That address points inside your own network, so I did not open it.'), '', 4);
    if (o.all) (cb as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, list); else cb(null, list[0].address, list[0].family);
  });
};
/** Names that only mean something on this laptop or the home network. */
const HOME = /^[^.]+\.?$|\.(localhost|local|internal|intranet|lan|home|home\.arpa)\.?$/i;
export function checkUrl(s: string | URL, from?: URL): URL {
  let u: URL; try { u = new URL(s, from); } catch { throw new Error('That is not a valid address.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https addresses can be read.');
  if (u.username || u.password) throw new Error('Addresses with a password in them are not allowed.');
  if (u.port && u.port !== '80' && u.port !== '443') throw new Error('That address uses an unusual port, so I did not open it.');
  const h = u.hostname.replace(/^\[|\]$/g, ''); if (net.isIP(h) ? !isPublic(h) : HOME.test(h)) throw new Error('That address points inside your own network, so I did not open it.');
  return u;
}
/** What went wrong between here and one site, in words. One site can be gone while the internet is fine, so it is never "there is no internet". */
const SIGN = 'If this network wants a sign-in, open any page in your browser and sign in there.';
function plain(e: unknown, host: string): Error {
  const c = String((e as { code?: unknown })?.code ?? ''), m = /ENOTFOUND|EAI_|ENETUNREACH|ENETDOWN|EHOSTUNREACH/.test(c) ? `I cannot reach ${host}. The address is wrong, or there is no internet.` : /CERT|SELF_SIGNED|UNABLE_TO|ERR_TLS|ERR_SSL|EPROTO|DEPTH_ZERO/.test(c) ? `${host} could not prove who it is, so I did not open it. ${SIGN}` : /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ECONNABORTED/.test(c) ? `The connection to ${host} broke off.` : '';
  return m ? new Error(m, { cause: e }) : (e as Error);
}
/** The next address of a redirect. A hotel or college network sends every page to its own sign-in page at home. */
const hop = (to: string, u: URL): URL => { try { return checkUrl(to, u); } catch (e) { throw new Error(/inside your own network/.test(String(e)) ? `${u.hostname} sent me to an address that points inside your own network, so I did not open it. ${SIGN}` : (e as Error).message); } };
export type Page = { url: string; status: number; type: string; body: Buffer };
const UA = 'Mozilla/5.0 (compatible; JarvisPersonal/0.1)';

/** Through the proxy of this network, when it has one. The proxy looks the name up itself, so an address without encryption is looked up here first: nobody may reach the inside of a network that way. With https the certificate proves the server. */
async function agentFor(u: URL, look: net.LookupFunction): Promise<http.Agent | false> {
  const way = wayTo(u); if (!way.proxyEnv) return false; if (u.protocol === 'https:') return new https.Agent(way as https.AgentOptions);
  await new Promise<void>((ok, no) => look(u.hostname, { all: true }, (e) => (e ? no(e) : ok()))); return new http.Agent(way as http.AgentOptions);
}
async function once(u: URL, signal: AbortSignal, max: number, headers: Record<string, string>, test?: { lookup: net.LookupFunction }): Promise<Page & { next?: string }> {
  const agent = await agentFor(u, test?.lookup ?? lookup); return new Promise((ok, no) => {
    const q = (u.protocol === 'https:' ? https : http).get(u, { lookup: test?.lookup ?? lookup, signal, agent, headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-language': 'en;q=0.9,*;q=0.5', 'accept-encoding': 'gzip, deflate, br', ...headers } }, (r) => {
      const status = r.statusCode ?? 0, type = r.headers['content-type'] ?? '';
      if ([301, 302, 303, 307, 308].includes(status) && r.headers.location) { r.destroy(); return ok({ url: u.href, status, type, body: Buffer.alloc(0), next: r.headers.location }); }
      const parts: Buffer[] = []; let n = 0;
      r.on('data', (c: Buffer) => { n += c.length; if (n > max) { q.destroy(new Error('That page is too large to read.')); return; } parts.push(c); });
      r.on('error', no);
      r.on('end', () => { try { let b = Buffer.concat(parts); const enc = r.headers['content-encoding'], o = { maxOutputLength: max * 4 }; if (enc === 'gzip' || enc === 'x-gzip') b = gunzipSync(b, o); else if (enc === 'br') b = brotliDecompressSync(b, o); else if (enc === 'deflate') b = inflateSync(b, o); ok({ url: u.href, status, type, body: b }); } catch (e) { no(e as Error); } });
    });
    q.setTimeout(10_000, () => q.destroy(new Error('That site did not answer in time.'))); q.on('error', no);
  });
}
/** Reads one public address. Each redirect is checked again. Private and local addresses are refused. */
export async function safeGet(url: string, o: { signal: AbortSignal; max?: number; headers?: Record<string, string>; /** The address itself is a secret, so it never travels unencrypted. */ secure?: boolean; /** tests only */ lookup?: net.LookupFunction }): Promise<Page> {
  const safe = (x: URL): URL => { if (o.secure && x.protocol !== 'https:') throw new Error('That server sent me to an address without encryption, so I stopped.'); return x; }; let u = safe(checkUrl(url));
  for (let i = 0; i < 6; i++) { const r = await once(u, o.signal, o.max ?? 5_000_000, o.headers ?? {}, o.lookup && { lookup: o.lookup }).catch((e: unknown) => { throw plain(e, u.hostname); }); if (!r.next) return r; u = safe(hop(r.next, u)); }
  throw new Error('That site keeps sending me to another address.');
}
/** The start of an answer from one public address; the rest comes as a stream. For downloads: the same checks as safeGet, also after each redirect, and `see` may refuse an address too. */
export async function safeStream(url: string, o: { signal: AbortSignal; headers?: Record<string, string>; see?(u: URL): void; /** tests only */ lookup?: net.LookupFunction }): Promise<{ url: string; status: number; type: string; length?: number; body: http.IncomingMessage }> {
  let u = checkUrl(url);
  for (let i = 0; i < 6; i++) {
    o.see?.(u); const agent = await agentFor(u, o.lookup ?? lookup).catch((e: unknown) => { throw plain(e, u.hostname); }); const r = await new Promise<http.IncomingMessage>((ok, no) => { const q = (u.protocol === 'https:' ? https : http).get(u, { lookup: o.lookup ?? lookup, signal: o.signal, agent, headers: { 'user-agent': UA, accept: '*/*', 'accept-encoding': 'identity', ...o.headers } }, ok); q.setTimeout(20_000, () => q.destroy(new Error('That site did not answer in time.'))); q.on('error', (e) => no(plain(e, u.hostname))); });
    const status = r.statusCode ?? 0, to = r.headers.location; if (![301, 302, 303, 307, 308].includes(status) || !to) { const n = Number(r.headers['content-length']); return { url: u.href, status, type: r.headers['content-type'] ?? '', ...(r.headers['content-length'] && Number.isSafeInteger(n) ? { length: n } : {}), body: r }; }
    r.on('error', () => {}); r.destroy(); const next = hop(to, u); if (u.protocol === 'https:' && next.protocol !== 'https:') throw new Error('That server sent me to an address without encryption, so I stopped.'); u = next;
  }
  throw new Error('That site keeps sending me to another address.');
}
/** Text of a page in its own character set. */
export function pageText(p: Page): string {
  const head = p.body.subarray(0, 2048).toString('latin1'), cs = /charset=["']?([\w-]+)/i.exec(p.type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? /^<\?xml[^>]+encoding=["']([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try { return new TextDecoder(cs).decode(p.body); } catch { return p.body.toString('utf8'); }
}

/** For the fixed public services Jarvis itself chose (weather, prices). Short memory so repeated questions are instant. */
const cache = new Map<string, { until: number; v: unknown }>();
export async function getJson<T>(url: string, o: { signal: AbortSignal; keepMs?: number; headers?: Record<string, string>; text?: boolean }): Promise<T> {
  const hit = cache.get(url); if (hit && hit.until > Date.now()) return hit.v as T;
  const host = new URL(url).hostname, words = (e: unknown): Error => (o.signal.aborted ? (e as Error) : new Error(netWords(e) ?? `${host} did not answer in the right way.`, { cause: e })); let r: Response; try { r = await fetch(url, { signal: AbortSignal.any([o.signal, AbortSignal.timeout(10_000)]), headers: { 'user-agent': 'JarvisPersonal/0.1', accept: '*/*', ...o.headers } }); } catch (e) { throw words(e); }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`${new URL(url).hostname} answered ${r.status}${r.status === 429 ? ' (too many questions for now)' : ''}`); }
  let v: unknown; try { v = await r.text(); if (/^\s*<(?:!doctype html|html)/i.test(v as string)) throw new Error('unexpected redirect: a page instead of the answer'); if (!o.text) v = JSON.parse(v as string); } catch (e) { throw words(e); }
  if (o.keepMs) { if (cache.size > 300) cache.delete(cache.keys().next().value!); cache.set(url, { until: Date.now() + o.keepMs, v }); }
  return v as T;
}
/** Runs the ways in order until one works. The error names them all. */
export async function firstThatWorks<T>(ways: [string, () => Promise<T>][], signal: AbortSignal, note?: (name: string, ok: boolean, why?: string) => void): Promise<{ from: string; value: T }> {
  const why: string[] = [];
  for (const [name, f] of ways) { if (signal.aborted) throw new Error('Stopped.'); try { const value = await f(); note?.(name, true); return { from: name, value }; } catch (e) { const m = e instanceof Error ? e.message : String(e); why.push(`${name}: ${m}`); note?.(name, false, m); } }
  const same = [...new Set(why.map((w) => w.slice(w.indexOf(': ') + 2)))]; if (same.length === 1 && why.length > 1 && /internet|network/.test(same[0]!)) throw new Error(same[0]);
  throw new Error(why.length ? `None of the sources answered. ${why.join('; ')}` : 'No source is set up.');
}
