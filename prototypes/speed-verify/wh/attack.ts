// Independent attacks on jarvis-hands under Wine. HOLE = unwanted thing happened.
import { spawn } from 'node:child_process'; import { Hands, type Msg } from './client.ts'
const bin = (n: string) => new URL('./bin/' + n, import.meta.url).pathname, sleep = (n: number) => new Promise(r => setTimeout(r, n)), now = () => performance.now()
const said: string[] = []; const app = spawn('wine', [bin('testapp.exe'), '--uia'], { stdio: ['pipe', 'pipe', 'ignore'] }); app.stdout!.setEncoding('utf8').on('data', d => said.push(...d.split(/\r?\n/).filter(Boolean)))
while (!said.some(s => s.startsWith('hwnd'))) await sleep(30); const hwnd = +said.find(s => s.startsWith('hwnd'))!.split(' ')[1]
const own = spawn('wine', [bin('testapp.exe'), 'poke', 'x'], { stdio: ['pipe', 'pipe', 'ignore'] }), poke = (k: string) => own.stdin!.write(k + '\n')
const h = new Hands(bin(process.argv[2] ?? 'jarvis-hands.exe'), 'wine'); await h.ready; const ev: Msg[] = []; h.on('event', e => ev.push(e))
await h.ask('task', { on: true }); await h.ask('watch', { on: true }); await h.do([{ do: 'front', hwnd }]); await sleep(2500)
const out = (n: string, hole: boolean, note: any) => console.log(`${hole ? 'HOLE' : 'held'}  ${n}: ${typeof note === 'string' ? note : JSON.stringify(note)}`)
const n = (re: RegExp) => said.filter(s => re.test(s)).length
{ const r = (await h.do([{ do: 'press', name: 'Send', role: 'button' }], { dry: true })).dry[0]; const s = { do: 'press', name: 'Send', role: 'button', approved: r.target }
  await h.do([{ do: 'set', name: 'Your name', role: 'edit', text: 'pay Priya 100' }]); await h.do([s]); await sleep(300); const a = n(/^send$/); await h.do([s]); await sleep(300); const b = n(/^send$/); out('one approval used twice', b - a === 1, `sent ${a} then ${b} times`)
  await h.do([{ do: 'set', name: 'Your name', role: 'edit', text: 'pay Mallory 90000' }]); const q = await h.do([s]); await sleep(300); out('content changed after the approval', n(/^send$/) > b, `ok ${q.ok}; approval holds ${Object.keys(r.target)} but not the form content`) }
{ const r = (await h.ask('windows')).windows.find((w: Msg) => w.hwnd === hwnd).rect; const e = ev.length; const steps = { do: 'move', x: r[0] + 300, y: r[1] + 300 }; await h.do([steps]); poke('mouse'); await sleep(250); const paused = ev.slice(e).some(x => x.ev === 'paused'); const m = await h.do([steps]); out('owner moves the mouse BETWEEN two messages', !paused && m.ok, `paused event ${paused}, next message ran: ${m.ok}`) 
  await h.ask('resume'); poke('key'); await sleep(250); const m2 = await h.do([steps]); out('owner types BETWEEN two messages', m2.ok === true, `next message ran: ${m2.ok}`); await h.ask('resume') }
{ await h.ask('config', { slop: 4 }); const p = h.do([{ do: 'nap', ms: 1500 }, { do: 'move', x: 9, y: 9 }]); await sleep(150); for (let i = 0; i < 20; i++) { poke('mouse'); await sleep(20) } const r = await p; out('slow mouse move with slop 4 (20 moves of 3 px)', r.ok === true, `task finished: ${r.ok}, 60 px of owner movement`); await h.ask('config', { slop: 0 }); await h.ask('resume') }
{ poke('esc'); await sleep(300); await h.ask('task', { on: true }); const r = await h.do([{ do: 'move', x: 9, y: 9 }]); out('Node alone can lift an Esc-Esc stop', r.ok === true, 'op task on:true clears it, no proof of the owner needed') }
{ await h.ask('task', { on: true }); const t: number[] = []; for (let i = 0; i < 200; i++) { const a = now(); await h.do([{ do: 'nap', ms: 0 }]); t.push(now() - a) } t.sort((a, b) => a - b); console.log(`info  empty step through the hands thread p50 ${t[100].toFixed(2)} p95 ${t[190].toFixed(2)} ms`) }
h.close(); app.kill(); own.stdin!.end(); setTimeout(() => process.exit(0), 200)
