import { createRequire } from 'node:module'; import { Ledger } from '../src/ledger.ts'; import { FakeOwner } from '../src/x11.ts';
const req = createRequire(import.meta.url), { uIOhook } = req('uiohook-napi'), robot = req('robotjs'); robot.setMouseDelay(0); const S = (n: number) => new Promise(r => setTimeout(r, n));
const L = new Ledger(); let seen = 0, alarms = 0, at = 0; uIOhook.on('mousemove', (e: any) => { seen++; if (L.isOwner('move', e.x, e.y)) { alarms++; at ||= performance.now(); } }); uIOhook.start(); await S(300); const o = new FakeOwner();
let n = 0, run = true; const mover = (async () => { while (run) { const x = 700 + (n * 7) % 400, y = 400 + (n * 3) % 300; L.expect('move', x, y); robot.moveMouse(x, y); n++; await S(3); } })();
await S(4000); console.log(`own moves ${n}, seen by hook ${seen}, false alarms ${alarms}`);
for (const d of [1, 3, 10]) { let hit = 0; const lat: number[] = []; for (let i = 0; i < 40; i++) { at = 0; const t = performance.now(); o.nudge(d, 0); await S(40); if (at) { hit++; lat.push(at - t); } } lat.sort((a, b) => a - b); console.log(`owner nudge ${d}px while hands move: caught ${hit}/40, p50 ${lat[lat.length >> 1]?.toFixed(1)} ms`); }
run = false; await mover; process.kill(process.pid, 'SIGKILL');
