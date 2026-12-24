// Linux/X11 backend: shared-memory capture, damage rectangles, window list/focus, raw input with source device.
import koffi from 'koffi';
const X = koffi.load('libX11.so.6'), Xext = koffi.load('libXext.so.6'), Xdmg = koffi.load('libXdamage.so.1'),
  Xfix = koffi.load('libXfixes.so.3'), Xi = koffi.load('libXi.so.6'), Xt = koffi.load('libXtst.so.6'), C = koffi.load('libc.so.6');
const L = 'ulong';
const f = (l: any, r: string, n: string, a: string[]) => l.func(n, r, a);
const XOpenDisplay = f(X, 'void*', 'XOpenDisplay', ['str']), XDefaultRootWindow = f(X, L, 'XDefaultRootWindow', ['void*']),
  XDefaultVisual = f(X, 'void*', 'XDefaultVisual', ['void*', 'int']), XSync = f(X, 'int', 'XSync', ['void*', 'int']),
  XFlush = f(X, 'int', 'XFlush', ['void*']), XPending = f(X, 'int', 'XPending', ['void*']), XNextEvent = f(X, 'int', 'XNextEvent', ['void*', 'void*']),
  XInternAtom = f(X, L, 'XInternAtom', ['void*', 'str', 'int']),
  XGetWindowProperty = f(X, 'int', 'XGetWindowProperty', ['void*', L, L, 'long', 'long', 'int', L, 'void*', 'void*', 'void*', 'void*', 'void*']),
  XFree = f(X, 'int', 'XFree', ['void*']), XSendEvent = f(X, 'int', 'XSendEvent', ['void*', L, 'int', 'long', 'void*']),
  XQueryExtension = f(X, 'int', 'XQueryExtension', ['void*', 'str', 'void*', 'void*', 'void*']),
  XGetEventData = f(X, 'int', 'XGetEventData', ['void*', 'void*']), XFreeEventData = f(X, 'void', 'XFreeEventData', ['void*', 'void*']),
  XQueryPointer = f(X, 'int', 'XQueryPointer', ['void*', L, 'void*', 'void*', 'void*', 'void*', 'void*', 'void*', 'void*']),
  XKeysymToKeycode = f(X, 'uchar', 'XKeysymToKeycode', ['void*', L]), XQueryKeymap = f(X, 'int', 'XQueryKeymap', ['void*', 'void*']);
const ShmInfo = koffi.struct('XShmSegmentInfo', { shmseg: 'ulong', shmid: 'int', shmaddr: 'void*', readOnly: 'int' });
const XShmCreateImage = f(Xext, 'void*', 'XShmCreateImage', ['void*', 'void*', 'uint', 'int', 'void*', 'void*', 'uint', 'uint']),
  XShmAttach = f(Xext, 'int', 'XShmAttach', ['void*', 'void*']), XShmGetImage = f(Xext, 'int', 'XShmGetImage', ['void*', L, 'void*', 'int', 'int', L]);
const shmget = f(C, 'int', 'shmget', ['int', 'size_t', 'int']), shmat = f(C, 'void*', 'shmat', ['int', 'void*', 'int']), shmctl = f(C, 'int', 'shmctl', ['int', 'int', 'void*']);

export type Rect = { x: number; y: number; w: number; h: number };
export const open = (name = process.env.DISPLAY!) => { const d = XOpenDisplay(name); if (!d) throw new Error('cannot open ' + name); return d; };

export class Capture {
  d = open(); root = XDefaultRootWindow(this.d); frame: Buffer; private img: any; private dmg: any; private region: any; private ev = Buffer.alloc(192); private evBase = 0;
  w: number; h: number;
  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    const info = koffi.alloc(ShmInfo, 1);
    this.img = XShmCreateImage(this.d, XDefaultVisual(this.d, 0), 24, 2, null, info, w, h);
    const size = w * h * 4, id = shmget(0, size, 0o1600), addr = shmat(id, null, 0);
    koffi.encode(info, ShmInfo, { shmseg: 0, shmid: id, shmaddr: addr, readOnly: 0 });
    koffi.encode(this.img, 16, 'void*', addr); // XImage.data
    XShmAttach(this.d, info); XSync(this.d, 0); shmctl(id, 0, null); // segment vanishes with the process
    this.frame = Buffer.from(koffi.view(addr, size));
    const op = Buffer.alloc(4), eb = Buffer.alloc(4), er = Buffer.alloc(4);
    XQueryExtension(this.d, 'DAMAGE', op, eb, er); this.evBase = eb.readInt32LE();
    this.dmg = f(Xdmg, L, 'XDamageCreate', ['void*', L, 'int'])(this.d, this.root, 3); // ReportNonEmpty
    this.region = f(Xfix, L, 'XFixesCreateRegion', ['void*', 'void*', 'int'])(this.d, null, 0); XSync(this.d, 0);
  }
  /** Full frame into shared memory (BGRA). */
  grab() { XShmGetImage(this.d, this.root, this.img, 0, 0, 0xffffffffn); return this.frame; }
  private sub = f(Xdmg, 'void', 'XDamageSubtract', ['void*', L, L, L]);
  private fetch = f(Xfix, 'void*', 'XFixesFetchRegion', ['void*', L, 'void*']);
  /** Rectangles the X server says were redrawn since the last call. [] = nothing changed, so no pixels need to be read. */
  damage(): Rect[] {
    let n = XPending(this.d); if (!n) return [];
    while (n-- > 0) XNextEvent(this.d, this.ev);
    this.sub(this.d, this.dmg, 0, this.region);
    const cnt = Buffer.alloc(4), p = this.fetch(this.d, this.region, cnt), c = cnt.readInt32LE(); if (!p) return [];
    const v = Buffer.from(koffi.view(p, c * 8)), out: Rect[] = [];
    for (let i = 0; i < c; i++) out.push({ x: v.readInt16LE(i * 8), y: v.readInt16LE(i * 8 + 2), w: v.readUInt16LE(i * 8 + 4), h: v.readUInt16LE(i * 8 + 6) });
    XFree(p); return out;
  }
}

export class Windows {
  d = open(); root = XDefaultRootWindow(this.d); private atoms = new Map<string, number>();
  private atom(n: string) { let a = this.atoms.get(n); if (!a) { a = Number(XInternAtom(this.d, n, 0)); this.atoms.set(n, a); } return a; }
  private prop(w: any, n: string): Buffer | null {
    const t = Buffer.alloc(8), fm = Buffer.alloc(4), c = Buffer.alloc(8), left = Buffer.alloc(8), p = Buffer.alloc(8);
    if (XGetWindowProperty(this.d, w, this.atom(n), 0, 4096, 0, 0, t, fm, c, left, p)) return null;
    const ptr = p.readBigUInt64LE(), cnt = Number(c.readBigUInt64LE()); if (!ptr) return null;
    const bytes = cnt * (fm.readInt32LE() === 32 ? 8 : fm.readInt32LE() / 8);
    const out = Buffer.from(Buffer.from(koffi.view(ptr, bytes))); XFree(ptr); return out;
  }
  list() { const b = this.prop(this.root, '_NET_CLIENT_LIST'); const r: { id: number; title: string; pid: number }[] = [];
    if (b) for (let i = 0; i < b.length; i += 8) { const id = Number(b.readBigUInt64LE(i)); const pid = this.prop(id, '_NET_WM_PID');
      r.push({ id, title: (this.prop(id, '_NET_WM_NAME') ?? this.prop(id, 'WM_NAME') ?? '').toString(), pid: pid?.length ? Number(pid.readBigUInt64LE()) : 0 }); } return r; }
  active() { const b = this.prop(this.root, '_NET_ACTIVE_WINDOW'); return b?.length ? Number(b.readBigUInt64LE()) : 0; }
  async activate(id: number, timeoutMs = 1000) {
    const e = Buffer.alloc(192); e.writeInt32LE(33, 0); e.writeBigUInt64LE(BigInt(id), 32); e.writeBigUInt64LE(BigInt(this.atom('_NET_ACTIVE_WINDOW')), 40);
    e.writeInt32LE(32, 48); e.writeBigInt64LE(2n, 56);
    XSendEvent(this.d, this.root, 0, 0x180000, e); XFlush(this.d);
    const t = performance.now(); while (this.active() !== id) { if (performance.now() - t > timeoutMs) return false; await new Promise(r => setTimeout(r, 1)); } return true;
  }
}

export type RawInput = { kind: 'move' | 'press' | 'release' | 'keydown' | 'keyup'; source: number; detail: number; t: number };
/** Observes every raw input event together with the device that made it. Does not grab or swallow anything. */
export class RawInputWatch {
  d = open(); private ev = koffi.alloc('uint64', 24); private stopped = false;
  constructor(cb: (e: RawInput) => void) {
    const maj = Buffer.alloc(4), min = Buffer.alloc(4); maj.writeInt32LE(2); min.writeInt32LE(2);
    f(Xi, 'int', 'XIQueryVersion', ['void*', 'void*', 'void*'])(this.d, maj, min);
    const bits = Buffer.alloc(4); for (const e of [13, 14, 15, 16, 17]) bits[e >> 3]! |= 1 << (e & 7);
    const M = koffi.struct({ deviceid: 'int', mask_len: 'int', mask: 'void*' });
    const mask = koffi.alloc(M, 1); koffi.encode(mask, M, { deviceid: 1, mask_len: 4, mask: bits }); // XIAllMasterDevices
    f(Xi, 'int', 'XISelectEvents', ['void*', L, 'void*', 'int'])(this.d, XDefaultRootWindow(this.d), mask, 1); XSync(this.d, 0);
    const kinds: Record<number, RawInput['kind']> = { 13: 'keydown', 14: 'keyup', 15: 'press', 16: 'release', 17: 'move' };
    const fd = f(X, 'int', 'XConnectionNumber', ['void*'])(this.d) as number, poll = f(C, 'int', 'poll', ['void*', 'ulong', 'int']);
    const pfd = koffi.alloc('int', 2); koffi.encode(pfd, 0, 'int', fd); koffi.encode(pfd, 4, 'short', 1);
    const drain = () => { while (XPending(this.d)) { XNextEvent(this.d, this.ev);
      const t = performance.now(), v = new DataView(koffi.view(this.ev, 192));
      if (v.getInt32(0, true) === 35 && XGetEventData(this.d, this.ev)) {
        const p = v.getBigUint64(48, true), r = new DataView(koffi.view(p, 96)), k = kinds[r.getInt32(36, true)];
        // XIRawEvent: type0 serial8 send16 display24 ext32 evtype36 time40 deviceid48 sourceid52 detail56
        if (k) cb({ kind: k, source: r.getInt32(52, true), detail: r.getInt32(56, true), t });
        XFreeEventData(this.d, this.ev);
      } } };
    // poll() sleeps on a libuv thread: wakes at once on input, and at least every 250 ms so the process can exit.
    const loop = () => { if (!this.stopped) poll.async(pfd, 1, 250, () => { drain(); loop(); }); }; loop();
  }
  close() { this.stopped = true; }
}

const XIDeviceInfo = 40; // deviceid0 name8 use16 attachment20 enabled24 num_classes28 classes32
export function devices() { const d = open(), n = Buffer.alloc(4), p = f(Xi, 'void*', 'XIQueryDevice', ['void*', 'int', 'void*'])(d, 0, n); const out: { id: number; name: string }[] = [];
  const v = new DataView(koffi.view(p, XIDeviceInfo * n.readInt32LE()));
  for (let i = 0; i < n.readInt32LE(); i++) out.push({ id: v.getInt32(i * XIDeviceInfo, true), name: koffi.decode(v.getBigUint64(i * XIDeviceInfo + 8, true), 'char', -1) as string }); return out; }
/** Devices that synthetic (XTEST) input arrives from. Everything else is a person. */
export const syntheticIds = () => new Set(devices().filter(d => /XTEST/.test(d.name)).map(d => d.id));

/** Lets go of every mouse button and key the server still thinks is down. Used after a hard kill. */
export function releaseAll() { const d = open(), m = Buffer.alloc(4), j = Buffer.alloc(8), k = Buffer.alloc(32), i = Buffer.alloc(4), released: string[] = [];
  XQueryPointer(d, XDefaultRootWindow(d), j, j, i, i, i, i, m); const mask = m.readUInt32LE();
  const btn = f(Xt, 'int', 'XTestFakeButtonEvent', ['void*', 'uint', 'int', L]), key = f(Xt, 'int', 'XTestFakeKeyEvent', ['void*', 'uint', 'int', L]);
  for (let b = 1; b <= 3; b++) if (mask & (0x80 << b)) { btn(d, b, 0, 0); released.push('button' + b); }
  XQueryKeymap(d, k); for (let c = 8; c < 256; c++) if (k[c >> 3]! & (1 << (c & 7))) { key(d, c, 0, 0); released.push('key' + c); }
  XSync(d, 0); return released; }
export const pointer = (() => { let d: any; return () => { d ??= open(); const j = Buffer.alloc(8), i = Buffer.alloc(4), x = Buffer.alloc(4), y = Buffer.alloc(4), m = Buffer.alloc(4);
  XQueryPointer(d, XDefaultRootWindow(d), j, j, x, y, i, i, m); return { x: x.readInt32LE(), y: y.readInt32LE(), mask: m.readUInt32LE() }; }; })();
export const keycode = (() => { let d: any; return (sym: number) => { d ??= open(); return XKeysymToKeycode(d, sym) as number; }; })();

/** TEST ONLY: plays the owner by sending events from the display's physical mouse/keyboard device, not from XTEST. */
export class FakeOwner {
  d = open(); private mouse: any; private kb: any; private none = Buffer.alloc(4);
  constructor() { const o = f(Xi, 'void*', 'XOpenDevice', ['void*', L]), find = (r: RegExp) => devices().find(x => r.test(x.name))!.id;
    this.mouse = o(this.d, find(/Xvfb mouse/)); this.kb = o(this.d, find(/Xvfb keyboard/)); XSync(this.d, 0); }
  private mo = f(Xt, 'int', 'XTestFakeDeviceMotionEvent', ['void*', 'void*', 'int', 'int', 'void*', 'int', L]);
  private ke = f(Xt, 'int', 'XTestFakeDeviceKeyEvent', ['void*', 'void*', 'uint', 'int', 'void*', 'int', L]);
  nudge(dx = 1, dy = 0) { const a = Buffer.alloc(8); a.writeInt32LE(dx); a.writeInt32LE(dy, 4); this.mo(this.d, this.mouse, 1, 0, a, 2, 0); XSync(this.d, 0); }
  key(code: number, down: boolean) { this.ke(this.d, this.kb, code, down ? 1 : 0, null, 0, 0); XSync(this.d, 0); }
  tap(code: number) { this.key(code, true); this.key(code, false); }
}

/** Types any character over one connection (so order is kept); borrows unused keys for characters not on the keyboard. robotjs garbles these on Linux. */
export class UnicodeKeys { d = open(); private free: number[] = []; private map = new Map<number, number>(); private n = 0; private std = new Map<number, [number, boolean]>(); private shift = keycode(0xffe1);
  private change = f(X, 'int', 'XChangeKeyboardMapping', ['void*', 'int', 'int', 'void*', 'int']); private key = f(Xt, 'int', 'XTestFakeKeyEvent', ['void*', 'uint', 'int', L]);
  constructor() { const per = Buffer.alloc(4), p = f(X, 'void*', 'XGetKeyboardMapping', ['void*', 'uchar', 'int', 'void*'])(this.d, 8, 248, per), k = per.readInt32LE(), v = new BigUint64Array(koffi.view(p, 248 * k * 8));
    for (let c = 0; c < 248; c++) { const row = v.subarray(c * k, c * k + k); if (this.free.length < 16 && !row.some(x => x !== 0n)) this.free.push(c + 8);
      for (const lv of [0, 1]) { const y = Number(row[lv]!); if (y && !this.std.has(y)) this.std.set(y, [c + 8, lv === 1]); } } XFree(p); }
  async type(ch: string) { const cp = ch.codePointAt(0)!, sym = ch === '\n' ? 0xff0d : ch === '\t' ? 0xff09 : cp < 0x100 ? cp : 0x1000000 + cp, std = this.std.get(sym);
    if (std) { if (std[1]) this.key(this.d, this.shift, 1, 0); this.key(this.d, std[0], 1, 0); this.key(this.d, std[0], 0, 0); if (std[1]) this.key(this.d, this.shift, 0, 0); XSync(this.d, 0); return; }
    let c = this.map.get(sym);
    if (!c) { c = this.free[this.n++ % this.free.length]!; for (const [s, k] of this.map) if (k === c) this.map.delete(s); const b = Buffer.alloc(16); b.writeBigUInt64LE(BigInt(sym)); b.writeBigUInt64LE(BigInt(sym), 8);
      this.change(this.d, c, 2, b, 1); XSync(this.d, 0); this.map.set(sym, c); await new Promise(r => setTimeout(r, 15)); } // apps need a moment to learn the new key
    this.key(this.d, c, 1, 0); this.key(this.d, c, 0, 0); XSync(this.d, 0); }
  /** Gives the borrowed keys back. */ close() { const b = Buffer.alloc(16); for (const c of this.free) this.change(this.d, c, 2, b, 1); XSync(this.d, 0); } }
