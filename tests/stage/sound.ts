/**
 * The sound of the stage, with a private PulseAudio: "laptop" is the loudspeaker (Jarvis and the browser play there, and its volume is the one Jarvis changes),
 * "room" is the air in front of the laptop, where the owner speaks, and "mic" is the microphone that hears the room. Jarvis's page listens to it as to any microphone. It does not hear the loudspeaker: echo is not tested here.
 * The owner's lines are made by Kokoro, in a voice that Jarvis does not use. TESTS ONLY.
 */
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { nap, type Screen } from './screen.ts';
import type { Speaker } from './hands.ts';

/** Where the last word ends, in samples. The made voice breathes out very softly for up to 0.7 s after it (0.01 to 0.03, a word is 0.1 and more): that is no word, and counting it made every time look that much shorter than it was. At 0.03 the end lies within about a tenth of a second of the one at 0.05, in all lines that were measured. */
export function spoken(pcm: Float32Array): number { let last = pcm.length; while (last > 0 && Math.abs(pcm[last - 1]!) < 0.03) last--; return last; }

export class Sound implements Speaker {
  private x: Screen; private dir: string; readonly env: NodeJS.ProcessEnv; private noise?: ChildProcess;
  private constructor(x: Screen, dir: string) { this.x = x; this.dir = dir; this.env = { PULSE_SERVER: `unix:${dir}/pulse.sock`, XDG_RUNTIME_DIR: dir }; }
  static async open(x: Screen, dir: string): Promise<Sound> {
    const s = new Sound(x, dir); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); Object.assign(x.env, s.env);
    x.run('pulseaudio', ['-n', '--daemonize=no', '--exit-idle-time=-1', '--use-pid-file=no', '--disable-shm=yes', '-L', `module-native-protocol-unix auth-anonymous=1 socket=${dir}/pulse.sock`, '-L', 'module-null-sink sink_name=laptop rate=48000 channels=2', '-L', 'module-null-sink sink_name=room rate=48000 channels=1', '-L', 'module-remap-source source_name=mic master=room.monitor source_properties=device.description=Microphone'], { HOME: dir });
    for (let i = 0; !/mic/.test(await s.ctl('list', 'short', 'sources')); i++) { if (i > 60) throw new Error('The sound of the stage did not start.'); await nap(80); }
    await s.ctl('set-default-sink', 'laptop'); await s.ctl('set-default-source', 'mic'); await s.ctl('set-sink-volume', 'laptop', '80%'); s.noise = x.run('ffmpeg', ['-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'anoisesrc=r=48000:a=0.0008:c=pink', '-f', 'pulse', '-device', 'room', 'noise']); // no room is quite silent
    return s;
  }
  private ctl(...a: string[]): Promise<string> { return this.x.tool('pactl', a); }
  async level(m: { set?: number; by?: number; mute?: boolean } = {}): Promise<{ level: number; mute: boolean }> {
    const now = async (): Promise<number> => Number(/(\d+)%/.exec(await this.ctl('get-sink-volume', 'laptop'))?.[1] ?? 0); const to = m.set ?? (m.by === undefined ? undefined : (await now()) + m.by); if (to !== undefined) await this.ctl('set-sink-volume', 'laptop', `${Math.max(0, Math.min(100, Math.round(to)))}%`);
    if (m.mute !== undefined) await this.ctl('set-sink-mute', 'laptop', m.mute ? '1' : '0'); return { level: await now(), mute: /yes/.test(await this.ctl('get-sink-mute', 'laptop')) };
  }
  /** Says it in the room, uncut: without the soft end of a word Jarvis hears another one. Gives the moment the last word ended, within about a twentieth of a second. */
  async say(pcm: Float32Array): Promise<{ start: number; end: number }> {
    const quiet = ((pcm.length - spoken(pcm)) / 24000) * 1000, start = Date.now(), p = spawn('pacat', ['--playback', '--device=room', '--format=float32le', '--rate=24000', '--channels=1', '--latency-msec=40'], { env: this.x.env, stdio: ['pipe', 'ignore', 'ignore'] }); p.stdin.on('error', () => {}); p.stdin.end(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)); await new Promise<void>((ok) => { p.once('exit', () => ok()); p.once('error', () => ok()); }); return { start, end: Math.round(Date.now() - quiet) };
  }
}

/** The owner's voice. Lines are kept in a folder, so a chain starts at once the second time. Fable, because the speech engine hears each line of the chains right from it; from Emma, Daniel and George a last "p" or "b" often comes out as one more syllable ("close the tabby"). */
export class Owner {
  private dir: string; private models: string; readonly voice: string; constructor(dir: string, models: string, voice = 'bm_fable') { this.dir = dir; this.models = models; this.voice = voice; fs.mkdirSync(dir, { recursive: true }); }
  private file(text: string): string { return path.join(this.dir, `${this.voice}-${createHash('sha256').update(text).digest('hex').slice(0, 16)}.f32`); }
  async learn(lines: string[]): Promise<void> {
    const want = [...new Set(lines)].filter((l) => !fs.existsSync(this.file(l))); if (!want.length) return; const root = path.resolve(import.meta.dirname, '../..'), c = fork(path.join(root, 'server/voice/engine-child.ts'), { cwd: root, execArgv: ['--import', 'tsx'], serialization: 'advanced' });
    type Reply = { id: number; samples?: Float32Array; error?: string }; const open = new Map<number, (r: Reply) => void>(); let n = 0; c.on('message', (m) => open.get((m as Reply).id)?.(m as Reply)); const call = (m: object, ms = 60_000): Promise<Reply> => new Promise((ok, no) => { const id = ++n, t = setTimeout(() => no(new Error('The voice for the owner does not answer.')), ms); open.set(id, (r) => { clearTimeout(t); if (r.error) no(new Error(r.error)); else ok(r); }); c.send({ id, ...m }); });
    try {
      await nap(1200); await call({ op: 'load-tts', engine: 'kokoro', dir: path.join(this.models, 'kokoro') });
      for (const text of want) { const { samples } = await call({ op: 'tts', text, voice: this.voice, speed: 1 }); if (!samples?.length) throw new Error(`No voice for: ${text}`); fs.writeFileSync(this.file(text), Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)); }
    } finally { c.kill(); }
  }
  line(text: string): Float32Array { const b = fs.readFileSync(this.file(text)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
}
