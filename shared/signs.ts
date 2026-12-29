/** What a hand in front of the camera means. Only points of one hand come in here, never a picture. Everything is measured in hands (wrist to middle knuckle = 1), so it does not matter how near the owner sits.
 * A few signs only, made on purpose: each has to be held or drawn in one go, and after each the hand has to start again. None of them can say yes to a question: there is no such sign. */
export const SIGNS = ['stop', 'next', 'back', 'scroll', 'left', 'right', 'full', 'down'] as const;
export type Sign = (typeof SIGNS)[number];
export type Pose = 'open' | 'two' | 'pinch' | 'none';
export type Point = { x: number; y: number };
export type Made = { sign: Sign; /** scroll: how far, down is more than nothing */ dy?: number };
type At = Point & { t: number };

const HOLD = 800, SWIPE = 420, FAR = 1.4, STILL = .28, NEAR = .055, PULL = 1.1, FREE = .35;
const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** The 21 points as MediaPipe counts them: 0 wrist, 4 thumb, 8 pointing finger, 12 middle, 16 ring, 20 little finger. */
export function poseOf(p: Point[]): { pose: Pose; size: number; at: Point } {
  const w = p[0]!, size = gap(w, p[9]!) || 1e-6, out = (tip: number, mid: number): boolean => gap(p[tip]!, w) > gap(p[mid]!, w) * 1.12, [i, m, r, l] = [out(8, 6), out(12, 10), out(16, 14), out(20, 18)], up = w.y - p[9]!.y > size * .55, at = { x: (p[0]!.x + p[5]!.x + p[9]!.x + p[17]!.x) / 4, y: (p[0]!.y + p[5]!.y + p[9]!.y + p[17]!.y) / 4 };
  if (size < NEAR) return { pose: 'none', size, at }; // somebody far behind the owner
  const touch = gap(p[4]!, p[8]!) / size; if (touch < .32 && gap(p[8]!, w) > size * 1.15) return { pose: 'pinch', size, at: { x: (p[4]!.x + p[8]!.x) / 2, y: (p[4]!.y + p[8]!.y) / 2 } };
  if (i && m && r && l && touch > .55) return { pose: up ? 'open' : 'none', size, at }; if (i && m && !r && !l && up) return { pose: 'two', size, at: { x: (p[8]!.x + p[12]!.x) / 2, y: (p[8]!.y + p[12]!.y) / 2 } }; return { pose: 'none', size, at };
}
/** One hand, picture after picture. x grows to the owner's own right (the picture is turned as in a mirror before), y grows down, both in heights of the picture. */
export class Signs {
  pose: Pose = 'none'; private seen: Pose = 'none'; private since = 0; private lost = 0; private trail: At[] = []; private first: At[] = []; private from?: At; private done = false; private swiped?: { t: number; dir: number }; private left = 0; private last = 0; private size = .2;
  private to(p: Pose, t: number, at?: Point): void { this.pose = p; this.since = t; this.trail = this.first; this.first = []; this.done = false; this.left = 0; this.from = at && { ...at, t }; }
  /** `hand`: undefined when none is seen. */
  see(t: number, hand?: Point[]): Made | undefined {
    const now = hand ? poseOf(hand) : { pose: 'none' as Pose, size: this.size, at: { x: 0, y: 0 } }, dt = Math.min(.2, (t - this.last) / 1000); this.last = t; this.size = now.size;
    // One picture that was read wrong neither begins nor ends a sign.
    if (now.pose !== this.pose) { if (now.pose !== this.seen) { this.seen = now.pose; this.lost = t; this.first = []; } this.first.push({ ...now.at, t }); if (t - this.lost < (this.pose === 'none' ? 60 : 160)) return undefined; this.to(now.pose, t, now.at); return undefined; }
    this.seen = now.pose; this.lost = t; const at = now.at, s = now.size; if (this.pose === 'none') return undefined;
    if (this.pose === 'open') {
      this.trail.push({ ...at, t }); while (this.trail.length && t - this.trail[0]!.t > HOLD) this.trail.shift();
      const quick = this.trail.filter((a) => t - a.t <= SWIPE), a = quick.reduce((b, c) => (Math.abs(at.x - c.x) > Math.abs(at.x - b.x) ? c : b), quick[0]!), dx = (at.x - a.x) / s, dy = (at.y - a.y) / s;
      if (Math.abs(dx) > FAR && Math.abs(dy) < Math.abs(dx) * .6) { const dir = Math.sign(dx), w = this.swiped; this.trail = [{ ...at, t }]; this.done = true; if (w && t - w.t < (dir === w.dir ? 450 : 1300)) { if (dir === w.dir) w.t = t; return undefined; } /* the hand comes back for the next one */ this.swiped = { t, dir }; return { sign: dir < 0 ? 'next' : 'back' }; }
      if (!this.done && t - this.since >= HOLD && this.trail.every((b) => gap(b, at) < STILL * s)) { this.done = true; return { sign: 'stop' }; } return undefined;
    }
    if (this.pose === 'two') { // like a stick: the further from where the fingers came up, the faster
      const d = (at.y - this.from!.y) / s, pull = Math.abs(d) - FREE; if (pull <= 0) { this.left = 0; return undefined; } this.left += Math.sign(d) * Math.min(2600, 500 + pull * 1500) * dt; const dy = Math.trunc(this.left / 100) * 100; if (!dy) return undefined; this.left -= dy; return { sign: 'scroll', dy };
    }
    if (this.done) return undefined; const dx = (at.x - this.from!.x) / s, dy = (at.y - this.from!.y) / s, flat = Math.abs(dx) > Math.abs(dy) * 1.4, tall = Math.abs(dy) > Math.abs(dx) * 1.4;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < PULL || (!flat && !tall)) return undefined; this.done = true; return { sign: flat ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'full' : 'down' };
  }
}
