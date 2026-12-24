/**
 * Continuous capture. One ffmpeg process grabs the display and writes two streams:
 *   pipe:1  small gray frames (change / settle detection, never leaves the machine)
 *   pipe:3  JPEG frames, newest kept in memory, so "take a screenshot" costs nothing at decision time
 */
import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
export const GW = 320, GH = 180;
export type Frame = { jpeg: Buffer; t: number; seq: number };
export type Gray = { px: Buffer; t: number; diff: number; seq: number };
export class Eyes extends EventEmitter {
  private p!: ChildProcess; latest?: Frame; gray?: Gray; private seq = 0; private closed = false; private gseq = 0; mask: [number, number, number, number][] = [];
  readonly size: [number, number]; readonly fps: number;
  constructor(size: [number, number], fps = 30) { super(); this.size = size; this.fps = fps; this.setMaxListeners(0); }
  async open(display: string, outW = 1280) {
    const [w, h] = this.size;
    const p = this.p = spawn("ffmpeg", ["-loglevel", "error", "-fflags", "nobuffer", "-probesize", "32", "-analyzeduration", "0", "-filter_threads", "1", "-filter_complex_threads", "1", "-f", "x11grab", "-framerate", String(this.fps), "-draw_mouse", "1", "-video_size", `${w}x${h}`, "-i", display,
      "-filter_complex", `[0:v]split=2[a][b];[a]scale=${GW}:${GH}:flags=fast_bilinear,format=gray[g];[b]scale=${outW}:-2:flags=fast_bilinear[j]`,
      "-map", "[g]", "-threads", "1", "-f", "rawvideo", "-flush_packets", "1", "pipe:1", "-map", "[j]", "-c:v", "mjpeg", "-threads", "1", "-q:v", "6", "-f", "image2pipe", "-flush_packets", "1", "pipe:3"], { stdio: ["ignore", "pipe", "inherit", "pipe"] });
    // Capture must never die quietly: a dead feed looks exactly like a still screen.
    p.on("exit", () => { if (this.closed) return; this.latest = undefined; this.emit("lost"); setTimeout(() => { if (!this.closed) void this.open(display, outW); }, 200); });
    let g = Buffer.alloc(0); const n = GW * GH;
    this.p.stdout!.on("data", (d: Buffer) => { g = Buffer.concat([g, d]); while (g.length >= n) { this.onGray(Buffer.from(g.subarray(0, n))); g = g.subarray(n); } });
    let j = Buffer.alloc(0); const EOI = Buffer.from([0xff, 0xd9]);
    (this.p.stdio[3] as any).on("data", (d: Buffer) => {
      j = Buffer.concat([j, d]); let i: number;
      while ((i = j.indexOf(EOI)) >= 0) { this.latest = { jpeg: Buffer.from(j.subarray(0, i + 2)), t: performance.now(), seq: ++this.seq }; j = j.subarray(i + 2); this.emit("frame", this.latest); }
    });
    await new Promise<void>((r) => { const f = () => { if (this.latest && this.gray) { this.off("gray", f); r(); } }; this.on("gray", f); });
    return this;
  }
  /** Overlay and pointer areas are ignored so our own graphics never count as "the screen changed". */
  private onGray(px: Buffer) {
    const prev = this.gray?.px; let changed = 0;
    if (prev) {
      const sx = this.size[0] / GW, sy = this.size[1] / GH;
      const m = this.mask.map(([x, y, w, h]) => [x / sx - 1, y / sy - 1, (x + w) / sx + 1, (y + h) / sy + 1]);
      for (let i = 0; i < px.length; i++) if (Math.abs(px[i] - prev[i]) > 12) {
        const x = i % GW, y = (i / GW) | 0;
        if (!m.some((r) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3])) changed++;
      }
    }
    this.gray = { px, t: performance.now(), diff: changed, seq: ++this.gseq }; this.emit("gray", this.gray);
  }
  /** Resolves when `quiet` consecutive frames show no change (or after `max` ms). */
  settle(quiet = 2, max = 1500, signal?: AbortSignal): Promise<{ ms: number; settled: boolean }> {
    const t0 = performance.now(); let still = 0;
    return new Promise((res) => {
      const end = (settled: boolean) => { clearTimeout(to); this.off("gray", f); signal?.removeEventListener("abort", ab); res({ ms: performance.now() - t0, settled }); };
      const f = (g: Gray) => { if (g.t - t0 < 60) return; /* frames arriving earlier were painted before the action: measured delay is ~40 ms */ still = this.latest && g.diff <= 2 ? still + 1 : 0; if (still >= quiet) end(true); };
      const ab = () => end(false), to = setTimeout(() => end(false), max);
      signal?.addEventListener("abort", ab); this.on("gray", f);
    });
  }
  close() { this.closed = true; this.p.kill("SIGTERM"); }
}
