/** "Download this picture": the address of one picture on a page, found by the name that the owner's browser shows for it. The page is data: it names a file here and nothing else. */
import { parseHTML } from 'linkedom';

const FILE = /\.(?:jpe?g|png|webp)(?:$|[?#])/i, same = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** An address of a picture itself, not of a page. */
export const isPicture = (u: string): boolean => /\.(?:jpe?g|png|webp)$/i.test(new URL(u).pathname);
/** The entries of a srcset, the widest first. An address may hold commas, so it is cut at the size and not at every comma. */
const widest = (set: string): string[] => [...set.matchAll(/(\S+?)(?:\s+(\d+(?:\.\d+)?)([wx]))?\s*(?:,\s|,?$)/g)].map((m) => ({ u: m[1]!, n: Number(m[2] ?? 1) * (m[3] === 'x' ? 1000 : 1) })).sort((a, b) => b.n - a.n).map((x) => x.u);
/** `name`: what the browser calls the picture; `nth`: which one of those with this name, from 0. */
export function pictureOn(html: string, base: string, name: string, nth = 0): string | undefined {
  const { document } = parseHTML(html), q = same(name); if (!q) return undefined;
  const web = (v?: string | null): string | undefined => { try { const u = new URL(v!.trim(), base); return /^https?:$/.test(u.protocol) ? u.href : undefined; } catch { return undefined; } };
  const all = [...document.querySelectorAll('img')], called = (e: Element): string[] => ['alt', 'aria-label', 'title'].map((k) => same(e.getAttribute(k) ?? '')).filter(Boolean);
  const hit = all.filter((e) => called(e)[0] === q), img = hit[nth] ?? hit[0] ?? (name.endsWith('…') ? all.find((e) => called(e)[0]?.startsWith(q)) : undefined); if (!img) return undefined;
  const link = img.closest('a')?.getAttribute('href'), box = img.closest('picture'); if (link && FILE.test(link)) { const u = web(link); if (u) return u; } // the small copy leads to the large one
  const sets = [img, ...(box ? [...box.querySelectorAll('source')].filter((s) => !/avif|svg/i.test(s.getAttribute('type') ?? '')) : [])].flatMap((e) => ['srcset', 'data-srcset'].flatMap((k) => widest(e.getAttribute(k) ?? '')));
  for (const v of [...sets.slice(0, 1), ...['data-original', 'data-full', 'data-src', 'data-lazy-src', 'src'].map((k) => img.getAttribute(k))]) if (v && !/^data:/i.test(v)) { const u = web(v); if (u) return u; } return undefined;
}
