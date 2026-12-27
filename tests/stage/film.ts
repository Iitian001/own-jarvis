/** Records the virtual screen together with both sounds: the loudspeaker of the laptop and the owner in the room. One program takes all three, so picture and sound fit. TESTS ONLY. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import type { Screen } from './screen.ts';

export class Film {
  readonly file: string; private p: ChildProcess; /** when the first picture was taken */ t0 = 0; private said = '';
  private constructor(file: string, p: ChildProcess) { this.file = file; this.p = p; }
  static async start(x: Screen, file: string, fps = 15, /** only the desktop part, without Jarvis's own window at the right */ clean = false): Promise<Film> {
    const p = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'info', '-thread_queue_size', '512', '-f', 'x11grab', '-framerate', String(fps), '-video_size', `${x.size[0] - (clean ? x.side : 0)}x${x.size[1]}`, '-draw_mouse', '1', '-i', x.name, '-thread_queue_size', '1024', '-f', 'pulse', '-i', 'laptop.monitor', '-thread_queue_size', '1024', '-f', 'pulse', '-i', 'room.monitor',
      '-filter_complex', '[1:a]aresample=async=1000[a];[2:a]aresample=async=1000,volume=1.2[b];[a][b]amix=inputs=2:duration=longest:normalize=0[s]', '-map', '0:v', '-map', '[s]', '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '24', '-threads', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', file], { env: x.env, stdio: ['pipe', 'ignore', 'pipe'] });
    const f = new Film(file, p); await new Promise<void>((ok, no) => { const t = setTimeout(() => no(new Error(`The recording did not start: ${f.said.slice(-400)}`)), 15_000); p.stderr!.on('data', (d) => { f.said = (f.said + String(d)).slice(-6000); f.t0 ||= Number(/x11grab[^]*?start: (\d+\.\d+)/.exec(f.said)?.[1] ?? 0) * 1000; if (/frame=/.test(String(d))) { clearTimeout(t); ok(); } }); p.on('error', no); p.on('exit', () => no(new Error(`The recording ended at once: ${f.said.slice(-400)}`))); }); f.t0 ||= Date.now(); return f;
  }
  async stop(): Promise<void> { await new Promise<void>((ok) => { if (this.p.exitCode !== null) return ok(); this.p.once('exit', () => ok()); this.p.stdin!.write('q'); setTimeout(() => { this.p.kill('SIGINT'); }, 10_000).unref(); }); }
  /** One picture of the recording, at a moment of the clock. */
  still(at: number, to: string): boolean { return spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, (at - this.t0) / 1000)), '-i', this.file, '-frames:v', '1', '-q:v', '4', to]).status === 0; }
  /** The same recording, smaller. */
  small(to: string): boolean { return spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', this.file, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '29', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'copy', to]).status === 0; }
}
