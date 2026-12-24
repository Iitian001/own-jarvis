// Independent watchdog process. Shares nothing with the hands but a pipe, so it still works when they are frozen.
// Started by the hands (guard-link.ts); a pipe joins the two and nothing else.
//   real mouse/keyboard use  -> tell hands to pause
//   Esc Esc                  -> tell hands to stop; if they do not answer in ACK_MS, kill them
//   Ctrl+Alt+Shift+Esc, 'kill' message, SIGUSR2 -> kill at once
// After any kill it lets go of every held button and key. If this process dies or freezes, the hands stop themselves.
import { RawInputWatch, syntheticIds, releaseAll, keycode } from './x11.ts';
import { DoubleEsc } from './gate.ts';
const ACK_MS = Number(process.env.ACK_MS ?? 150), pid = Number(process.argv[2]), send = (m: any) => { try { process.send?.(m); } catch {} };
const synth = syntheticIds(), esc = new DoubleEsc(), ESC = keycode(0xff1b);
const mods = { ctrl: [keycode(0xffe3), keycode(0xffe4)], alt: [keycode(0xffe9), keycode(0xffea)], shift: [keycode(0xffe1), keycode(0xffe2)] }, held = new Set<number>();
let ackTimer: NodeJS.Timeout | undefined, killed = false, lastPause = 0;
function kill(why: string, t = performance.now()) { if (killed) return; killed = true; clearTimeout(ackTimer);
  try { process.kill(pid, 'SIGKILL'); } catch {}
  const killMs = performance.now() - t, released = releaseAll(); console.log(JSON.stringify({ type: 'killed', why, killMs, totalMs: performance.now() - t, released })); }
new RawInputWatch(e => {
  if (synth.has(e.source)) return; // our own hands
  const at = Date.now();
  if (e.kind === 'keydown') held.add(e.detail); if (e.kind === 'keyup') held.delete(e.detail);
  if (e.detail === ESC && (e.kind === 'keydown' || e.kind === 'keyup')) {
    if (e.kind === 'keydown' && Object.values(mods).every(m => m.some(c => held.has(c)))) return kill('kill keys', e.t);
    if (esc.key(e.kind === 'keydown', e.t)) { send({ type: 'stop', why: 'Esc twice', at }); ackTimer = setTimeout(() => kill('no answer to stop'), ACK_MS); return; }
  } else if (e.kind === 'keydown' || e.kind === 'press') esc.other();
  if (e.kind === 'keyup' || e.kind === 'release') return;
  if (at - lastPause > 50) { lastPause = at; send({ type: 'pause', why: e.kind === 'move' ? 'you moved the mouse' : e.kind === 'press' ? 'you clicked or scrolled' : 'you pressed a key', at }); }
});
process.on('message', (m: any) => { if (m.type === 'ack-stop') clearTimeout(ackTimer); if (m.type === 'kill') kill('stop button'); });
process.on('SIGUSR2', () => kill('kill command')); process.on('disconnect', () => { kill('hands gone'); process.exit(); });
send({ type: 'ready' }); setInterval(() => send({ type: 'beat' }), 100);
