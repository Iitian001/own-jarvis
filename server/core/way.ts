/**
 * A network that lets nothing out except through its proxy (many schools and offices). scripts/start.mjs reads what Windows has under Settings, Network, Proxy, and starts the server with it:
 * Node's own fetch then uses it by itself. Our own guarded connections ask here. Nothing on this laptop or in the home network ever goes through a proxy, and certificates are checked as always.
 */
import { isIP } from 'node:net';

let url = '', no: string[] = [];
/** Once at the start. The names are taken out of the environment again, so that programs Jarvis opens do not keep the proxy of a network the laptop has left. */
export function takeWay(env: NodeJS.ProcessEnv = process.env): void {
  url = env.JARVIS_PROXY ?? ''; no = (env.JARVIS_NO_PROXY ?? '').split(',').map((x) => x.trim().toLowerCase().replace(/^\*?\./, '')).filter(Boolean);
  if (url) for (const k of ['HTTPS_PROXY', 'HTTP_PROXY']) delete env[k]; /* NO_PROXY stays: Node reads it again for every request, and without it this laptop itself would be asked for through the proxy */ for (const k of ['JARVIS_PROXY', 'JARVIS_NO_PROXY', 'NODE_USE_ENV_PROXY']) delete env[k];
}
/** For an https.Agent of our own: { proxyEnv } when this public address has to go through the proxy, else nothing. */
export function wayTo(u: URL): { proxyEnv?: Record<string, string> } {
  const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase(); if (!url || isIP(h) || h === 'localhost' || !h.includes('.') || no.some((x) => x === '*' || h === x || h.endsWith('.' + x))) return {}; return { proxyEnv: { HTTPS_PROXY: url, HTTP_PROXY: url } };
}
