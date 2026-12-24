// Guarded outbound HTTP for owner-entered base URLs.
import dns from 'node:dns'; import ipaddr from 'ipaddr.js'; import { Agent, fetch as ufetch } from 'undici';
export type NetClass = 'public' | 'loopback' | 'lan';
export class BlockedAddress extends Error { name = 'BlockedAddress'; }
export function classify(ip: string): NetClass | 'forbidden' {
  let a = ipaddr.process(ip.replace(/^\[|\]$/g, '')); const r = a.range(); // process() unwraps ::ffff:1.2.3.4
  if (r === 'loopback') return 'loopback'; if (r === 'unicast') return 'public';
  if (r === 'private' || r === 'uniqueLocal' || r === 'carrierGradeNat') return ip === 'fd00:ec2::254' || ip === '100.100.100.200' ? 'forbidden' : 'lan'; // CGNAT = Tailscale
  return 'forbidden'; // linkLocal (169.254.169.254), unspecified, multicast, reserved, 6to4, teredo, nat64...
}
export function parseBase(input: string): URL {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input.trim()) && !/^https?:/i.test(input.trim())) throw new Error('Only http and https addresses are allowed');
  const u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : (/^(localhost|127\.|\[::1\])/i.test(input.trim()) ? 'http://' : 'https://') + input.trim());
  if (u.username || u.password) throw new Error('Put the key in the key box, not in the URL'); if (u.search || u.hash) throw new Error('Base URL must not contain ? or #');
  u.pathname = u.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|responses|messages|models)$/, ''); return u;
}
export async function resolveClass(u: URL): Promise<NetClass> {
  const h = u.hostname.replace(/^\[|\]$/g, ''); const ips = ipaddr.isValid(h) ? [h] : (await dns.promises.lookup(h, { all: true })).map(x => x.address);
  const cs = new Set(ips.map(classify)); if (cs.has('forbidden')) throw new BlockedAddress(`${h} points at a blocked address`); if (cs.size !== 1) throw new BlockedAddress(`${h} resolves to a mix of public and private addresses`);
  const c = [...cs][0] as NetClass; if (c === 'public' && u.protocol !== 'https:') throw new BlockedAddress('Internet addresses must use https'); return c;
}
/** fetch pinned to one origin + one network class. Checked again at connect time, so DNS rebinding cannot move it. */
export function pinnedFetch(base: URL, cls: NetClass): typeof fetch {
  const ok = (ip: string) => { if (classify(ip) !== cls) throw new BlockedAddress(`${base.hostname} now resolves to ${ip}, which is not ${cls}`); };
  const dispatcher = new Agent({ headersTimeout: 600_000, bodyTimeout: 600_000, connect: { timeout: 10_000, lookup: ((host: string, o: any, cb: any) => dns.lookup(host, { ...o, all: true }, (e: any, as: any) => { if (e) return cb(e); try { as.forEach((a: any) => ok(a.address)); } catch (x) { return cb(x); } o.all ? cb(null, as) : cb(null, as[0].address, as[0].family); })) as any } });
  return (async (input: any, init: any = {}) => {
    const u = new URL(typeof input === 'string' || input instanceof URL ? input : input.url); if (u.origin !== base.origin) throw new BlockedAddress(`refused ${u.origin}: provider is pinned to ${base.origin}`);
    const h = u.hostname.replace(/^\[|\]$/g, ''); if (ipaddr.isValid(h)) ok(h); // literals skip lookup()
    const r = await ufetch(u, { ...init, redirect: 'manual', dispatcher } as any); if (r.status >= 300 && r.status < 400) { await r.body?.cancel(); throw new BlockedAddress(`server tried to redirect to ${r.headers.get('location')}; enter the final address instead`); } return r as any;
  }) as any;
}
