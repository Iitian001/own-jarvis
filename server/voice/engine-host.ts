import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import type { ChildReply, ChildRequest } from './engine-child.ts';
import { cached, type Stt, type SttId, type Tts, type TtsId } from './engines.ts';

type Wait = { ok(r: Extract<ChildReply, { ok: true }>): void; no(e: Error): void };
type Want = ChildRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

/** One loaded pair of engines. If its process dies it is started again on the next request, at most 3 times in 5 minutes. */
export class EngineHost {
  readonly sttId: SttId; readonly ttsId: TtsId; readonly stt: Stt; readonly tts: Tts;
  private dirs: (id: SttId | TtsId) => string; private child?: ChildProcess; private up?: Promise<void>; private waiting = new Map<number, Wait>(); private n = 0; private closed = false; private crashes: number[] = []; private lastErr = '';
  constructor(sttId: SttId, ttsId: TtsId, dirs: (id: SttId | TtsId) => string) {
    this.sttId = sttId; this.ttsId = ttsId; this.dirs = dirs;
    this.stt = { id: sttId, transcribe: async (pcm) => {
      const once = async () => { await this.load(); return (await this.ask({ op: 'stt', pcm })).text ?? ''; };
      try { return await once(); } catch (e) { if (this.closed || this.child) throw e; return once(); } // its process died: the owner should not have to repeat the words
    } };
    this.tts = cached({ id: ttsId, speak: async (text, o, signal) => { signal?.throwIfAborted(); await this.load(); const r = await this.ask({ op: 'tts', text, ...o }, signal); return { samples: r.samples!, rate: r.rate! }; } });
  }
  load(): Promise<void> {
    if (this.closed) return Promise.reject(new Error('The voice engine is closed.'));
    this.up ??= this.start().catch((e: Error) => { this.up = undefined; this.child?.kill(); throw e; }); return this.up;
  }
  private async start(): Promise<void> {
    this.crashes = this.crashes.filter((t) => Date.now() - t < 300_000); if (this.crashes.length >= 3) throw new Error(`The voice engine keeps stopping. ${this.lastErr}`.trim());
    const args = process.execArgv.filter((a) => !/^--(test|inspect|watch)/.test(a));
    const c = (this.child = spawn(process.execPath, [...args, path.join(import.meta.dirname, 'engine-child.ts')], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], serialization: 'advanced', windowsHide: true, env: { ...process.env, NODE_TEST_CONTEXT: undefined } }));
    c.stderr!.on('data', (d: Buffer) => { const t = d.toString(); if (!/WARNING/.test(t)) this.lastErr = t.trim().slice(-400); });
    const gone = (why: string) => { if (this.child !== c) return; this.child = undefined; this.up = undefined; if (!this.closed) this.crashes.push(Date.now()); for (const w of this.waiting.values()) w.no(new Error(why)); this.waiting.clear(); };
    c.on('error', (e) => gone(e.message)); c.on('exit', (code) => gone(`The voice engine stopped (${code ?? 'killed'}). ${this.lastErr}`.trim()));
    await new Promise<void>((ok, no) => { this.waiting.set(0, { ok: () => ok(), no }); c.on('message', (m) => { const r = m as ChildReply, w = this.waiting.get(r.id); this.waiting.delete(r.id); if (r.ok) w?.ok(r); else w?.no(new Error(r.error)); }); });
    await Promise.all([this.ask({ op: 'load-stt', engine: this.sttId, dir: this.dirs(this.sttId) }), this.ask({ op: 'load-tts', engine: this.ttsId, dir: this.dirs(this.ttsId) })]);
  }
  private ask(m: Want, signal?: AbortSignal): Promise<Extract<ChildReply, { ok: true }>> {
    const id = ++this.n, c = this.child; if (!c?.connected) return Promise.reject(new Error('The voice engine is not running.'));
    return new Promise((ok, no) => {
      const stop = () => { if (this.waiting.delete(id)) { if (c.connected) c.send({ id, op: 'cancel' }); no(signal!.reason as Error); } }; signal?.addEventListener('abort', stop, { once: true });
      const end = <T>(f: (x: T) => void) => (x: T) => { signal?.removeEventListener('abort', stop); f(x); };
      this.waiting.set(id, { ok: end(ok), no: end(no) }); c.send({ ...m, id }, (e) => { if (e) { this.waiting.delete(id); no(e); } });
    });
  }
  /** Seconds of work per second of speech on this laptop. Lower is faster. */
  async measure(voice = 'jarvis'): Promise<number> {
    await this.load(); const t = performance.now(), a = await this.tts.speak('All systems are online, and your first meeting is at half past nine.', { voice, speed: 1 }); return (performance.now() - t) / 1000 / (a.samples.length / a.rate);
  }
  close(): void { this.closed = true; const c = this.child; this.child = undefined; for (const w of this.waiting.values()) w.no(new Error('closed')); this.waiting.clear(); c?.kill(); }
}
