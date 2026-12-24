// Runs inside the hands process: starts the guard, obeys it, and refuses to work without it.
import { fork, type ChildProcess } from 'node:child_process';
import type { Gate } from './gate.ts';
export class GuardLink {
  proc!: ChildProcess; pid = 0; private beat = 0; private gate: Gate; private staleMs: number;
  constructor(gate: Gate, staleMs = 500) { this.gate = gate; this.staleMs = staleMs; }
  async start() { this.proc = fork(new URL('./guard.ts', import.meta.url).pathname, [String(process.pid)]); this.pid = this.proc.pid!;
    this.proc.on('exit', () => { this.beat = -Infinity; this.gate.stop('safety watcher is gone'); });
    await new Promise<void>((ok, no) => { const t = setTimeout(() => no(new Error('safety watcher did not start')), 5000);
      this.proc.on('message', (m: any) => { this.beat = performance.now();
        if (m.type === 'ready') { clearTimeout(t); ok(); }
        if (m.type === 'pause') this.gate.pause(m.why);
        if (m.type === 'stop') { this.gate.stop(m.why); this.proc.send({ type: 'ack-stop' }); } }); });
    this.gate.guardOk = async () => { if (performance.now() - this.beat < this.staleMs) return true; await new Promise(r => setTimeout(r, 120)); return performance.now() - this.beat < this.staleMs; }; }
}
