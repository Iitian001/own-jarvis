/** Pure helpers for checked research: quotes are looked up in the real page text by code, and the report's sources are written by code. */
import * as z from 'zod';
import { visible } from '../../shared/index.ts';
import { normalUrl } from '../core/gate.ts';

export const Findings = z.object({
  summary: z.string(),
  claims: z.array(z.object({ text: z.string(), source: z.string(), quote: z.string(), date: z.string().nullable() })),
  problems: z.array(z.string()),
});
export type Findings = z.output<typeof Findings>;
export type Claim = Findings['claims'][number] & { scout: string; web: boolean; /** set by code only */ found?: boolean; why?: string };

export const Plan = z.object({
  title: z.string(),
  finish: z.string(),
  tasks: z.array(z.object({ name: z.string(), task: z.string(), reach: z.enum(['web', 'laptop']) })),
  action: z.string().nullable(),
  actionTools: z.array(z.string()),
});
export type Plan = z.output<typeof Plan>;
export const Review = z.object({ ok: z.boolean(), problems: z.array(z.string()) });

/** Strict JSON Schema for a model's answer. */
export const schemaOf = (s: z.ZodType): object => { const { $schema: _, ...j } = z.toJSONSchema(s) as Record<string, unknown>; return j; };

/** The first JSON object in a reply, checked. Models wrap JSON in fences or add a sentence now and then. */
export function readJson<S extends z.ZodType>(schema: S, text: string, json?: unknown): z.output<S> | undefined {
  const tries: unknown[] = []; if (json && typeof json === 'object') tries.push(json);
  const a = text.indexOf('{'), b = text.lastIndexOf('}'); if (a >= 0 && b > a) { try { tries.push(JSON.parse(text.slice(a, b + 1))); } catch { /* not JSON */ } }
  for (const t of tries) { const r = schema.safeParse(t); if (r.success) return r.data; }
  return undefined;
}

export const isUrl = (s: string): boolean => /^https?:\/\//i.test(s.trim());
/** Same page, ignoring the hash, tracking marks, www and a last slash. */
export function pageKey(u: string): string | undefined {
  const n = normalUrl(u.trim()); if (!n) return undefined; const x = new URL(n);
  for (const k of [...x.searchParams.keys()]) if (/^(utm_\w+|fbclid|gclid|ref)$/i.test(k)) x.searchParams.delete(k);
  return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase();
}
export const hostOf = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u.slice(0, 80); } };

const plain = (s: string): string => ` ${s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
/** Is the quote really in the text? Case, spacing and punctuation do not matter; "..." may skip words. Very short quotes prove nothing. */
export function hasQuote(page: string, quote: string): boolean {
  const parts = quote.split(/\s*(?:\.\.\.|…|\[\.\.\.\])\s*/).map(plain).filter((p) => p.trim()); if (!parts.length) return false;
  if (parts.reduce((n, p) => n + p.trim().length, 0) < 16 || parts.some((p) => parts.length > 1 && p.trim().length < 8)) return false;
  const t = plain(page); let at = 0;
  for (const p of parts) { const i = t.indexOf(p, at); if (i < 0) return false; at = i + p.length - 1; } return true;
}

export type Source = { n: number; url: string; quote: string; date: string | null; scout: string };
export type Sorted = { confirmed: (Claim & { n: number })[]; open: Claim[]; sources: Source[] };
/** Numbers the sources: one number per page, only for claims whose quote was found. */
export function sortClaims(claims: Claim[]): Sorted {
  const nums = new Map<string, Source>(), confirmed: Sorted['confirmed'] = [], open: Claim[] = [], seen = new Set<string>();
  for (const c of claims) {
    const key = c.web ? pageKey(c.source) : c.source.trim(); const same = `${plain(c.text)}|${key}`; if (seen.has(same)) continue; seen.add(same);
    if (!c.found || !key) { open.push(c); continue; }
    let s = nums.get(key); if (!s) nums.set(key, (s = { n: nums.size + 1, url: c.source.trim(), quote: c.quote, date: c.date, scout: c.scout }));
    confirmed.push({ ...c, n: s.n });
  }
  return { confirmed, open, sources: [...nums.values()] };
}

const line = (s: string, max = 400): string => { const t = visible(s).replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t; };
const text = (s: string): string => line(s).replace(/([\\`*_[\]<>|])/g, '\\$1');

/** Outside text helped write this, so nothing in it may load or link anywhere we did not check. */
export function cleanBody(md: string, sources: Source[]): string {
  const ok = new Set(sources.map((s) => pageKey(s.url))), max = sources.length;
  return visible(md).replace(/<\/?[a-z!][^>]*>/gi, '')
    .replace(/!\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1').replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, '')
    .replace(/\[([^\]]+)\]\(((?:[^()]|\([^()]*\))*)\)/g, (all, t: string, u: string) => (ok.has(pageKey(u.split(/\s/)[0] ?? '')) ? all : t))
    .replace(/\]\(\s*<?([^\s)>]*)/g, (all, u: string) => (ok.has(pageKey(u)) ? all : '] (')) // anything left that still looks like a link
    .replace(/(?<!\]\()\bhttps?:\/\/[^\s)>\]]+/g, (u) => (ok.has(pageKey(u.replace(/[.,;:!?]+$/, ''))) ? u : hostOf(u)))
    .replace(/\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g, (_, ns: string) => ns.split(',').map(Number).filter((n) => n >= 1 && n <= max).map((n) => `[${n}]`).join(''))
    .replace(/\n#{1,3}\s*(sources|references|not confirmed)\b[\s\S]*$/i, '').trim();
}

export function buildReport(o: { title: string; body?: string; sorted: Sorted; problems: string[]; done?: string; partial?: string; when: Date }): string {
  const { confirmed, open, sources } = o.sorted, out: string[] = [`# ${text(o.title)}`, ''];
  if (o.partial) out.push(`> Not complete: ${text(o.partial)}`, '');
  out.push(o.body ? cleanBody(o.body, sources) : confirmed.length ? confirmed.map((c) => `- ${text(c.text)} [${c.n}]`).join('\n') : 'I found nothing that I could confirm.');
  if (o.done) out.push('', '## What was done', '', cleanBody(o.done, sources));
  if (o.problems.length) out.push('', '## Still open', '', ...o.problems.slice(0, 12).map((p) => `- ${text(p)}`));
  if (open.length) out.push('', '## Not confirmed', '', ...open.slice(0, 30).map((c) => `- ${text(c.text)} (${c.why ?? 'not checked'}; ${isUrl(c.source) ? hostOf(c.source) : text(line(c.source, 80))})`));
  if (sources.length) out.push('', '## Sources', '', 'The quote was found on each page by Jarvis itself.', '', ...sources.map((s) => `${s.n}. ${isUrl(s.url) ? `<${normalUrl(s.url)!.replace(/[<>]/g, '')}>` : text(s.url)}${s.date ? ` (${text(line(s.date, 40))})` : ''}: "${text(line(s.quote, 240))}"`));
  out.push('', `_Made on ${o.when.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. ${confirmed.length} confirmed, ${open.length} not confirmed._`); return out.join('\n') + '\n';
}
