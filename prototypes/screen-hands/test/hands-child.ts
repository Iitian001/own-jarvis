// A hands process under test. Runs one endless job given in argv and reports what it is doing.
import { Hands, Halted } from '../src/hands.ts';
const h = new Hands(), job = process.argv[2]; let n = 0;
await h.guard.start(); h.gate.start();
h.gate.on('state', (st, why) => process.send!({ type: st, why, n, at: Date.now() }));
process.on('message', (m: any) => { if (m.type === 'resume') h.gate.resume(); if (m.type === 'n') process.send!({ type: 'n', n, state: h.gate.state, why: h.gate.reason }); });
process.on('disconnect', () => { h.gate.stop('app gone'); process.exit(); });
process.send!({ type: 'up', guard: h.guard.pid });
if (job === 'freeze') { const { default: k } = await import('koffi'); h.gate.check(); const r = (await import('node:module')).createRequire(import.meta.url)('robotjs'); r.moveMouse(900, 600); r.mouseToggle('down'); r.keyToggle('shift', 'down'); while (true) n++; } // hung, holding button + shift
for (;;) { try {
  if (job === 'move') { await h.move(800 + (n % 200), 500 + (n % 100)); n++; await new Promise(r => setTimeout(r, 2)); }
  if (job === 'type') { await h.type('abc '); n += 4; }
  if (job === 'drag') { await h.drag({ x: 800, y: 700 }, { x: 1300, y: 800 }, 400, 3); n++; }
} catch (e) { if (!(e instanceof Halted)) throw e; await new Promise(r => setTimeout(r, 2)); } }
