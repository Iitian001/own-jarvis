/** Small still pictures of the figures for the list in Settings, without the graphics chip: a second big picture would cost as much as the first. */
import type { ShapeId } from '../../../shared/settings.ts';
import type { V3 } from './mind.ts';
import { FIGURES, stand } from './shapes.ts';

const N = 2600, made = new Map<ShapeId, { p: V3; b: number; warm: number }[]>();
/** The threads of the first look at rest, as points: the same rule as in cosmos-shaders.ts. */
function threads(): { p: V3; b: number; warm: number }[] {
  const out: { p: V3; b: number; warm: number }[] = [], c = Math.cos(.52), s = Math.sin(.52), d = Math.cos(-.24), e = Math.sin(-.24);
  for (let i = 0; i < 110; i++) { const sh = ((i * .7548) % 1) ** .65, len = .42 + .94 * sh, phi = ((i * .618034) % 1) * Math.PI * 2; for (let k = 1; k < 40; k++) { const t = k / 40, th = Math.PI * (.025 + .95 * t), r = len * Math.sin(th) ** 1.28, a = phi + (t - .5) * (1.2 + sh * 1.1), x = r * Math.sin(th) * Math.cos(a), y = r * Math.cos(th) * 1.02, z = r * Math.sin(th) * Math.sin(a), v = c * y + s * z, w = -s * y + c * z; out.push({ p: [(d * x + e * v) * .82, (-e * x + d * v) * .82, w], b: .5, warm: .5 * (.5 + w) }); } }
  return out;
}
function points(id: ShapeId): { p: V3; b: number; warm: number }[] {
  const had = made.get(id); if (had) return had; let l: { p: V3; b: number; warm: number }[] = [];
  if (id === 'cosmos') l = threads(); else { const f = FIGURES[id], s = f.make(N, 0, 2), m = stand(f, 0); for (let i = 0; i < N; i++) { if (s.glow[i]! < 0) continue; const at = (a: Float32Array): V3 => { const x = a[i * 3]!, y = a[i * 3 + 1]!, z = a[i * 3 + 2]!; return [m[0]! * x + m[1]! * y + m[2]! * z, m[3]! * x + m[4]! * y + m[5]! * z, m[6]! * x + m[7]! * y + m[8]! * z]; }, n = at(s.nor), flat = Math.hypot(...n) < .1; if (!flat && n[2] < -.1) continue; l.push({ p: at(s.pos), b: s.w[i]! * (flat ? .8 : .35 + .65 * Math.max(0, n[2] * .5 + n[1] * .5 + (1 - Math.abs(n[2])) * .6)), warm: s.glow[i]! }); } }
  made.set(id, l); return l;
}
export function drawSmall(cv: HTMLCanvasElement, id: ShapeId): void {
  const box = cv.getBoundingClientRect(), k = Math.min(2, devicePixelRatio), w = cv.width = Math.max(1, Math.round((box.width || 120) * k)), h = cv.height = Math.max(1, Math.round((box.height || 76) * k)), g = cv.getContext('2d'); if (!g) return;
  const css = getComputedStyle(cv), cool = css.color, warm = css.getPropertyValue('--accent') || cool, r = Math.min(w * .44, h * .52); g.clearRect(0, 0, w, h);
  for (const q of points(id)) { if (Math.hypot(...q.p) > 1.4) continue; const z = 3.4 / (3.4 - q.p[2]), hot = q.warm > .3; g.globalAlpha = Math.min(1, .12 + q.b * .8); g.fillStyle = hot ? warm : cool; const d = k * (hot ? 1.1 : .85); g.fillRect(w / 2 + q.p[0] * r * z - d / 2, h / 2 - q.p[1] * r * z - d / 2, d, d); } g.globalAlpha = 1;
}
