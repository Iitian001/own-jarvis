// Does fast typing arrive intact, and how long from action until the redrawn pixels are ready to send?
import { Hands } from '../src/hands.ts'; import * as ax from '../src/atspi.ts';
const h = new Hands(); await h.guard.start(); h.gate.start(); const S = (n: number) => new Promise(r => setTimeout(r, n)); await h.activate(/Demo Notes/); await S(100);
const med = (a: number[]) => { a.sort((x, y) => x - y); return `p50 ${a[a.length >> 1]!.toFixed(1)} p95 ${a[Math.floor(a.length * .95)]!.toFixed(1)}`; };
const P = 'The quick brown Fox, 42 jumps! (ok) a@b.co é ü 你好 '; let good = 0, goodF = 0; const T: number[] = [], C: number[] = [], sz: number[] = [];
for (let i = 0; i < 20; i++) { const L = h.look(), body = L.nodes.find(n => n.name === 'Body')!; await h.fill(body, '', L.epoch); await h.click(body.rect.x + 50, body.rect.y + 30); await S(60); const t = performance.now(); await h.type(P); T.push(performance.now() - t); await S(150); const v = h.look().nodes.find(n => n.name === 'Body')!.value; if (v === P) good++; else if (i < 3) console.log('GOT', JSON.stringify(v));
  await h.fill(body, P, h.gate.epoch); await S(40); if (h.look().nodes.find(n => n.name === 'Body')!.value === P) goodF++; }
console.log(`typed ${P.length} chars, intact ${good}/20, ${med(T)} ms; field fill intact ${goodF}/20`);
for (let i = 0; i < 60; i++) { await S(60); h.cap.damage(); const t = performance.now(); await h.type('x'); let c = null; while (!(c = await h.changed()) && performance.now() - t < 500) await S(1); C.push(performance.now() - t); if (c) sz.push(c.jpeg.length); } console.log('key press -> changed picture ready', med(C), 'ms, bytes', sz.sort((a, b) => a - b)[sz.length >> 1], 'n', sz.length);
process.kill(process.pid, 'SIGTERM');
