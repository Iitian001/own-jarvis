import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Safety } from '../core/safety.ts';
import { killTree } from '../core/safety.ts';
import { ROOT } from '../core/config.ts';

export type SandboxOptions = {
  code: string; args: unknown; signal: AbortSignal;
  /** The only way out. Leave it out and every call fails. */
  onCall?(tool: string, args: unknown): Promise<unknown>;
  cpuMs?: number; wallMs?: number;
};
const CHILD = path.join(ROOT, 'server', 'skills', 'sandbox-child.mjs'), MB = 1024 * 1024;

/** Second wall around the sandbox process: it may only read its own program, and may not start processes, workers or native code. */
export const sandboxFlags = (): string[] => ['--max-old-space-size=128', '--permission', `--allow-fs-read=${path.join(ROOT, 'node_modules')}${path.sep}*`, /* the same folder at its real place: a version of Jarvis only has a link to it */ `--allow-fs-read=${fs.realpathSync(path.join(ROOT, 'node_modules'))}${path.sep}*`, `--allow-fs-read=${path.join(ROOT, 'package.json')}`, `--allow-fs-read=${path.dirname(CHILD)}${path.sep}*`];

/**
 * Two walls. Inside: QuickJS in WebAssembly, which has no files, network or process to reach.
 * Outside: a separate Node process with an empty environment and Node's permission mode (read only this code; no child processes, workers or native code),
 * and a hard kill, because a memory bomb can ignore QuickJS's own time limit.
 */
export function runSandboxed(track: Pick<Safety, 'track'>, o: SandboxOptions): Promise<unknown> {
  return new Promise((ok, no) => {
    if (o.signal.aborted) return no(new Error('Stopped.'));
    const flags = [...sandboxFlags(), CHILD];
    // Windows needs SystemRoot to start a process at all; nothing else is passed on.
    const env: NodeJS.ProcessEnv = process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {};
    const p = track.track(spawn(process.execPath, flags, { cwd: ROOT, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] }));
    let buf = '', err = '', total = 0, done = false, open = 0, timer: NodeJS.Timeout | undefined, left = o.wallMs ?? 15_000, from = Date.now();
    const end = (e?: Error, v?: unknown) => { if (done) return; done = true; clearTimeout(timer); o.signal.removeEventListener('abort', stop); killTree(p); if (e) no(e); else ok(v); };
    const stop = () => end(new Error('Stopped.'));
    // Waiting for a tool, or for the owner's OK, does not count as the skill's own time.
    const go = () => { from = Date.now(); timer = setTimeout(() => end(new Error('It ran too long.')), left); }, hold = () => { clearTimeout(timer); left = Math.max(500, left - (Date.now() - from)); };
    o.signal.addEventListener('abort', stop, { once: true }); go();
    p.on('error', (e) => end(new Error(`The sandbox did not start: ${e.message}`)));
    p.on('close', () => end(new Error(`The sandbox stopped: ${/memory/i.test(err) ? 'out of memory' : err.split('\n').find((l) => /error/i.test(l))?.slice(0, 200) ?? 'no reason given'}`)));
    p.stderr!.on('data', (d: Buffer) => { if (err.length < 4000) err += d.toString(); });
    const reply = (x: object) => { if (!done && p.stdin!.writable) p.stdin!.write(JSON.stringify(x) + '\n'); };
    const line = (s: string) => {
      let m: { t: string; id: number; tool: string; args: string; ok: boolean; json: string; error: string }; try { m = JSON.parse(s) as typeof m; } catch { return end(new Error('The sandbox sent something unreadable.')); }
      if (m.t === 'end') { if (!m.ok) return end(new Error(m.error)); try { return end(undefined, JSON.parse(m.json)); } catch { return end(new Error('The skill gave back something unreadable.')); } }
      if (m.t !== 'call') return; if (open++ === 0) hold();
      const run = async () => { if (!o.onCall) throw new Error('This skill may not call anything.'); return o.onCall(m.tool, JSON.parse(m.args)); };
      run().then((v) => reply({ id: m.id, ok: true, json: JSON.stringify(v ?? null) }), (e: unknown) => reply({ id: m.id, ok: false, error: e instanceof Error ? e.message : String(e) })).finally(() => { if (--open === 0 && !done) go(); });
    };
    p.stdout!.setEncoding('utf8').on('data', (d: string) => { total += d.length; if (total > 4 * MB) return end(new Error('It produced too much output.')); buf += d; let i; while ((i = buf.indexOf('\n')) >= 0 && !done) { const s = buf.slice(0, i); buf = buf.slice(i + 1); line(s); } });
    p.stdin!.on('error', () => {}); reply({ code: o.code, args: o.args, cpuMs: o.cpuMs ?? 2000, memory: 32 * MB });
  });
}
