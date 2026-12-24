// Node side of jarvis-hands: starts the helper once, matches answers to questions, restarts it if it dies.
import { spawn, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'

export type Msg = Record<string, any>
export class Hands extends EventEmitter {
  private p?: ChildProcess; private n = 0; private buf = ''; private open = new Map<number, (m: Msg) => void>(); private closed = false
  ready!: Promise<Msg>
  private exe: string; private wrap?: string
  /** wrap is only for tests under Wine. */
  constructor(exe: string, wrap?: string) { super(); this.exe = exe; this.wrap = wrap; this.start(false) }
  private start(again: boolean) {
    const args = again ? ['--recover'] : []
    const p = this.p = this.wrap ? spawn(this.wrap, [this.exe, ...args], { stdio: ['pipe', 'pipe', 'ignore'] }) : spawn(this.exe, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    this.ready = new Promise((ok, no) => { this.once('ready', ok); p.once('error', no); p.once('exit', c => no(new Error(`helper left (${c})`))) }); this.ready.catch(() => {})
    p.stdin!.on('error', () => {}); p.stdout!.setEncoding('utf8').on('data', (d: string) => { this.buf += d; let i; while ((i = this.buf.indexOf('\n')) >= 0) { const l = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); this.line(l) } })
    p.once('exit', () => { for (const f of this.open.values()) f({ err: 'helper_gone' }); this.open.clear(); this.buf = ''; if (!this.closed) { this.emit('gone'); setTimeout(() => this.start(true), 50) } })
  }
  private line(l: string) { const m = JSON.parse(l); if (m.ev) { this.emit('event', m); this.emit(m.ev === 'error' ? 'fault' : m.ev, m) } else { const f = this.open.get(m.id); this.open.delete(m.id); f?.(m) } }
  ask(op: string, m: Msg = {}, ms = 30000): Promise<Msg> {
    const id = ++this.n
    return new Promise(ok => { const t = setTimeout(() => { this.open.delete(id); ok({ err: 'timeout' }) }, ms); this.open.set(id, m => { clearTimeout(t); ok(m) }); this.p!.stdin!.write(JSON.stringify({ ...m, id, op }) + '\n') })
  }
  task = 0; newTask() { return this.ask('task', { on: true, task: ++this.task }) }
  do(steps: Msg[], m: Msg = {}) { return this.ask('do', { steps, task: this.task, ...m }) }
  close() { this.closed = true; this.p?.stdin?.end() }
}
