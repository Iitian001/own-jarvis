/** Responses client for speed: a small pool of already-open WebSockets, or HTTP with keep-alive.
 *  No cancel message is documented for WebSocket mode, so throwing a guess away closes that socket and the pool opens a new one. */
import WebSocket from "ws";
export type Ask = { lines: AsyncIterable<string>; cancel(): void };
export type Net = { /** Extra time to open a connection, ms (TCP + TLS + upgrade round trips). */ connect: number };
/** Turns text deltas into complete lines as they arrive. */
class LineQ implements AsyncIterable<string> {
  private q: string[] = []; private wake?: () => void; private end = false; private err?: Error; private buf = "";
  push(d: string) { this.buf += d; let i; while ((i = this.buf.indexOf("\n")) >= 0) { const l = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1); if (l) this.q.push(l); } this.wake?.(); }
  /** An unfinished last line is only released when the reply completed properly. */
  close(err?: Error) { if (this.end) return; if (!err && this.buf.trim()) this.q.push(this.buf.trim()); this.end = true; this.err = err; this.wake?.(); }
  async *[Symbol.asyncIterator]() { for (let i = 0; ;) { while (i < this.q.length) yield this.q[i++]; if (this.end) { if (this.err) throw this.err; return; } await new Promise<void>(r => this.wake = r); } }
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export class Brain {
  private idle: Promise<WebSocket>[] = []; calls = 0; closed = false; port: number; net: Net; pool: number; warm: boolean; prefix: string;
  constructor(port: number, o: { net?: Net; pool?: number; warm?: boolean; prefix?: string } = {}) { this.port = port; this.net = o.net ?? { connect: 0 }; this.pool = o.pool ?? 2; this.warm = o.warm ?? true; this.prefix = o.prefix ?? "RULES"; if (this.warm) this.fill(); }
  private open() { return sleep(this.net.connect).then(() => new Promise<WebSocket>((ok, no) => { const w = new WebSocket(`ws://127.0.0.1:${this.port}/v1/responses`); w.once("open", () => { w.send(JSON.stringify({ type: "response.create", generate: false, model: "luna-none", store: false, input: [{ role: "developer", content: this.prefix }] })); w.once("message", () => ok(w)); }); w.once("error", no); })); }
  private fill() { while (!this.closed && this.idle.length < this.pool) { const p = this.open(); p.catch(() => { }); this.idle.push(p); } }
  async ready() { await Promise.all(this.idle); }
  /** A pooled socket may have died while waiting (the service closes long-lived ones), so check before use. */
  private take(): Promise<WebSocket> { const p = this.warm ? this.idle.shift() : undefined; return p ? p.then(w => w.readyState === WebSocket.OPEN ? w : this.open(), () => this.open()) : this.open(); }
  ask(model: string, text: string): Ask {
    this.calls++; const out = new LineQ(), sock = this.take(); if (this.warm) this.fill(); let dead = false, over = false;
    sock.then(w => {
      if (dead) { w.terminate(); return; } const onClose = () => out.close(new Error("connection closed"));
      const on = (m: WebSocket.RawData) => { const e = JSON.parse(m.toString()); if (e.type === "response.output_text.delta") out.push(e.delta); else if (e.type === "response.completed") { over = true; w.off("message", on); w.off("close", onClose); out.close(); if (this.warm && !this.closed && this.idle.length <= this.pool) this.idle.unshift(Promise.resolve(w)); else w.close(); } else if (/failed|incomplete|error/.test(e.type)) out.close(new Error(e.type)); };
      w.on("message", on); w.on("close", onClose); w.send(JSON.stringify({ type: "response.create", model, store: false, input: [{ role: "user", content: text }] }));
    }, e => out.close(e));
    return { lines: out, cancel: () => { if (over) return; dead = true; out.close(new Error("cancelled")); sock.then(w => w.terminate()).catch(() => { }); } };
  }
  close() { this.closed = true; for (const p of this.idle) p.then(w => w.terminate()).catch(() => { }); }
}
