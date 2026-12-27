/** A pretend picker on 127.0.0.1 that answers as llama-server does, on both roads. TESTS ONLY: `choose` says which option, and how sure. */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
export type Asked = { road: string; state: string; options: string[]; body: string; at: number };
export async function pretend(choose: (a: Asked) => { option: string; p: number } | 'silent' | 'broken' | 'strange', delayMs = 0): Promise<{ port: number; asked: Asked[]; close(): Promise<void> }> {
  const asked: Asked[] = [], s = http.createServer((q, r) => {
    if (q.url === '/health') { r.end('{"status":"ok"}'); return; }
    let body = ''; q.on('data', (d: Buffer) => { body += d; }); q.on('end', async () => {
      const j = JSON.parse(body) as any, jev = q.url === '/v1/systemone', options: string[] = jev ? Object.keys(j.questions.pick.criteria) : (j.messages[0].content as string).split('\n\n').at(-1)!.split('\n').map((l) => l.replace(/^\w: /, '')), a: Asked = { road: q.url!, state: jev ? j.state : j.messages.at(-1).content, options, body, at: performance.now() }; asked.push(a);
      const c = choose(a); if (delayMs) await new Promise((ok) => setTimeout(ok, delayMs)); if (c === 'silent') return; if (c === 'broken') { r.writeHead(500).end('{'); return; } if (c === 'strange') { r.end(JSON.stringify({ answers: { pick: { choice: 'delete everything', probabilities: { 'delete everything': 1 } } }, choices: [{ message: { content: 'rm -rf' } }] })); return; }
      const at = options.indexOf(c.option), rest = (1 - c.p) / Math.max(1, options.length - 1), p = options.map((_, i) => (i === at ? c.p : rest)); if (at < 0) throw new Error(`"${c.option}" is not on offer: ${options.join(' | ')}`);
      r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(jev ? { answers: { pick: { type: 'choice', choice: c.option, probabilities: Object.fromEntries(options.map((o, i) => [o, p[i]])) } } } : { choices: [{ logprobs: { content: [{ top_logprobs: p.map((v, i) => ({ token: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'[i], logprob: Math.log(v) })) }] } }] }));
    });
  }); await new Promise<void>((ok) => { s.listen(0, '127.0.0.1', ok); }); return { port: (s.address() as AddressInfo).port, asked, close: () => new Promise((ok) => { s.closeAllConnections(); s.close(() => ok()); }) };
}
