/** TESTS ONLY: a bad connection in front of a good server on this computer. */
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** ok; portal: a hotel or college page wants a sign-in first (302, then HTML); page: HTML instead of the answer; blocked: a filter says no with a page (403); before: cut before the server got anything; after: the server got it, the answer is lost; silent: nothing ever comes */
export type Way = 'ok' | 'portal' | 'page' | 'blocked' | 'before' | 'after' | 'silent' | { cutAt: number } | { silentAt: number } | { drip: number };
export async function badLine(to: string): Promise<{ url: string; way: Way; /** only for these paths */ only?: RegExp; /** how often, then it is good again */ times: number; asked: string[]; close(): void }> {
  const far = new URL(to), line = { url: '', way: 'ok' as Way, only: undefined as RegExp | undefined, times: Infinity, asked: [] as string[], close: () => { server.closeAllConnections(); server.close(); } };
  const server = http.createServer((q, s) => {
    line.asked.push(q.url!); const hit = line.way !== 'ok' && line.times > 0 && (!line.only || line.only.test(q.url!)), way = hit ? line.way : 'ok'; if (hit) line.times--; s.on('error', () => {}); q.on('error', () => {}); const html = '<html><body>Welcome to the network. Please sign in.</body></html>';
    if (way === 'silent') return; if (way === 'before') { q.socket.destroy(); return; } if (way === 'portal') { if (q.url === '/welcome') s.writeHead(200, { 'content-type': 'text/html' }).end(html); else s.writeHead(302, { location: `${line.url}/welcome` }).end(); return; } if (way === 'page' || way === 'blocked') { s.writeHead(way === 'page' ? 200 : 403, { 'content-type': 'text/html' }).end(html); return; }
    const p = http.request({ host: far.hostname, port: far.port, path: q.url, method: q.method, headers: { ...q.headers, host: far.host } }, (r) => {
      if (way === 'after') { r.resume(); r.once('end', () => q.socket.destroy()); return; } s.writeHead(r.statusCode!, r.headers); if (way === 'ok') { r.pipe(s); return; } let n = 0; const all: Buffer[] = [];
      r.on('data', (d: Buffer) => { if ('drip' in way) { all.push(d); return; } const max = 'cutAt' in way ? way.cutAt : way.silentAt; if (n >= max) return; const part = d.subarray(0, max - n); n += part.length; s.write(part, () => { if (n >= max && 'cutAt' in way) q.socket.destroy(); }); });
      r.on('end', () => { if ('drip' in way) { const b = Buffer.concat(all); let i = 0; const t = setInterval(() => { s.write(b.subarray(i, (i += way.drip))); if (i >= b.length) { clearInterval(t); s.end(); } }, 20); } else if (n < ('cutAt' in way ? way.cutAt : way.silentAt)) s.end(); });
    }); p.on('error', () => q.socket.destroy()); q.pipe(p);
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); line.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; return line;
}
