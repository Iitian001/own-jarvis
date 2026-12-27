/** A pretend Blender for tests: the window has no controls, only a picture, and it takes keys as Blender does. It draws letters of its own, so nothing here depends on a font. TESTS ONLY. */
import { FakeDesk, type FakeWin } from '../screen/fake-desk.ts';
import type { Msg } from '../../server/screen/hands.ts';
import { writeJpeg } from '../stage/picture.ts';

type RGB = [number, number, number]; const W = 1280, H = 960, VIEW: RGB = [63, 63, 63], BOX: RGB = [24, 24, 24], MARK: RGB = [71, 114, 179], INK: RGB = [230, 230, 230];
export type Thing = { kind: string; at: [number, number, number]; size: number; smooth?: boolean; colour?: string[] };
const CHAR: Record<string, string> = { space: ' ', period: '.', minus: '-', comma: ',' }, PATH = 'C:\\Program Files\\Blender Foundation\\Blender 5.0\\blender.exe';

export class PretendBlender extends FakeDesk {
  things: Thing[] = [{ kind: 'Cube', at: [0, 0, 0], size: 1 }]; picked = 0; /** what was done, by Blender's own names */ did: string[] = []; /** the keys as they came, without Esc */ keys: string[] = [];
  /** what the search shows for a name that was typed, when it is not that name */ lies?: (typed: string) => string; /** a tool never begins */ deaf = false; /** an entry does nothing */ dead = false; /** the thing hangs on another one: a line may not move it */ hangs = false; /** that key does nothing here */ stuckKey = ''; /** the console says nothing */ mute = false; /** what is on the clipboard */ paper = ''; /** every text that was run in the console */ ran: string[] = []; /** before each key: a test does something */ before?: (key: string, n: number) => void;
  private px = Buffer.alloc(W * H * 4); private search?: string; private con?: string; private tool?: { key: string; text: string }; private sign = ''; private at: [number, number] = [0, 0]; private pressed = 0; readonly bw: FakeWin;
  constructor(title = '(Unsaved) - Blender 5.0', path = PATH) { super(); this.bw = this.win('blender.exe', title, [], { path, rect: [0, 0, W, H] }); this.web = { open: () => {}, key: (k) => { if (this.front !== this.bw) return false; this.press(k); return true; } }; }
  private press(k: string): void {
    this.before?.(k, this.pressed++); if (k !== 'esc') this.keys.push(k); const c = CHAR[k] ?? (/^shift\+[a-z]$/.test(k) ? k.at(-1)!.toUpperCase() : k.length === 1 ? k : undefined);
    if (this.search !== undefined) { if (k === 'esc') this.search = undefined; else if (k === 'enter') { const s = this.shows(this.search); this.search = undefined; this.run(s); } else if (c) this.search += c; return; }
    if (this.tool) { if (k === 'esc') this.tool = undefined; else if (k === 'enter') { const t = this.tool; this.tool = undefined; this.apply(t); } else this.tool.text += c ?? `<${k}>`; return; }
    if (k === this.stuckKey) return; if (k === 'shift+f4') { this.con = ''; return; } if (/^shift\+f\d+$/.test(k)) { this.con = undefined; return; }
    if (k !== 'f3' && this.con !== undefined && this.at[1] > H * 0.92) { if (k === 'shift+enter') this.con = ''; else if (k === 'ctrl+v') this.con += this.paper; else if (k === 'enter') { const t = this.con; this.con = ''; this.python(t); } else this.con += c ?? ''; return; }
    if (k === 'f3') this.search = ''; else if (/^(g|r|s|shift\+d)$/.test(k) && !this.deaf) this.tool = { key: k, text: '' }; else if (/^(x|delete)$/.test(k)) this.did.push('asked to delete');
  }
  /** Not Python: it knows the lines for a colour and for smooth, and answers like the real one. */
  private python(t: string): void {
    this.ran.push(t); if (this.mute) return; const id = /'JV1','([0-9a-f]{12})'/.exec(t)?.[1], c = /_c\(o,\(([\d.]+),([\d.]+),([\d.]+),1\)\) for o/.exec(t), o = this.things[this.picked]; if (o && c) o.colour = c.slice(1); if (o && /use_smooth',\[True\]/.test(t)) o.smooth = true; const f0 = this.things[this.picked], first = f0 ? ',' + [...f0.at, f0.size, f0.size, f0.size, 0, 0, 0].join(',') : '', mv = /o\.location\+Vector\(\(([-\d.]+),([-\d.]+),([-\d.]+)\)/.exec(t), sz = /zip\(o\.scale,\(([\d.]+)/.exec(t); if (f0 && !this.dead && !this.hangs && mv) f0.at = f0.at.map((v, i) => v + +mv[i + 1]!) as Thing['at']; if (f0 && !this.dead && sz) f0.size *= +sz[1]!; const old = this.things.length, add = this.dead ? null : /primitive_(\w+?)_add/.exec(t), size = /C\.object\.scale=\((\d+)/.exec(t), dye = /_c\(C\.object,\(([\d.]+),([\d.]+),([\d.]+),1\)\)/.exec(t); if (add) { this.things.push({ kind: add[1] === 'uv_sphere' ? 'Sphere' : 'Cube', at: [0, 0, 0], size: +size![1]!, smooth: /\[True\]\*/.test(t), colour: dye!.slice(1) }); this.picked = this.things.length - 1; } const nine = (x?: Thing): string => (x ? ',' + [...x.at, x.size, x.size, x.size, 0, 0, 0].join(',') : ''), was = `${old},0,0,0${first}`, n = `${this.things.length},0,0,0${nine(this.things[this.picked])}`, z = '0.0000';
    this.paper = ['JV1', id, '', '1', 'OBJECT', '1', '250', 'DOPESHEET_EDITOR', 'SOLID', 'PERSP', was, n, '0,0,0', '0', this.things.map((x, i) => [Buffer.from(x.kind).toString('hex'), 'MESH', i === this.picked ? 1 : 0, i === this.picked ? 1 : 0, ...x.at.map((v) => v.toFixed(4)), z, z, z, x.size, x.size, x.size, ...(x.colour ? [...x.colour, 0, 0.5] : ['-', '-', '-', '-', '-']), x.smooth ? 1 : 0, 0, 0, '-'].join(',')).join(';')].join('|');
  }
  private shows(t: string): string { const c = this.con !== undefined && this.at[1] > H * 0.92; return this.lies?.(t) ?? (t.startsWith('Console') !== c ? 'Nothing Like It' : t); }
  private run(e: string): void {
    if (e === 'Console Clear Line') { this.con = ''; return; } if (this.dead || e === 'Nothing Like It') return; this.did.push(e); const add = /^Add Mesh (.+)$/.exec(e); this.sign = add ? `Add ${add[1]}` : e.split(' ').slice(1).join(' ');
    if (add) { this.things.push({ kind: add[1]!, at: [0, 0, 0], size: 1 }); this.picked = this.things.length - 1; } if (e === 'Object Shade Smooth') this.things[this.picked]!.smooth = true; if (e === 'Object Transform Move') this.tool = { key: 'g', text: '' }; if (e === 'Object Delete') { this.things.splice(this.picked, 1); this.picked = -1; }
  }
  private apply({ key, text }: { key: string; text: string }): void { const o = this.things[this.picked]!, m = /^([xyz])?(-?[\d.]+)$/.exec(text); this.did.push(`${key} ${text}`); if (key === 'shift+d') { this.things.push({ ...o, at: [...o.at] }); this.picked = this.things.length - 1; } const t = this.things[this.picked]!; if (m && (key === 'g' || key === 'shift+d')) t.at['xyz'.indexOf(m[1] ?? 'x')]! += +m[2]!; if (m && key === 's') t.size *= +m[2]!; this.sign = key === 's' ? 'Resize' : 'Move'; }

  /* ---------- the picture ---------- */
  private box(x: number, y: number, w: number, h: number, [r, g, b]: RGB): void { for (let j = Math.max(0, y | 0); j < Math.min(H, (y + h) | 0); j++) for (let i = Math.max(0, x | 0); i < Math.min(W, (x + w) | 0); i++) { const p = (j * W + i) * 4; this.px[p] = b; this.px[p + 1] = g; this.px[p + 2] = r; } }
  /** Letters that look different from each other, made from their number. */
  private text(s: string, x: number, y: number, c: RGB = INK): number { for (const ch of s) { if (ch === ' ') { x += 6; continue; } let n = (ch.codePointAt(0)! * 2654435761) >>> 0; for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) { n = (Math.imul(n, 1103515245) + 12345) >>> 0; if (!((n >>> 16) & 7) || i === j % 3) this.box(x + i * 2, y + j * 2, 2, 2, c); } x += 7; } return x; }
  private draw(): void {
    this.box(0, 0, W, H, VIEW); this.box(0, H * 0.96, W, H * 0.04, BOX); this.box(1000, 0, 280, H * 0.96, [48, 48, 48]);
    for (const [i, o] of this.things.entries()) { const s = 40 * o.size, x = 480 + o.at[0] * 30, y = 420 - o.at[2] * 30 + o.at[1] * 12; if (i === this.picked) this.box(x - s / 2 - 3, y - s / 2 - 3, s + 6, s + 6, [240, 150, 40]); this.box(x - s / 2, y - s / 2, s, s, o.smooth ? [200, 200, 200] : [150, 150, 150 - i * 7]); }
    if (this.sign) { this.box(20, 860, 260, 30, [40, 40, 40]); this.text(this.sign, 40, 870); } this.text(this.tool ? 'Confirm Cancel X Axis Y Axis Z Axis' : 'Select Rotate View', 20, 936); if (this.tool) this.text(`D ${this.tool.text || '0 m'}`, 30, 78);
    if (this.con !== undefined) { this.box(0, H * 0.89, 1000, H * 0.07, [20, 20, 20]); this.text('View Console', 40, 868); } else this.text('Playback Keying Marker', 40, 868);
    if (this.search !== undefined) { const x = this.at[0] - 100, y = Math.min(this.at[1] - 20, H - 270); this.box(x, y, 518, 262, BOX); this.box(x + 8, y + 8, 502, 22, [34, 34, 34]); this.box(x + 14, y + 14, 8, 8, INK); this.text(this.search, x + 36, y + 14); if (this.search) { this.box(x + 4, y + 38, 510, 22, MARK); this.text(this.shows(this.search).replace(/(UV Sphere|Clear Line|Shade Smooth|Cube Global)|( )/g, (_, name?: string) => name ?? '  '), x + 14, y + 44); this.text('Something  Else', x + 14, y + 68, [150, 150, 150]); } }
  }
  override async ask(op: string, m: Msg = {}): Promise<Msg> {
    if (op !== 'shot' || !Array.isArray(m.rect)) return super.ask(op, m); await new Promise((r) => setImmediate(r)); this.draw(); const [x, y, w, h] = m.rect as [number, number, number, number]; if (!m.half) return { jpeg: writeJpeg(this.px, W * 4, x, y, w, h, 92).toString('base64'), w, h, rect: m.rect, mode: 'fake' };
    const a = w >> 1, b = h >> 1, o = Buffer.alloc(a * b * 4); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) for (let c = 0; c < 3; c++) { const p = ((y + j * 2) * W + x + i * 2) * 4 + c; o[(j * a + i) * 4 + c] = (this.px[p]! + this.px[p + 4]! + this.px[p + W * 4]! + this.px[p + W * 4 + 4]!) >> 2; } return { jpeg: writeJpeg(o, a * 4, 0, 0, a, b, 92).toString('base64'), w: a, h: b, rect: m.rect, mode: 'fake' };
  }
  override async do(steps: Msg[], m: Msg = {}): Promise<Msg> { if (steps.length && steps.every((s) => s.do === 'move')) { if (this.stopped || this.paused) return { ok: false, done: 0, fail: { err: this.stopped ? 'stopped' : 'paused', at: 0 } }; this.at = [steps.at(-1)!.x as number, steps.at(-1)!.y as number]; return { ok: true, done: steps.length }; } return super.do(steps, m); }
}
