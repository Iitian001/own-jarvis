/** Thin typed client for py/hands.py. Replace with the native macOS/Windows hands; the brain only needs this interface. */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
export type Rect = { x: number; y: number; w: number; h: number };
export class Hands {
  private p!: ChildProcessWithoutNullStreams; private n = 0; private wait = new Map<number, (r: any) => void>(); err = ""; /** when the last mouse or key input finished */ lastInput = 0;
  static async open(display: string) {
    const h = new Hands();
    h.p = spawn("python3", [new URL("../py/hands.py", import.meta.url).pathname], { env: { ...process.env, DISPLAY: display } });
    h.p.stderr.on("data", (d) => { h.err += d; });
    createInterface({ input: h.p.stdout }).on("line", (l) => { const r = JSON.parse(l); if (r.in) h.lastInput = performance.now(); h.wait.get(r.id)?.(r); h.wait.delete(r.id); });
    h.p.on("exit", () => { for (const f of h.wait.values()) f({ ok: false, error: "hands exited " + h.err }); h.wait.clear(); });
    await h.do("ping"); return h;
  }
  do(op: string, a: object = {}): Promise<any> {
    const id = ++this.n; return new Promise((r) => { this.wait.set(id, r); this.p.stdin.write(JSON.stringify({ id, op, ...a }) + "\n"); });
  }
  close() { this.p.stdin.end(); }
}
