/** The filters of one piece as text for ffmpeg. Only numbers and our own fixed words go in: no name of a file, no title, nothing a model or a person wrote. */
import { ease, mix, seconds, type Frame, type Part, type Piece, type Rect } from './timeline.ts';

/** A picture that lies on the video: a title or the row of steps, drawn by the browser beforehand. */
export type Layer = { png: string; x: number; y: number; w: number; h: number; /** frames of the finished video */ start: number; end: number; appear: 'rise' | 'fade' | 'none' };
const num = (n: number): string => { if (!Number.isFinite(n)) throw new Error('A number went wrong.'); return Number(n.toFixed(6)).toString(); }, up = (n: number): number => Math.ceil(n / 2) * 2, down = (n: number): number => Math.floor(n / 2) * 2, even = (n: number): number => Math.max(2, Math.round(n / 2) * 2), hex = (c: string): string => { if (!/^#[\da-f]{6}$/i.test(c)) throw new Error('A colour went wrong.'); return `0x${c.slice(1)}`; };
const OUT = 'out_color_matrix=bt709:out_range=tv', NAMED = 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';
/** Phones film in HDR. Taken as it is, that looks grey and flat. */
export const HDR = 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,';

/** Where ffmpeg begins to read: half a picture early, so that rounding never leaves one out or shows one twice at the seam of two pieces. */
export function reading(p: Part, at: number, f: Frame): { ss: number; shift: number } { const t = p.from + seconds(at, f.fps) * p.speed, ss = Math.max(0, t - (p.src!.fps.d / p.src!.fps.n) / 2); return { ss, shift: t - ss }; }
/** Cut out and brought to size, to half a point of the result exactly. */
function standing(r: Rect, box: Rect, s: { w: number; h: number }): string {
  const x = down(r.x), y = down(r.y), w = Math.min(down(s.w), up(r.x + r.w)) - x, h = Math.min(down(s.h), up(r.y + r.h)) - y, k = box.w / r.w, ky = box.h / r.h, W = Math.max(box.w, Math.round(w * k)), H = Math.max(box.h, Math.round(h * ky));
  return `crop=${w}:${h}:${x}:${y},scale=${W}:${H}:flags=lanczos:${OUT},format=yuv444p,crop=${box.w}:${box.h}:${Math.min(W - box.w, Math.max(0, Math.round((r.x - x) * k)))}:${Math.min(H - box.h, Math.max(0, Math.round((r.y - y) * ky)))}:exact=1,format=yuv420p`;
}
/** On the way: everything the camera passes is cut out once, made as large as its closest view needs, and then each picture takes its own part of it, between the points, so nothing trembles. */
function moving(p: Part, span: Part['spans'][number], at: number, box: Rect, s: { w: number; h: number }, f: Frame, one: string): string {
  const { from: a, to: b } = span, x = down(Math.min(a.x, b.x)), y = down(Math.min(a.y, b.y)), w = Math.min(down(s.w), up(Math.max(a.x + a.w, b.x + b.w))) - x, h = Math.min(down(s.h), up(Math.max(a.y + a.h, b.y + b.h))) - y;
  const k = Math.min(box.w / Math.min(a.w, b.w), (2.2 * box.w) / Math.max(a.w, b.w), Math.max(2, box.w / Math.max(a.w, b.w))), W = Math.max(16, even(w * k)), H = Math.max(16, even((h * k * box.h * a.w) / (box.w * a.h)));
  const u = `clip((on+${num(at - span.t0)})/${num(span.t1 - span.t0)},0,1)`, e = span.even ? u : `((1-cos(PI*${u}))/2)`, way = (from: number, to: number, off: number, size: number, whole: string): string => `'${whole}*(${num((from - off) / size)}+${num((to - from) / size)}*${e})'`;
  const l = way(a.x, b.x, x, w, 'W'), r = way(a.x + a.w, b.x + b.w, x, w, 'W'), t = way(a.y, b.y, y, h, 'H'), d = way(a.y + a.h, b.y + b.h, y, h, 'H');
  return `crop=${w}:${h}:${x}:${y},scale=${W}:${H}:flags=lanczos:${OUT},format=yuv444p${one},perspective=x0=${l}:y0=${t}:x1=${r}:y1=${t}:x2=${l}:y2=${d}:x3=${r}:y3=${d}:sense=source:interpolation=linear:eval=frame,scale=${box.w}:${box.h}:flags=area,format=yuv420p`;
}
/** One part from frame `at` on. `i`: the number of its input. Ends in [name]. */
function seen(p: Part, at: number, frames: number, i: number, name: string, f: Frame, ground: string): string[] {
  const rate = `${f.fps.n}/${f.fps.d}`, size = `${f.w}x${f.h}`; if (p.what === 'colour') return [`color=c=${hex(p.colour!)}:s=${size}:r=${rate},format=yuv420p,${NAMED}[${name}]`];
  const s = p.src!, span = p.spans.find((x) => at >= x.a && at < x.b) ?? p.spans.at(-1)!, flat = p.what === 'still', stands = Math.abs(span.from.x - span.to.x) + Math.abs(span.from.y - span.to.y) + Math.abs(span.from.w - span.to.w) < 0.01;
  // A file that names no colours gets the ones that players take for its size.
  const colours = s.hdr ? HDR : flat ? '' : `setparams=colorspace=${s.matrix ?? (s.h < 720 ? 'smpte170m' : 'bt709')}${s.full ? ':range=pc' : ''},`, turn = ['', 'transpose=clock,', 'hflip,vflip,', 'transpose=cclock,'][s.turn]!;
  // Faster than life several pictures of the file fall on one of the result: the first of them is taken, or every cut would show one that is a little too late.
  const time = flat ? '' : `setpts=(PTS-${num(reading(p, at, f).shift)}/TB)/${num(p.speed)}${p.speed > 1.4 ? `-${num(0.05 * seconds(1, f.fps))}/TB` : ''},fps=fps=${rate}:start_time=0:round=${p.speed > 1.4 ? 'up' : 'near'},tpad=stop_mode=clone:stop=-1,`, loop = flat ? `,loop=loop=-1:size=1:start=0,setpts=N/(${rate})/TB` : '';
  // Many photos have an odd number of points. One line less is not seen.
  const src = `[${i}:v]${turn}${flat ? 'format=gbrp,' : ''}${colours}`, view = stands ? standing(span.from, p.box, s) + loop : moving(p, span, at, p.box, s, f, loop);
  if (p.fit === 'fill') return [`${src}${time}${view},${NAMED},setsar=1[${name}]`];
  if (p.fit === 'window' || (p.box.w >= f.w && p.box.h >= f.h)) return [`${src}${time}${view},pad=${f.w}:${f.h}:${p.box.x}:${p.box.y}:color=${hex(ground)},${NAMED},setsar=1[${name}]`];
  const w = even(f.w / 8), h = even(f.h / 8);
  return [`${src}${time}split[${name}a][${name}b]`, `[${name}b]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=area:${OUT},crop=${w}:${h},format=yuv420p,gblur=sigma=5,lutyuv=y=val*0.55:u='(val-128)*0.8+128':v='(val-128)*0.8+128',scale=${f.w}:${f.h}:flags=bicubic${loop}[${name}g]`, `[${name}a]${view}[${name}v]`, `[${name}g][${name}v]overlay=${p.box.x}:${p.box.y}:format=yuv420,${NAMED},setsar=1[${name}]`];
}
/** All of one piece: what is seen, the change to the next clip, and the titles on top. Inputs: the part, the part that comes in, then the layers. */
export function chain(piece: Piece, layers: Layer[], f: Frame, ground: string): string {
  const out: string[] = [], rate = `${f.fps.n}/${f.fps.d}`; let i = 0; const use = (p: Part): number => (p.what === 'colour' ? -1 : i++);
  out.push(...seen(piece.from[0], piece.from[1], piece.frames, use(piece.from[0]), 'a', f, ground)); let last = 'a';
  if (piece.over) { const o = num(seconds(piece.done, f.fps)); out.push(...seen(piece.over[0], piece.over[1], piece.frames, use(piece.over[0]), 'b', f, ground), `[b]format=yuva420p,setpts=PTS+${o}/TB,fade=t=in:st=0:d=${num(seconds(piece.over[0].fade, f.fps))}:alpha=1,setpts=PTS-${o}/TB[c]`, '[a][c]overlay=format=yuv420[ab]'); last = 'ab'; }
  for (const [k, l] of layers.entries()) {
    const o = seconds(piece.start - l.start, f.fps), long = seconds(l.end - l.start, f.fps), soft = l.appear === 'none' ? 0 : Math.min(0.3, long / 3), out0 = l.appear === 'none' ? 0 : Math.min(0.2, long / 3), from = Math.max(0, l.start - piece.start), to = Math.min(piece.frames, l.end - piece.start) - 1;
    out.push(`[${i++}:v]scale=${OUT},format=yuva420p,loop=loop=-1:size=1:start=0,setpts=N/(${rate})/TB+${num(o)}/TB${soft ? `,fade=t=in:st=0:d=${num(soft)}:alpha=1,fade=t=out:st=${num(long - out0)}:d=${num(out0)}:alpha=1` : ''},setpts=PTS-${num(o)}/TB[t${k}]`);
    out.push(`[${last}][t${k}]overlay=x=${l.x}:y=${l.appear === 'rise' ? `'${l.y}+${Math.round(f.h * 0.02)}*pow(1-clip((t+${num(o)})/0.35,0,1),3)'` : l.y}:format=yuv420:enable='between(n,${from},${to})'[l${k}]`); last = `l${k}`;
  }
  out.push(`[${last}]${NAMED},format=yuv420p[v]`); return out.join(';\n');
}
/** Where the camera is at one frame, for tests and for the words that tell what was done. */
export const viewAt = (p: Part, at: number): Rect => { const s = p.spans.find((x) => at >= x.a && at < x.b) ?? p.spans.at(-1)!; return mix(s.from, s.to, ease((at - s.t0) / (s.t1 - s.t0), s.even)); };
