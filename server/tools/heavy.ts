import { Worker } from 'node:worker_threads';

export type CalEvent = { start: number; end: number; allDay: boolean; title: string; where: string; notes: string };
type Jobs = {
  page: [{ html: string; url: string }, { title: string; text: string; author: string; published: string }];
  pick: [{ html: string; selector: string }, string | null];
  pdf: [{ data: Uint8Array; pages?: number }, { pages: number; text: string }];
  office: [{ data: Uint8Array }, { text: string }];
  ics: [{ text: string; from: number; to: number; tz: string; max?: number }, CalEvent[]];
};
type Waiting = { ok(v: unknown): void; no(e: Error): void };

/** One warm thread for parsing outside files. When a job takes too long or is stopped, the thread is ended and a new one starts. */
export class Heavy {
  private w?: Worker; private n = 0; private waiting = new Map<number, Waiting>(); private closed = false; private queue: Promise<unknown> = Promise.resolve();
  private worker(): Worker {
    if (this.w) return this.w;
    const w = new Worker(new URL('./heavy-worker.mjs', import.meta.url), { execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 512 }, stdout: true, stderr: true });
    const drop = (why: string) => { if (this.w !== w) return; this.w = undefined; for (const [k, x] of this.waiting) { this.waiting.delete(k); x.no(new Error(why)); } };
    w.on('message', (m: { id: number; ok: boolean; value?: unknown; error?: string }) => { const x = this.waiting.get(m.id); this.waiting.delete(m.id); if (!this.waiting.size) w.unref(); if (m.ok) x?.ok(m.value); else x?.no(new Error(m.error)); });
    w.on('error', (e) => drop(`Could not read it: ${e.message}`)); w.on('exit', () => drop('Reading was stopped.')); w.stdout.resume(); w.stderr.resume(); w.unref(); this.w = w; return w;
  }
  /** One at a time, so ending the thread never kills somebody else's work. */
  run<K extends keyof Jobs>(job: K, args: Jobs[K][0], signal: AbortSignal, ms = 15_000): Promise<Jobs[K][1]> {
    const go = async () => {
      if (this.closed || signal.aborted) throw new Error('Stopped.');
      const w = this.worker(), id = ++this.n; w.ref(); let kill = () => {}, timer: NodeJS.Timeout | undefined;
      try { return await new Promise<Jobs[K][1]>((ok, no) => { this.waiting.set(id, { ok: ok as (v: unknown) => void, no }); kill = () => { this.waiting.delete(id); if (this.w === w) this.w = undefined; void w.terminate(); no(new Error(signal.aborted ? 'Stopped.' : 'That file or page took too long to read.')); }; timer = setTimeout(kill, ms); signal.addEventListener('abort', kill, { once: true }); w.postMessage({ id, job, args }); }); }
      finally { clearTimeout(timer); signal.removeEventListener('abort', kill); }
    };
    const p = this.queue.then(go, go); this.queue = p.catch(() => {}); return p;
  }
  async close(): Promise<void> { this.closed = true; await this.w?.terminate(); }
}
