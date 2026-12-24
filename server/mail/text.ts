import { visible } from '../../shared/index.ts';
import { ghost, gone, letters, paint, Sheet, type El, type Paint } from './look.ts';

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '(c)', reg: '(R)', trade: '(TM)', hellip: '...', ndash: '-', mdash: '-', lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', bull: '*', middot: '*', euro: '€', pound: '£', yen: '¥', cent: '¢', zwnj: '', zwj: '', shy: '', ensp: ' ', emsp: ' ', thinsp: ' ', laquo: '«', raquo: '»', deg: '°', times: 'x', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ntilde: 'ñ', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú' };
export const entities = (s: string): string => (s.includes('&') ? s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));?/gi, (all, d?: string, h?: string, n?: string) => { if (n) return Object.hasOwn(NAMED, n) ? NAMED[n]! : all; const c = d ? +d : parseInt(h!, 16); return (c > 31 || c === 9 || c === 10 || c === 13) && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : ''; }) : s);

/** Words in these are never on the page. `RAW` ends at its own closing tag, whatever stands inside. */
const RAW = new Set(['script', 'style', 'head', 'title', 'textarea', 'iframe', 'noembed', 'noframes', 'xmp']), UNSEEN = new Set(['template', 'svg', 'math', 'object', 'select', 'datalist', 'dialog', 'audio', 'video', 'canvas']);
const VOID = new Set(['br', 'img', 'hr', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr']);
const LINE = new Set(['p', 'div', 'tr', 'table', 'ul', 'ol', 'blockquote', 'section', 'article', 'header', 'footer', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
function attrs(s: string): Record<string, string> { const o: Record<string, string> = {}; let n = 0; for (const m of s.matchAll(/([^\s"'=<>/]{1,60})(?:\s{0,20}=\s{0,20}(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) { if (++n > 60) break; o[m[1]!.toLowerCase()] ??= entities(m[2] ?? m[3] ?? m[4] ?? ''); } return o; }
/** Where a tag ends: a ">" inside quotes does not count. */
function tagEnd(h: string, i: number): number { let q = ''; for (const end = Math.min(h.length, i + 20_000); i < end; i++) { const c = h[i]!; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') return i; } return -1; }

/** The address a link really opens, short enough to read. Nothing but web and mail addresses. */
export function trueLink(href: string): string | undefined { const s = visible(href).replace(/\s+/g, ''); if (/^mailto:/i.test(s)) return s.slice(0, 200); try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined; } catch { return undefined; } }
/** The site that the words of a link name, wherever they do. */
const siteOf = (s: string): string | undefined => /(?:^|[\s(<"']|:\/\/)(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,24})(?=[/?#:@\s)>"',.!]|$)/i.exec(s.slice(0, 300))?.[1]?.toLowerCase();
const goesTo = (real: string): { host?: string; mask: boolean } => { try { const u = new URL(real); return { host: u.hostname.replace(/^www\./, '') || undefined, mask: /^https?:$/.test(u.protocol) && !!(u.username || u.password) }; } catch { return { mask: false }; } };

type Open = El & { hide: boolean; paint: Paint; size: number; link?: { href: string; at: number } };
/** A mail's web page as plain words: what a person would see, and nothing else. Reads once from start to end, opens nothing, runs nothing, loads no picture. */
export function htmlText(html: string): string {
  // eslint-disable-next-line no-control-regex
  const h = html.slice(0, 1_500_000).replace(/[\u0003\u0004]/g, ''), out: string[] = [], open: Open[] = [], sheet = new Sheet(); let i = 0, hidden = 0, broken = 0, left = 0;
  const low = h.toLowerCase(); for (let k = 0; ;) { const m = /<style\b[^>]{0,2000}>/gi; m.lastIndex = k; const x = m.exec(h); if (!x) break; const e = low.indexOf('</style', m.lastIndex); const end = e < 0 ? h.length : e; if (!/\bmedia\s*=\s*["']?\s*(?!all|screen["'\s>])/i.test(x[0])) sheet.add(h.slice(m.lastIndex, end)); k = end; }
  const put = (s: string): void => { if (!hidden) out.push(s); }, top = (): Open | undefined => open.at(-1);
  const words = (s: string): void => { if (hidden || !s) return; const t = top(); if (t && (t.size < 4 || ghost(t.paint))) { left += s.trim().length; if (/^\s|\s$/.test(s)) out.push(' '); } else out.push(s); };
  const shut = (n: number): void => {
    while (open.length > n) { const e = open.pop()!; if (e.hide) hidden--; if (hidden) continue;
      if (e.link) { const said = out.slice(e.link.at).join('').replace(/\s+/g, ' ').trim(), real = trueLink(e.link.href); if (real) { const says = siteOf(said), goes = goesTo(real); if (said.replace(/\/$/, '') !== real.replace(/\/$/, '')) out.push(` <${real}>`); if (goes.host && (goes.mask || (says && says !== goes.host && !goes.host.endsWith('.' + says)))) out.push(` (careful: this link ${says && says !== goes.host ? `says ${says} but ` : 'hides that it '}opens ${goes.host})`); } }
      if (e.tag === 'blockquote') out.push('\n\u0004'); if (LINE.has(e.tag)) out.push('\n'); }
  };
  /** Closes the nearest open one of these, as a browser does. Looks back a little, so a mail of nothing but tags cannot take long. */
  const back = (tags: string[], wall: string[] = []): void => { for (let k = open.length - 1, low = Math.max(0, open.length - 60); k >= low; k--) { if (tags.includes(open[k]!.tag)) return shut(k); if (wall.includes(open[k]!.tag)) return; } };
  while (i < h.length) {
    const lt = h.indexOf('<', i); if (lt < 0) { words(entities(h.slice(i)).replace(/\s+/g, ' ')); break; } if (lt > i) words(entities(h.slice(i, lt)).replace(/\s+/g, ' '));
    if (h.startsWith('<!--', lt)) { const quick = /^<!--(-?)>/.exec(h.slice(lt, lt + 6)); if (quick) { i = lt + quick[0].length; continue; } const e = h.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
    if (h[lt + 1] === '!' || h[lt + 1] === '?') { const e = h.indexOf('>', lt); if (e < 0) break; i = e + 1; continue; }
    const m = /^<(\/?)([a-z][a-z0-9:-]{0,30})/i.exec(h.slice(lt, lt + 40)); if (!m || broken > 200) { words('<'); i = lt + 1; continue; }
    const e = tagEnd(h, lt + m[0].length); if (e < 0) { broken++; i = lt + m[0].length; continue; } i = e + 1; const tag = m[2]!.toLowerCase();
    if (m[1]) { for (let k = open.length - 1, low = Math.max(0, open.length - 100); k >= low; k--) if (open[k]!.tag === tag) { shut(k); break; } if (tag === 'td' || tag === 'th') put(' '); continue; }
    const a = attrs(h.slice(lt + m[0].length, e));
    if (tag === 'br') { put('\n'); continue; }
    if (RAW.has(tag)) { const re = new RegExp(`</${tag}[\\s/>]`, 'gi'); re.lastIndex = i; const x = re.exec(h); if (!x) { if (tag === 'head') continue; break; } const g = h.indexOf('>', x.index); i = g < 0 ? h.length : g + 1; continue; }
    if (LINE.has(tag) || tag === 'hr') back(['p'], ['td', 'th', 'button', 'object', 'table']); else if (tag === 'li') back(['li'], ['ul', 'ol']); else if (tag === 'td' || tag === 'th') back(['td', 'th'], ['table', 'tr']); if (tag === 'tr') back(['tr'], ['table']); if (tag === 'a') back(['a']);
    if (tag === 'hr') { put('\n---\n'); continue; }
    const el: El = { tag, marks: new Set([...(a.class ?? '').split(/\s+/).filter(Boolean).slice(0, 30).map((c) => '.' + c.toLowerCase()), ...(a.id ? ['#' + a.id.trim().toLowerCase()] : [])]) }, s = sheet.of(el, open, a.style), hide = 'hidden' in a || a['aria-hidden'] === 'true' || UNSEEN.has(tag) || gone(s);
    if (tag === 'img') { if (!hide && a.alt?.trim() && a.width !== '0' && a.height !== '0') put(`[picture: ${a.alt.replace(/\s+/g, ' ').slice(0, 120)}]`); continue; }
    if (VOID.has(tag) || (h[e - 1] === '/' && UNSEEN.has(tag))) continue; if (LINE.has(tag)) put('\n'); if (tag === 'li') put('\n- ');
    const up = top(); if (hide) hidden++; else if (tag === 'blockquote') put('\n\u0003'); open.push({ ...el, hide, paint: paint(up?.paint ?? { fg: [0, 0, 0, 1], bg: [255, 255, 255, 1] }, tag, a, s), size: letters(s, up?.size ?? 16), ...(tag === 'a' && a.href ? { link: { href: a.href, at: out.length } } : {}) });
  }
  shut(0); let deep = 0; const all = out.join('');
  // eslint-disable-next-line no-control-regex
  const t = tidy(!all.includes('\u0003') ? all : all.split('\n').map((l) => { deep += (l.match(/\u0003/g) ?? []).length; const d = deep; deep = Math.max(0, deep - (l.match(/\u0004/g) ?? []).length); const x = l.replace(/[\u0003\u0004]/g, '').trim(); return x && d ? `> ${x}` : x; }).join('\n'));
  return left > 15 && t ? `${t}\n\n(Left out: ${left} letters in this mail that a person cannot see.)` : t;
}
export const tidy = (s: string): string => visible(s.replace(/\r\n?/g, '\n')).replace(/\u00a0/g, ' ').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
/** One line, safe to show: no line break or invisible character from outside. */
export const line = (s: string | undefined, n = 200): string => { const x = visible(s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 3) + '...' : x; };
/** The new part of an answer, without the older mails below it. Words written between the quoted lines belong to the answer. */
export function ownPart(t: string): string {
  const l = t.split('\n'), starts = (x: string, i: number): boolean => /^-{2,}\s*(original message|forwarded message|ursprüngliche nachricht|mensaje original|message d'origine)\s*-{2,}$/i.test(x) || /^(on|am|le|el|il) .{6,200}(wrote|schrieb|a écrit|escribió|ha scritto)\s*:$/i.test((x.length < 200 ? x + (/:$/.test(x) ? '' : ' ' + (l[i + 1] ?? '').slice(0, 200)) : x).trim())
    || (/^(?:from|von|de|da|van|प्रेषक)\s?:\s?\S/i.test(x) && l.slice(i + 1, i + 4).some((y) => /^(?:sent|date|gesendet|datum|envoyé|enviado|fecha|inviato|data|verzonden|दिनांक)\s?:/i.test(y)));
  const at = l.findIndex(starts); let own = l; if (at >= 0) { const below = l.slice(at + 1), marked = below.some((x) => x.startsWith('>')); own = [...l.slice(0, at), ...(marked ? below.filter((x, i) => x.startsWith('>') || !/(?:wrote|schrieb|a écrit|escribió|ha scritto)\s*:$/i.test(x) || i > 0) : [])]; }
  const mine = own.filter((x) => !x.startsWith('>')).join('\n').replace(/\n{3,}/g, '\n\n').trim(); return mine || t.slice(0, 2000);
}
