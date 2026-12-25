/** Runs programs that Jarvis wrote. Every wall is made by the system or by Node, never by looking at the code. What each wall really stops is said in walls(). */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../core/config.ts';
import { killTree, type Safety } from '../core/safety.ts';
import { cleanEnv } from '../improve/trial.ts';

const win = process.platform === 'win32';
/** Newer Node versions close the internet too when nothing opens it. */
const NODE_NET = process.allowedNodeEnvironmentFlags.has('--allow-net');
/**
 * closed: every program Jarvis wrote, for tests and for a real start. Windows: an app container without rights, plus Node's own rule. Elsewhere: Node's own rule only.
 * folders: kept for a start that is not a program Jarvis wrote. Node's own rule keeps it to the named folders; it has the internet and is no closed box.
 * tool: only for npm, which is not made by an AI: no wall besides the limits.
 */
export type Wall = 'closed' | 'folders' | 'tool';
export type BoxRun = { /** script and what it gets */ args: string[]; cwd: string; read?: string[]; write?: string[]; wall: Wall; ms: number; signal: AbortSignal; memoryMb?: number; programs?: number; /** letters */ most?: number; /** bytes in the folders it may write to */ disk?: number; env?: Record<string, string>; input?: string; onText?(t: string): void };
export type Ran = { code: number | null; out: string; ms: number; why?: 'time' | 'output' | 'memory' | 'disk'; /** plain words for `why` */ note?: string };
export type BoxOptions = { track: Pick<Safety, 'track'>['track']; /** where the copy of node.exe lives (Windows) */ home: string; bin?: string };

const size = (dir: string, most: number): number => { let n = 0; const go = (d: string): void => { let l: fs.Dirent[]; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const f of l) { if (n > most) return; const p = path.join(d, f.name); if (f.isDirectory()) go(p); else if (f.isFile()) try { n += fs.statSync(p).size + 1024; } catch { /* gone */ } } }; go(dir); return n; };
/** Linux and Mac have no job, so everything it started is found by a mark in its environment. */
const marked = (mark: string): { pid: number; rss: number }[] => { if (process.platform !== 'linux') return []; const out: { pid: number; rss: number }[] = []; for (const d of fs.readdirSync('/proc')) { if (!/^\d+$/.test(d)) continue; try { if (!fs.readFileSync(`/proc/${d}/environ`).includes(mark)) continue; out.push({ pid: Number(d), rss: Number(fs.readFileSync(`/proc/${d}/statm`, 'utf8').split(' ')[1]) * 4096 }); } catch { /* gone, or not ours */ } } return out; };

export class Box {
  private o: BoxOptions; private bin: string; private checked = false;
  constructor(o: BoxOptions) { this.o = o; this.bin = o.bin ?? path.join(ROOT, 'native', 'bin'); }
  /** Does the test wall also keep the internet away? */
  get noNet(): boolean { return win || NODE_NET; }
  /** Plain words for the owner: what a program can and cannot do behind this wall. */
  walls(w: 'closed' | 'folders', folders: string[] = []): string[] {
    if (w === 'closed') return win ? [folders.length ? `It runs in a closed Windows box (an app container without any rights). It may only use ${folders.join(' and ')}, and it cannot use the internet or reach other programs.` : 'It runs in a closed Windows box (an app container without any rights): it cannot open your files, use the internet or reach other programs.', 'Every box can have a hole that nobody knows yet, so this makes harm unlikely, not impossible.']
      : [`It runs behind a rule of Node, not in a closed box: the rule keeps it to ${folders.length ? folders.join(' and ') : 'a copy of its own folder'} and starts no other programs. ${this.noNet ? 'It gets no internet.' : 'It can use the internet.'} Code that was made to break out could manage it, and could then do everything you can do on this computer.`];
    return [`It may read, change and delete everything in ${folders.length ? folders.join(' and in ') : 'its own folder'}.`, NODE_NET ? 'It gets no internet.' : 'It can use the internet, so it could send away what it reads there.', 'A rule of Node keeps it to these folders. That is not a closed box: code that was made to break out could manage it, and could then do everything you can do on this computer.'];
  }

  /** The file must be exactly the one that was built and committed. */
  private get exe(): string {
    const f = path.join(this.bin, 'jarvis-box.exe'); if (this.checked) return f; let sums = '', b: Buffer;
    try { sums = fs.readFileSync(path.join(this.bin, 'SHA256SUMS'), 'utf8'); b = fs.readFileSync(f); } catch { throw new Error('The file that keeps programs in a box is missing (jarvis-box.exe). Antivirus may have removed it. Without it I do not run new programs.'); }
    if (!sums.includes(`${createHash('sha256').update(b).digest('hex')}  jarvis-box.exe`)) throw new Error('The file that keeps programs in a box was changed, so I do not use it and run nothing. Download Jarvis again.'); this.checked = true; return f;
  }
  /** The closed box may read only what is opened for it, so it gets its own copy of Node. Made once for each version. */
  private node(): string {
    const dir = path.join(this.o.home, 'node'), at = path.join(dir, process.version), f = path.join(at, 'node.exe'), want = fs.statSync(process.execPath).size;
    if (fs.statSync(f, { throwIfNoEntry: false })?.size === want) return f; fs.mkdirSync(at, { recursive: true }); for (const d of fs.readdirSync(dir)) if (d !== process.version) try { fs.rmSync(path.join(dir, d), { recursive: true, force: true }); } catch { /* in use: next time */ }
    const part = `${f}.${process.pid}`; fs.copyFileSync(process.execPath, part); fs.renameSync(part, f); return f;
  }

  private proved = false;
  /** Does the closed box work on this computer at all? Otherwise the program would be blamed and "repaired" for nothing. Undefined = yes. */
  async works(signal: AbortSignal): Promise<string | undefined> {
    if (this.proved) return undefined; const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-box-try-')));
    try {
      fs.mkdirSync(path.join(d, 'code')); fs.mkdirSync(path.join(d, 'work')); fs.writeFileSync(path.join(d, 'code', 'main.mjs'), "import fs from 'node:fs'; import { word } from './word.mjs'; fs.writeFileSync('a.txt', word); fs.renameSync('a.txt', 'b.txt'); console.log(fs.readFileSync('b.txt', 'utf8'));"); fs.writeFileSync(path.join(d, 'code', 'word.mjs'), "export const word = 'box-works';");
      const r = await this.run({ args: [path.join(d, 'code', 'main.mjs')], cwd: path.join(d, 'work'), read: [path.join(d, 'code')], write: [path.join(d, 'work')], wall: 'closed', ms: 60_000, signal }); if (r.code === 0 && r.out.includes('box-works')) { this.proved = true; return undefined; }
      return `The closed box for tests does not work on this computer, so nobody has tried the program yet. ${r.note ?? r.out.replace(/\s+/g, ' ').trim().slice(0, 300)}`.trim();
    } catch (e) { signal.throwIfAborted(); return e instanceof Error ? e.message : String(e); } finally { void fs.promises.rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}); }
  }
  run(o: BoxRun): Promise<Ran> {
    return new Promise((ok, no) => {
      if (o.signal.aborted) return no(new Error('Stopped.')); const mb = o.memoryMb ?? 512, programs = o.programs ?? (o.wall === 'tool' ? 24 : 4), most = o.most ?? 200_000, mark = `BOX_MARK=${randomUUID()}`, room = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-box-')), inside = path.join(fs.realpathSync.native(room), 'in'), report = path.join(room, 'end'); fs.mkdirSync(inside);
      const read = [...(o.read ?? []), inside, ...(o.write ?? [])], write = [inside, ...(o.write ?? [])], t0 = Date.now(); let out = '', why: Ran['why'], over = false, p: ChildProcess, look: NodeJS.Timeout | undefined, timer: NodeJS.Timeout | undefined;
      const tidy = () => { clearTimeout(timer); clearInterval(look); o.signal.removeEventListener('abort', stop); void fs.promises.rm(room, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}); };
      const kill = () => { if (win) { try { p.kill('SIGKILL'); } catch { /* gone */ } } else { killTree(p); for (const x of marked(mark)) try { process.kill(x.pid, 'SIGKILL'); } catch { /* gone */ } } }, stop = () => kill(), end = (w: NonNullable<Ran['why']>) => { why ??= w; kill(); };
      try {
        const env = Object.fromEntries(Object.entries({ ...cleanEnv(inside), ...o.env }).filter(([k]) => !/^JARVIS_/.test(k))) as NodeJS.ProcessEnv; if (!win) env.BOX_MARK = mark.slice(9);
        const flags = [`--max-old-space-size=${Math.round(mb * 0.7)}`, ...(o.wall === 'tool' ? [] : ['--permission', '--disable-warning=ExperimentalWarning', '--preserve-symlinks', '--preserve-symlinks-main', ...read.map((d) => `--allow-fs-read=${path.join(d, '*')}`), ...write.map((d) => `--allow-fs-write=${path.join(d, '*')}`), ...(o.wall === 'folders' && NODE_NET ? ['--allow-net'] : [])])], closed = o.wall === 'closed';
        const node = win && closed ? this.node() : process.execPath, line = [...flags, ...o.args], opt = { cwd: o.cwd, env, windowsHide: true, detached: !win, stdio: [o.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] as ['pipe', 'pipe', 'pipe'] };
        p = this.o.track(win ? spawn(this.exe, [...(closed ? ['--closed', ...[path.dirname(node), ...read].flatMap((d) => ['--read', d]), ...write.flatMap((d) => ['--write', d])] : []), '--memory', String(mb), '--programs', String(programs), '--parent', String(process.pid), '--report', report, '--', node, ...line], opt) : spawn(node, line, opt));
      } catch (e) { p = undefined as never; tidy(); return no(e instanceof Error ? e : new Error(String(e))); }
      if (!win) try { os.setPriority(p.pid!, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }
      const take = (d: string) => { if (over) return; out += d; o.onText?.(d); if (out.length > most) { out = out.slice(0, most); over = true; end('output'); } };
      p.stdout!.setEncoding('utf8').on('data', take); p.stderr!.setEncoding('utf8').on('data', take); if (o.input !== undefined) { p.stdin!.on('error', () => {}); p.stdin!.end(o.input); }
      timer = setTimeout(() => end('time'), o.ms); o.signal.addEventListener('abort', stop, { once: true }); if (o.signal.aborted) stop();
      const disk = o.disk ?? 200e6, dirs = o.wall === 'closed' ? write : [inside];
      look = setInterval(() => { if (dirs.reduce((n, d) => n + size(d, disk), 0) > disk) return end('disk'); if (!win) { const all = marked(mark); if (all.length > programs || all.reduce((n, x) => n + x.rss, 0) > (mb + 150) << 20) end('memory'); } }, 400);
      p.once('error', (e) => { tidy(); no(new Error(/UNKNOWN|EACCES|EPERM/.test(String(e)) && win ? 'Windows blocked the box for new programs (jarvis-box.exe). Look in Windows Security, or at your antivirus.' : `The program could not start: ${e.message}`)); });
      p.once('close', (code) => {
        if (!win) for (const x of marked(mark)) try { process.kill(x.pid, 'SIGKILL'); } catch { /* gone */ }
        const said = win ? (() => { try { return fs.readFileSync(report, 'utf8').split(' ').map(Number); } catch { return undefined; } })() : undefined; tidy(); if (o.signal.aborted) return no(new Error('Stopped.'));
        if (win && !said && !why) return no(new Error(`The box for new programs did not work, so nothing was run. ${out.trim().slice(0, 300)}`));
        if (!why && (/heap out of memory|Array buffer allocation failed|ERR_MEMORY_ALLOCATION_FAILED/i.test(out) || (said && said[1]! >= mb * 0.97 && said[0] !== 0))) why = 'memory';
        const note = why && { time: `It did not end within ${Math.round(o.ms / 1000)} seconds, so I ended it.`, output: `It wrote more than ${most} letters, so I ended it.`, memory: `It wanted more than ${mb} MB of memory${win ? '' : ' or too many programs'}, so it was ended.`, disk: `It wrote more than ${Math.round(disk / 1e6)} MB to the disk, so I ended it.` }[why];
        ok({ code: why ? null : said ? said[0]! : code, out, ms: Date.now() - t0, ...(why ? { why, note } : {}) });
      });
    });
  }
}
