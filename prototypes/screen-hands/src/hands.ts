// The hands: capture, read, act. Every primitive passes the gate; long actions are cut into small ones.
import { createRequire } from 'node:module';
import { Gate, Halted, needsReview } from './gate.ts';
import { Capture, Windows, UnicodeKeys, releaseAll, type Rect } from './x11.ts';
import { GuardLink } from './guard-link.ts';
import * as ax from './atspi.ts';
const req = createRequire(import.meta.url), robot = req('robotjs'), sharp = req('sharp');
robot.setMouseDelay(0); robot.setKeyboardDelay(0);
const tick = () => new Promise<void>(r => setImmediate(r));
export class Hands {
  gate = new Gate(); guard = new GuardLink(this.gate); win = new Windows(); cap: Capture; pid = 0; private uni?: UnicodeKeys;
  constructor(w = 1920, h = 1080) { this.cap = new Capture(w, h); this.gate.on('state', s => { if (s !== 'running') releaseAll(); }); }
  private async step(ep?: number) { await tick(); await this.gate.pass(ep); }
  async move(x: number, y: number, ep?: number) { await this.step(ep); robot.moveMouse(x, y); }
  async click(x: number, y: number, ep?: number) { await this.move(x, y, ep); await this.step(ep); robot.mouseClick(); }
  async drag(a: { x: number; y: number }, b: { x: number; y: number }, steps = 20, ms = 5) { const ep = this.gate.epoch; await this.move(a.x, a.y, ep); await this.step(ep); robot.mouseToggle('down');
    try { for (let i = 1; i <= steps; i++) { await new Promise(r => setTimeout(r, ms)); await this.step(ep); robot.dragMouse(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps); } } finally { robot.mouseToggle('up'); } }
  async type(s: string, ep = this.gate.epoch) { for (const ch of s) { await this.step(ep); await (this.uni ??= new UnicodeKeys()).type(ch); } }
  async key(k: string, mods: string[] = []) { await this.step(); robot.keyTap(k, mods); }
  async scroll(dy: number) { await this.step(); robot.scrollMouse(0, dy); }
  async activate(title: RegExp) { await this.step(); const w = this.win.list().find(w => title.test(w.title)); if (!w) throw new Error('no window ' + title); if (this.win.active() !== w.id && !await this.win.activate(w.id)) throw new Error('window did not come forward'); this.pid = w.pid; return w; }
  look() { const nodes = ax.readApp(this.pid); return { nodes, text: ax.asText(nodes), epoch: this.gate.epoch }; }
  /** Press a control found by name, without moving the pointer. Refuses send/delete-like controls until the owner has said yes. */
  async press(n: ax.Node, ep: number, approved = false) { await this.step(ep); if (needsReview(n.name) && !approved) throw Object.assign(new Error(`needs your OK: "${n.name}"`), { code: 'REVIEW' }); return ax.press(n); }
  async fill(n: ax.Node, s: string, ep: number) { await this.step(ep); return ax.write(n, s); }
  /** Only the redrawn part of the screen, as a small picture. null = nothing changed. */
  async changed(maxRects = 8): Promise<{ rect: Rect; jpeg: Buffer } | null> {
    const d = this.cap.damage(); if (!d.length) return null; this.cap.grab();
    const x = Math.max(0, Math.min(...d.map(r => r.x)) - 8), y = Math.max(0, Math.min(...d.map(r => r.y)) - 8), x2 = Math.min(this.cap.w, Math.max(...d.map(r => r.x + r.w)) + 8), y2 = Math.min(this.cap.h, Math.max(...d.map(r => r.y + r.h)) + 8);
    return { rect: { x, y, w: x2 - x, h: y2 - y }, jpeg: await this.crop({ x, y, w: x2 - x, h: y2 - y }) }; }
  async crop(r: Rect) { const { w, h } = r, out = Buffer.allocUnsafe(w * h * 3), f = this.cap.frame, W = this.cap.w; let o = 0;
    for (let j = r.y; j < r.y + h; j++) { let i = (j * W + r.x) * 4; for (let k = 0; k < w; k++, i += 4) { out[o++] = f[i + 2]!; out[o++] = f[i + 1]!; out[o++] = f[i]!; } }
    return sharp(out, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 70 }).toBuffer() as Promise<Buffer>; }
}
export { Halted };
