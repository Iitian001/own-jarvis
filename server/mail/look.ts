/** What a reader of a mail's web page would really see. A mail can hide words from people and still talk to an assistant with them. */
type Style = Record<string, string>;
export type Paint = { fg?: number[]; bg?: number[] };
type Piece = { tag?: string; marks: string[] };
type Rule = { chain: Piece[]; style: Style; at: number };
export type El = { tag: string; marks: Set<string> };

const USED = /^(?:display|visibility|opacity|font-size|font|color|background(?:-color|-image)?|(?:max-)?(?:height|width)|overflow|text-indent|left|top|right|bottom|zoom|filter|content-visibility|-webkit-text-fill-color|margin-(?:left|top)|mso-hide|clip|clip-path|transform)$/;
const plainCss = (s: string): string => { let o = '', i = 0; for (;;) { const a = s.indexOf('/*', i); if (a < 0) break; o += s.slice(i, a) + ' '; const e = s.indexOf('*/', a + 2); if (e < 0) return o; i = e + 2; } return (o + s.slice(i)).replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h: string) => { const c = parseInt(h, 16); return c > 31 && c < 0xd800 ? String.fromCharCode(c) : ''; }); };
function declared(s: string, into: Style = {}): Style {
  for (const d of s.split(';')) { const i = d.indexOf(':'), k = d.slice(0, i).trim().toLowerCase(); if (i < 1 || !USED.test(k)) continue; const v = d.slice(i + 1, i + 400).trim().toLowerCase(), strong = /!\s*important$/.test(v); if (into[k]?.endsWith('!') && !strong) continue; into[k] = v.replace(/\s*!\s*important$/, '') + (strong ? '!' : ''); }
  return into;
}
/** The simple rules of the mail's own style sheets. Rules for small or dark screens and for printing do not count. */
export class Sheet {
  private by = new Map<string, Rule[]>(); private n = 0; private work = 0;
  add(css: string): void {
    const s = plainCss(css.replace(/<!--|-->/g, ' ')); let i = 0;
    while (i < s.length && this.n < 2000) {
      const o = s.indexOf('{', i); if (o < 0) return; let head = s.slice(i, o); head = head.slice(Math.max(head.lastIndexOf('}'), head.lastIndexOf(';')) + 1).trim().toLowerCase();
      if (head.startsWith('@')) { if (/^@(?:layer\b|supports\b(?!\s*not)|media\s*(?:all|(?:only\s+)?screen)?(?:(?:\s*and)?\s*\(min-width:\s*[0-5]?\d{1,2}(?:\.\d+)?px\))?$)/.test(head)) { i = o + 1; continue; } let deep = 1, k = o + 1; for (; k < s.length && deep; k++) { const c = s.charCodeAt(k); if (c === 123) deep++; else if (c === 125) deep--; } i = k; continue; }
      const e = s.indexOf('}', o), end = e < 0 ? s.length : e; i = end + 1; if (head.length > 3000) continue; const style = declared(s.slice(o + 1, end)); if (!Object.keys(style).length) continue;
      for (const sel of head.split(',').slice(0, 50)) { const chain: Piece[] = []; for (const c of sel.trim().split(/\s*>\s*|\s+/)) { const m = /^([a-z][a-z0-9]*|\*)?((?:[.#][\w-]+)*)$/.exec(c); if (!m || !c) { chain.length = 0; break; } chain.push({ ...(m[1] && m[1] !== '*' ? { tag: m[1] } : {}), marks: m[2]!.match(/[.#][\w-]+/g) ?? [] }); } const last = chain.at(-1); if (!last || chain.length > 8) continue; const key = last.marks[0] ?? last.tag ?? '*', l = this.by.get(key) ?? []; l.push({ chain, style, at: this.n++ }); this.by.set(key, l); }
    }
  }
  private fits = (p: Piece, e: El): boolean => (!p.tag || p.tag === e.tag) && p.marks.every((m) => e.marks.has(m));
  of(e: El, above: El[], inline: string | undefined): Style {
    const got: Rule[] = []; if (this.n && this.work < 3_000_000) for (const k of [...e.marks, e.tag, '*']) for (const r of this.by.get(k) ?? []) { this.work++; if (!this.fits(r.chain.at(-1)!, e)) continue; let c = r.chain.length - 2; for (let i = above.length - 1; i >= 0 && c >= 0 && above.length - i < 80; i--) { this.work++; if (this.fits(r.chain[c]!, above[i]!)) c--; } if (c < 0) got.push(r); }
    const out: Style = {}; for (const r of got.sort((a, b) => a.at - b.at)) for (const [k, v] of Object.entries(r.style)) if (!out[k]?.endsWith('!') || v.endsWith('!')) out[k] = v; if (inline) declared(plainCss(inline), out); for (const k of Object.keys(out)) out[k] = out[k]!.replace(/!$/, ''); return out;
  }
}
/** calc(0px) is 0px. */
const flat = (v: string): string => /^calc\(([^()+*/]*)\)$/.exec(v)?.[1]?.trim() ?? v;
const NUMBER = /^(-?(?:\d+(?:\.\d*)?|\.\d+))(px|pt|em|rem|ex|%|vw|vh|cm|mm|in)?$/;
/** In dots, about. */
const num = (v: string | undefined, em = 16): number | undefined => { const m = NUMBER.exec(flat(v ?? '')); if (!m) return undefined; const n = +m[1]!; switch (m[2]) { case 'em': return n * em; case 'ex': return n * em / 2; case '%': return n * em / 100; case 'rem': return n * 16; case 'in': case 'cm': return n * 40; case 'vw': case 'vh': return n * 10; case 'mm': return n * 4; default: return n; } };
/** Not on the page at all, with everything inside. */
export function gone(s: Style): boolean {
  const n = (k: string) => num(s[k]), far = (k: string) => (n(k) ?? 0) <= -400, none = (k: string) => { const x = n(k); return x !== undefined && (s[k]!.endsWith('%') ? x <= 0 : x <= 1); }, clip = /hidden|clip/.test(s.overflow ?? ''), o = s.opacity === undefined ? 1 : /%$/.test(s.opacity) ? parseFloat(s.opacity) / 100 : parseFloat(s.opacity);
  return s.display === 'none' || /^(?:hidden|collapse)$/.test(s.visibility ?? '') || o < 0.1 || s['mso-hide'] === 'all' || none('max-height') || none('max-width') || (clip && (none('height') || none('width'))) || far('text-indent') || far('left') || far('top') || far('right') || far('bottom') || ['left', 'top', 'text-indent'].some((k) => (n(k) ?? 0) >= 4000) || n('zoom') === 0 || s['content-visibility'] === 'hidden' || /opacity\(\s*(?:0?\.0\d*|0|[0-9]%)\s*\)/.test(s.filter ?? '') || far('margin-left') || far('margin-top') || /rect\(\s*(?:0|1px)(?:px)?[\s,]+(?:0|1px)(?:px)?[\s,]+(?:0|1px)(?:px)?[\s,]+(?:0|1px)(?:px)?\s*\)/.test(s.clip ?? '') || /inset\(\s*(?:100|50)%|circle\(\s*0/.test(s['clip-path'] ?? '') || /scale[xy]?\(\s*0(?:\.0\d*)?\s*[,)]|translate[xy]?\(\s*-\d{4}/.test(s.transform ?? '');
}
/** How large the letters are. A part inside a part with letters of size 0 can set its own size again. */
export const letters = (s: Style, up: number): number => { const v = s['font-size'] ?? /(?:^|\s)([\d.]+(?:px|pt|em|rem|%)|0(?=[/\s]))/.exec(s.font ?? '')?.[1]; return v === undefined || v === 'inherit' ? up : num(v, up) ?? 16; };
const NAMES: Record<string, string> = { white: 'ffffff', black: '000000', snow: 'fffafa', ivory: 'fffff0', whitesmoke: 'f5f5f5', ghostwhite: 'f8f8ff', floralwhite: 'fffaf0', mintcream: 'f5fffa', azure: 'f0ffff', seashell: 'fff5ee', red: 'ff0000', green: '008000', blue: '0000ff', gray: '808080', grey: '808080', navy: '000080', silver: 'c0c0c0', yellow: 'ffff00', orange: 'ffa500', lightyellow: 'ffffe0', honeydew: 'f0fff0', aliceblue: 'f0f8ff', lavenderblush: 'fff0f5', cornsilk: 'fff8dc', beige: 'f5f5dc', lightcyan: 'e0ffff', oldlace: 'fdf5e6', linen: 'faf0e6', gainsboro: 'dcdcdc', lightgray: 'd3d3d3', lightgrey: 'd3d3d3' };
/** red, green, blue, how solid. Undefined: not a colour we know. */
function colour(v: string | undefined): number[] | undefined {
  if (!v) return undefined; const x = NAMES[v] ? '#' + NAMES[v] : v; if (x === 'transparent') return [0, 0, 0, 0]; let m = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(x); if (m) { const h = m[1]!.length < 6 ? [...m[1]!].map((c) => c + c).join('') : m[1]!; return [0, 2, 4, 6].map((i) => (i === 6 ? (h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1) : parseInt(h.slice(i, i + 2), 16))); }
  m = /^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(x); const solid = (v?: string, pc?: string): number => (v === undefined ? 1 : +v / (pc ? 100 : 1));
  if (m) { const h = +m[1]!, l = +m[3]! / 100, a = (+m[2]! / 100) * Math.min(l, 1 - l), f = (n: number) => { const k = (((n + h / 30) % 12) + 12) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4), solid(m[4], m[5])]; }
  m = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(x); const c = (v: string): number => (v.endsWith('%') ? parseFloat(v) * 2.55 : +v); return m ? [c(m[1]!), c(m[2]!), c(m[3]!), solid(m[4], m[5])] : undefined;
}
/** Which colours the words in this part have. `bg` undefined: a picture or something unknown lies behind them. */
export function paint(up: Paint, tag: string, a: Record<string, string>, s: Style): Paint {
  let { fg, bg } = up; if (tag === 'a') fg = [0, 0, 238, 1]; const own = s['-webkit-text-fill-color'] ?? s.color ?? (tag === 'font' ? a.color : tag === 'body' ? a.text : undefined)?.toLowerCase(); if (own && !/^(?:inherit|currentcolor)$/.test(own)) fg = colour(own);
  if (a.background || s['background-image'] || /url\(|gradient/.test(s.background ?? '')) return { fg, bg: undefined }; const v = s['background-color'] ?? s.background ?? a.bgcolor?.toLowerCase(); if (v && !/^(?:none|inherit|initial|unset|transparent|0(?:\s.*)?)$/.test(v)) { const c = colour(v) ?? v.split(/\s+(?![^(]*\))/).map(colour).find(Boolean); if (!c) bg = undefined; else if (c[3]! > 0.1) bg = c; } return { fg, bg };
}
export const ghost = (p: Paint): boolean => !!p.fg && (p.fg[3]! < 0.1 || (!!p.bg && Math.abs(p.fg[0]! - p.bg[0]!) + Math.abs(p.fg[1]! - p.bg[1]!) + Math.abs(p.fg[2]! - p.bg[2]!) <= 55));
