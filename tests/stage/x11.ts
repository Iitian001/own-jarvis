/**
 * One open line to the virtual screen, spoken in X11's own words. Windows answers "which windows are there" and moves the mouse in far less than a millisecond;
 * a new program for every such question (xprop, wmctrl, xdotool) took 30 to 100 ms of each step, and none of that time was Jarvis's. TESTS ONLY.
 */
import net from 'node:net';
import { setTimeout as nap } from 'node:timers/promises';

type Rect = [number, number, number, number];
export type XInfo = { id: number; pid: number; title: string; class: string; min: boolean; full: boolean; rect: Rect; /** the window it belongs to, for a dialog */ of?: number; type?: string };
const pad = (n: number): number => (4 - (n % 4)) % 4;

export class X11 {
  private s: net.Socket; private buf: Buffer = Buffer.alloc(0); private seq = 0; private wait = new Map<number, (b: Buffer | undefined) => void>(); private ready?: (b: Buffer) => void; private root = 0; private min = 8; private test = 0; private atoms = new Map<string, Promise<number>>(); private keys = new Map<number, [code: number, shift: boolean]>(); private shift = 0; gone = false;
  /** Where the mouse is, as far as we moved it. */ private at: [number, number] = [580, 520];
  private constructor(s: net.Socket) {
    this.s = s; s.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.read(); }); const end = (): void => { this.gone = true; for (const f of this.wait.values()) f(undefined); this.wait.clear(); }; s.on('error', end); s.on('close', end);
  }
  static async open(no: string): Promise<X11 | undefined> {
    const s = net.connect(`/tmp/.X11-unix/X${no.replace(/^:/, '')}`), x = new X11(s); if (!(await new Promise<boolean>((ok) => { s.once('connect', () => ok(true)); s.once('error', () => ok(false)); }))) return undefined;
    const hi = Buffer.alloc(12); hi[0] = 0x6c; hi.writeUInt16LE(11, 2); const got = new Promise<Buffer>((ok) => { x.ready = ok; }); s.write(hi); const b = await Promise.race([got, nap(3000, undefined, { ref: false })]); if (!b || b[0] !== 1) { s.destroy(); return undefined; }
    x.min = b[34]!; const most = b[35]!, v = b.readUInt16LE(24); x.root = b.readUInt32LE(40 + v + pad(v) + 8 * b[29]!); const q = Buffer.alloc(16); q[0] = 98; q.writeUInt16LE(5, 4); q.write('XTEST', 8); const t = await x.send(q); if (!t?.[8]) { s.destroy(); return undefined; } x.test = t[9]!;
    const m = Buffer.alloc(8); m[0] = 101; m[4] = x.min; m[5] = most - x.min + 1; const k = await x.send(m); if (k) for (let c = 0, per = k[1]!; c <= most - x.min; c++) for (const col of [0, 1]) { const sym = k.readUInt32LE(32 + (c * per + col) * 4); if (sym && !x.keys.has(sym)) x.keys.set(sym, [x.min + c, col === 1]); } x.shift = x.keys.get(0xffe1)?.[0] ?? 0; return x;
  }
  private read(): void {
    for (;;) {
      const b = this.buf; if (this.ready) { if (b.length < 8) return; const n = 8 + b.readUInt16LE(6) * 4; if (b.length < n) return; const f = this.ready; this.ready = undefined; this.buf = b.subarray(n); f(Buffer.from(b.subarray(0, n))); continue; }
      if (b.length < 32) return; const n = b[0] === 1 ? 32 + b.readUInt32LE(4) * 4 : 32; if (b.length < n) return; this.buf = b.subarray(n); if (b[0]! > 1) continue; const q = b.readUInt16LE(2), f = this.wait.get(q); this.wait.delete(q); f?.(b[0] === 1 ? Buffer.from(b.subarray(0, n)) : undefined);
    }
  }
  /** One request. `answered`: X11 replies to it. */
  private send(b: Buffer, answered = true): Promise<Buffer | undefined> { b.writeUInt16LE(b.length / 4, 2); this.seq = (this.seq + 1) & 0xffff; const n = this.seq; if (this.gone) return Promise.resolve(undefined); const r = answered ? new Promise<Buffer | undefined>((ok) => { this.wait.set(n, ok); }) : Promise.resolve(undefined); this.s.write(b); return r; }
  private atom(name: string): Promise<number> { let a = this.atoms.get(name); if (!a) { const b = Buffer.alloc(8 + name.length + pad(name.length)); b[0] = 16; b.writeUInt16LE(name.length, 4); b.write(name, 8, 'latin1'); this.atoms.set(name, (a = this.send(b).then((r) => r?.readUInt32LE(8) ?? 0))); } return a; }
  private async prop(w: number, name: string): Promise<Buffer> { const b = Buffer.alloc(24); b[0] = 20; b.writeUInt32LE(w, 4); b.writeUInt32LE(await this.atom(name), 8); b.writeUInt32LE(4096, 20); const r = await this.send(b); return r ? r.subarray(32, 32 + r.readUInt32LE(16) * (r[1]! / 8)) : Buffer.alloc(0); }
  private async nums(w: number, name: string): Promise<number[]> { const b = await this.prop(w, name); return Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32LE(i * 4)); }
  private async rect(w: number): Promise<Rect | undefined> { const g = Buffer.alloc(8), t = Buffer.alloc(16); g[0] = 14; g.writeUInt32LE(w, 4); t[0] = 40; t.writeUInt32LE(w, 4); t.writeUInt32LE(this.root, 8); const [a, b] = await Promise.all([this.send(g), this.send(t)]); return a && b ? [b.readInt16LE(12), b.readInt16LE(14), a.readUInt16LE(16), a.readUInt16LE(18)] : undefined; }

  async active(): Promise<number> { return (await this.nums(this.root, '_NET_ACTIVE_WINDOW'))[0] ?? 0; }
  /** Does this window really get the keys now? The window manager names the front window a moment before the program has the keyboard; a key in between goes to the window behind. Programs may hold the keyboard with a small window inside their own. */
  async typesInto(id: number): Promise<boolean> {
    const q = Buffer.alloc(4); q[0] = 43; let w = (await this.send(q))?.readUInt32LE(8) ?? 0; for (let i = 0; i < 6 && w > 1 && w !== this.root; i++) { if (w === id) return true; const t = Buffer.alloc(8); t[0] = 15; t.writeUInt32LE(w, 4); w = (await this.send(t))?.readUInt32LE(12) ?? 0; } return false;
  }
  /** Every window, the front one first. */
  async windows(): Promise<{ front: number; list: XInfo[] }> {
    const [front, order, hidden, whole, box] = await Promise.all([this.active(), this.nums(this.root, '_NET_CLIENT_LIST_STACKING'), this.atom('_NET_WM_STATE_HIDDEN'), this.atom('_NET_WM_STATE_FULLSCREEN'), this.atom('_NET_WM_WINDOW_TYPE_DIALOG')]);
    const list = await Promise.all(order.map(async (id): Promise<XInfo | undefined> => { const [rect, pid, name, cls, state, of, type] = await Promise.all([this.rect(id), this.nums(id, '_NET_WM_PID'), this.prop(id, '_NET_WM_NAME'), this.prop(id, 'WM_CLASS'), this.nums(id, '_NET_WM_STATE'), this.nums(id, 'WM_TRANSIENT_FOR'), this.nums(id, '_NET_WM_WINDOW_TYPE')]); return rect && { id, pid: pid[0] ?? 0, title: name.toString('utf8'), class: cls.toString('latin1').split('\0').filter(Boolean).at(-1) ?? '', min: state.includes(hidden), full: state.includes(whole), rect, ...(of[0] ? { of: of[0] } : {}), ...(type.includes(box) ? { type: 'DIALOG' } : {}) }; }));
    return { front, list: list.filter((x) => !!x).reverse().sort((a, b) => Number(b.id === front) - Number(a.id === front)) };
  }
  /** Open menus: they stand on the screen without the window manager knowing them. The last one is on top. */
  async menus(): Promise<Rect[]> {
    const q = Buffer.alloc(8); q[0] = 15; q.writeUInt32LE(this.root, 4); const t = await this.send(q); if (!t) return []; const ids = Array.from({ length: t.readUInt16LE(16) }, (_, i) => t.readUInt32LE(32 + i * 4));
    const l = await Promise.all(ids.map(async (id) => { const b = Buffer.alloc(8); b[0] = 3; b.writeUInt32LE(id, 4); const a = await this.send(b); if (!a || a[26] !== 2 || !a[27]) return undefined; const r = await this.rect(id); return r && r[2] > 80 && r[3] > 60 ? r : undefined; })); return l.filter((x) => !!x);
  }
  /** kind: 2 and 3 a key goes down and up, 4 and 5 a mouse button, 6 the mouse moves. */
  private fake(kind: number, detail: number, x = 0, y = 0): void { const b = Buffer.alloc(36); b[0] = this.test; b[1] = 2; b[4] = kind; b[5] = detail; if (kind === 6) b.writeUInt32LE(this.root, 12); b.writeInt16LE(x, 24); b.writeInt16LE(y, 26); void this.send(b, false); }
  /** The mouse goes there in a short, visible sweep: slower at the end, as a hand does it. */
  async move(x: number, y: number, ms = 90): Promise<void> { const [a, b] = this.at, n = ms < 8 || Math.hypot(x - a, y - b) < 6 ? 1 : Math.max(2, Math.round(ms / 8)); for (let i = 1; i <= n; i++) { const k = 1 - (1 - i / n) ** 3; this.fake(6, 0, Math.round(a + (x - a) * k), Math.round(b + (y - b) * k)); if (i < n) await nap(8); } this.at = [x, y]; }
  async click(x: number, y: number, button: number, count: number): Promise<void> { await this.move(x, y, 0) /* at once, as input::click of the real helper */; await nap(4); for (let i = 0; i < count; i++) { if (i) await nap(60); this.fake(4, button); await nap(8); this.fake(5, button); } await this.sync(); }
  /** As input::pull of the real helper: there at once, down, `ms` long to the end in steps of 8 ms, up. */
  async drag(a: [number, number], b: [number, number], ms = 120): Promise<void> { await this.move(...a, 0); this.fake(4, 1); const n = Math.max(4, Math.floor(ms / 8)); for (let i = 1; i <= n; i++) { await nap(ms / n); this.fake(6, 0, Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n)); } this.at = b; this.fake(5, 1); await this.sync(); }
  /** Letters as real keys. false: this keyboard has no key for one of them, and nothing was typed. */
  async type(text: string): Promise<boolean> { const l = [...text].map((c) => this.keys.get(c.codePointAt(0)!)); if (l.some((k) => !k) || !this.shift) return false; for (const [code, up] of l as [number, boolean][]) { if (up) this.fake(2, this.shift); this.fake(2, code); this.fake(3, code); if (up) this.fake(3, this.shift); await nap(3); } await this.sync(); return true; }
  private lastKey = 0;
  /** One key with others held down, by X11's numbers for them. false: this keyboard has none of that name. */
  async chord(syms: number[]): Promise<boolean> { const l = syms.map((s) => this.keys.get(s)?.[0]); if (l.some((c) => !c)) return false; const k = l.at(-1)!; if (k === this.lastKey) await nap(5); /* two in the same millisecond count as one key held down */ this.lastKey = k; for (const c of l) this.fake(2, c!); for (const c of l.reverse()) this.fake(3, c!); await this.sync(); return true; }
  /** Until X11 has done everything that was asked of it. */
  private async sync(): Promise<void> { await this.active(); }
  close(): void { this.s.destroy(); }
}
