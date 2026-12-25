/**
 * Watches for the moments at which a protocol starts by itself: a time, the laptop starting or waking up, a program, the battery, the charger, a finished
 * download, a network. No model, and only what an enabled protocol asks for is looked at. What happens is only compared; a file name or a network name never becomes an order.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Protocol, ProtocolStart } from '../../shared/index.ts';
import { kv, type Db } from '../core/db.ts';
import { appNames, windowNames } from '../fastlane/grammar.ts';
import { nextOf } from '../schedule/when.ts';
import { UNFINISHED } from './sort.ts';

export type Senses = {
  now(): number; /** when this laptop was started */ booted(): Promise<number>;
  /** open windows; undefined = not known right now */ windows(): Promise<{ app: string; title: string }[] | undefined>;
  battery(): Promise<{ has: boolean; percent?: number; plugged?: boolean }>; downloads(): string | undefined; /** names of the networks this laptop is in */ networks(): Promise<string[]>;
};
const BEAT = 3000, SLEPT = 60_000, LATE = 30 * 60_000, BOOT = 15 * 60_000, low = (s: string): string => s.trim().toLowerCase();

const powershell = (command: string): Promise<string | undefined> => new Promise((ok) => { execFile(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true, timeout: 20_000 }, (e, out) => { ok(e ? undefined : out); }); });
/** When the laptop was started. With "fast startup" the clock of Windows goes on over a shutdown, so its log of starts is asked first. */
export async function bootTime(): Promise<number> {
  const up = Date.now() - os.uptime() * 1000; if (process.platform !== 'win32') return up; const out = await powershell("[DateTimeOffset]::new((Get-WinEvent -FilterHashtable @{LogName='System';ProviderName='Microsoft-Windows-Kernel-Boot';Id=27} -MaxEvents 1 -ErrorAction Stop).TimeCreated).ToUnixTimeMilliseconds()"), at = Number(out?.trim()); return at > up && at <= Date.now() ? at : up;
}
/** Which networks. Windows is asked only when the network cards changed, because the question takes a second. */
export function networkNames(): () => Promise<string[]> {
  let card = '', names: string[] = [];
  return async () => {
    const c = JSON.stringify(Object.entries(os.networkInterfaces()).flatMap(([n, l]) => (l ?? []).filter((a) => !a.internal).map((a) => `${n} ${a.family} ${a.address}`)).sort()); if (c === card) return names;
    if (process.platform !== 'win32') return []; const r = (await powershell('(Get-NetConnectionProfile).Name'))?.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (r) { names = r; if (r.length && !r.some((n) => /^identifying/i.test(n))) card = c; } return names;
  };
}
type Fire = (p: Protocol, s: ProtocolStart, late: boolean) => void;
export class Starts {
  private list: () => Protocol[]; private fire: Fire; private s: Senses; private db: Db; /** true while a protocol opens and closes programs itself */ private stirring: () => boolean;
  private timer?: NodeJS.Timeout; private last = 0; private busy = false; private beats = 0; private apps?: Set<string>; private bat?: { low: Set<string>; plugged?: boolean }; private nets?: Set<string>; private files?: Map<string, string>; private seen?: Set<string>; private folder = '';
  constructor(db: Db, list: () => Protocol[], fire: Fire, senses: Senses, stirring: () => boolean) { this.db = db; this.list = list; this.fire = fire; this.s = senses; this.stirring = stirring; }
  /** A little before the last look: what came due while Jarvis was off for a moment still starts, once. */
  start(): void { const now = this.s.now(), seen = Number(kv.get(this.db, 'protocols.beat') ?? now); this.last = Math.min(now, Math.max(seen, now - LATE)); const go = (): void => { void this.beat().catch(() => {}).finally(() => { if (this.timer) this.timer = setTimeout(go, BEAT).unref(); }); }; this.timer = setTimeout(go, 1500).unref(); }
  close(): void { clearTimeout(this.timer); this.timer = undefined; }
  /** One look at everything that is asked for. */
  async beat(): Promise<void> {
    if (this.busy) return; this.busy = true;
    try {
      const now = this.s.now(), before = this.last || now, all = this.list().filter((p) => p.on).flatMap((p) => p.starts.map((s) => ({ p, s }))), of = <T extends ProtocolStart['on']>(...on: T[]) => all.filter((y): y is { p: Protocol; s: Extract<Protocol['starts'][number], { on: T }> } => on.includes(y.s.on as T)); this.last = now; const n = this.beats++, slept = n > 0 && now - before > SLEPT;
      const times = of('time'); if (times.length && (n % 20 === 0 || times.some(({ p, s }) => { const at = nextOf(s.when, before, p.updated); return at !== null && at <= now; }))) kv.set(this.db, 'protocols.beat', String(now)); // before it starts: a restart in the middle does not start it twice
      for (const { p, s } of times) { const at = nextOf(s.when, before, p.updated); if (at === null || at > now) continue; if (now - at <= LATE) this.fire(p, s, now - at > 2 * SLEPT); } // several missed ones are one start; much too late is no start
      if (!n && of('boot').length) { const boot = await this.s.booted(), known = Number(kv.get(this.db, 'protocols.boot') ?? 0); if (Math.abs(boot - known) > 2 * 60_000) { kv.set(this.db, 'protocols.boot', String(Math.round(boot))); if (now - boot < BOOT) for (const { p, s } of of('boot')) if (p.updated < boot) this.fire(p, s, false); } } // Jarvis itself starting again is not the laptop starting
      if (slept) for (const { p, s } of of('wake')) this.fire(p, s, false);
      await Promise.all([this.programs(of('open', 'close')), n % 5 === 0 || slept ? this.power(of('battery', 'charger')) : undefined, this.download(of('download')), n % 3 === 0 || slept ? this.network(of('network')) : undefined]);
    } finally { this.busy = false; }
  }
  private async programs(l: { p: Protocol; s: Extract<ProtocolStart, { on: 'open' | 'close' }> }[]): Promise<void> {
    if (!l.length) { this.apps = undefined; return; } const w = await this.s.windows().catch(() => undefined); if (!w) return; const now = new Set(w.flatMap((y) => windowNames(y.app, y.title)).map(low)), was = this.apps; this.apps = now; if (!was || this.stirring()) return;
    for (const { p, s } of l) { const names = [s.app, ...appNames(s.app)].map(low), on = names.some((n) => now.has(n)), before = names.some((n) => was.has(n)); if (on !== before && on === (s.on === 'open')) this.fire(p, s, false); }
  }
  private async power(l: { p: Protocol; s: Extract<ProtocolStart, { on: 'battery' | 'charger' }> }[]): Promise<void> {
    if (!l.length) { this.bat = undefined; return; } const b = await this.s.battery().catch(() => undefined); if (!b?.has) return; const was = this.bat, now: NonNullable<typeof was> = { low: new Set(), plugged: b.plugged }; this.bat = now;
    for (const { p, s } of l) {
      if (s.on === 'charger') { if (was && was.plugged !== undefined && b.plugged !== undefined && was.plugged !== b.plugged && b.plugged === s.plugged) this.fire(p, s, false); continue; }
      const key = `${p.id}:${s.below}`; if (b.plugged || b.percent === undefined) continue; if (b.percent < s.below) { now.low.add(key); if (!was?.low.has(key)) this.fire(p, s, false); } else if (was?.low.has(key) && b.percent < s.below + 3) now.low.add(key); // once, not again at every wobble
    }
  }
  private async network(l: { p: Protocol; s: Extract<ProtocolStart, { on: 'network' }> }[]): Promise<void> {
    if (!l.length) { this.nets = undefined; return; } const now = new Set((await this.s.networks().catch(() => [])).map(low)), was = this.nets; this.nets = now; if (!was) return; for (const { p, s } of l) if (now.has(low(s.name)) && !was.has(low(s.name))) this.fire(p, s, false);
  }
  /** Finished: a new file that is no longer growing and has no unfinished twin. */
  private async download(l: { p: Protocol; s: Extract<ProtocolStart, { on: 'download' }> }[]): Promise<void> {
    const dir = l.length ? this.s.downloads() : undefined; if (!dir || dir !== this.folder) { this.files = this.seen = undefined; this.folder = dir ?? ''; } if (!dir) return;
    const list = (await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])).filter((e) => e.isFile()), now = new Map<string, string>(); const half = new Set(list.filter((e) => UNFINISHED.test(e.name)).map((e) => low(e.name.replace(/\.[^.]+$/, ''))));
    for (const e of list) { if (UNFINISHED.test(e.name) || e.name.startsWith('.') || half.has(low(e.name))) continue; if (this.seen?.has(e.name)) { now.set(e.name, ''); continue; } const s = await fs.promises.stat(path.join(dir, e.name)).catch(() => undefined); if (s) now.set(e.name, `${s.size} ${s.mtimeMs}`); }
    if (!this.seen) { this.seen = new Set(now.keys()); this.files = now; return; } let done = 0; for (const [n, print] of now) if (!this.seen.has(n) && print && !print.startsWith('0 ') && this.files?.get(n) === print) { this.seen.add(n); done++; }
    for (const n of this.seen) if (!now.has(n)) this.seen.delete(n); this.files = now; if (done && !this.stirring()) for (const { p, s } of l) this.fire(p, s, false);
  }
}
