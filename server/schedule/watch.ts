import fs from 'node:fs';
import type { Job } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { feed, quote } from '../tools/info.ts';
import { checkUrl, pageText, safeGet } from '../tools/net.ts';
import { laptop } from '../tools/os/os.ts';
import { shareTools } from '../tools/shared.ts';

type Kept = { v: string; hit?: boolean; seen?: string[] };
export type Change = { text: string; outside: boolean } | null;
const KINDS = ['page', 'feed', 'price', 'file', 'battery', 'disk', 'home'] as const; export type WatchKind = (typeof KINDS)[number]; export const watchKinds = KINDS;
export const split = (s: string): [WatchKind, string] => { const i = s.indexOf(':'), k = (i < 0 ? s : s.slice(0, i)) as WatchKind; if (!KINDS.includes(k)) throw new Error(`I cannot watch "${s}".`); return [k, i < 0 ? '' : s.slice(i + 1)]; };
type Test = { type: 'changed' } | { type: 'has' | 'lacks'; what: string } | { type: 'below' | 'above'; n: number };
/** Conditions that code can check, so no model is needed. */
export function readCondition(s: string): Test {
  const c = s.trim(); if (/^(changed|changes|new|any change)$/i.test(c)) return { type: 'changed' }; let m = /^(?:not contains|does not contain|lacks|without)[: ]+(.+)$/i.exec(c); if (m) return { type: 'lacks', what: m[1]!.toLowerCase() }; m = /^(?:contains|has|shows|is)[: ]+(.+)$/i.exec(c); if (m) return { type: 'has', what: m[1]!.toLowerCase() };
  m = /^(<|>|below|under|above|over)\s*=?\s*\D{0,3}(-?[\d.,]+)\D{0,4}$/i.exec(c); if (m) { const n = Number(m[2]!.replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); if (Number.isFinite(n)) return { type: /<|below|under/i.test(m[1]!) ? 'below' : 'above', n }; } throw new Error('I can check for: "changed", "contains some words", "not contains some words", "below 100" or "above 100".');
}
const numberIn = (v: string): number | null => { const m = /-?\d[\d.,\s]*/.exec(v); if (!m) return null; let t = m[0].replace(/\s/g, '').replace(/[.,]$/, ''); if (/,\d{1,2}$/.test(t) && !/\.\d/.test(t.slice(t.lastIndexOf(',')))) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, ''); const n = Number(t); return Number.isFinite(n) ? n : null; };
/** Only a drive of this computer: a \\server path would make Windows sign in to that server. */
export function diskPath(t: string): string {
  if (process.platform === 'win32') { const d = t.trim() || process.env.SystemDrive || 'C:'; if (!/^[a-z]:?[\\/]?$/i.test(d)) throw new Error('Name a drive, such as C:.'); return `${d[0]}:\\`; }
  if (t && (!t.startsWith('/') || t.startsWith('//'))) throw new Error('Name a folder of this computer.'); return t || '/';
}
/** Looks at one value and says if the owner's condition just became true. `keep` is saved for next time. */
export async function look(ctx: ModuleContext, job: Job, signal: AbortSignal): Promise<{ change: Change; keep: string }> {
  const w = job.watch!, [kind, target] = split(w.source), test = readCondition(w.condition), lent = shareTools.get(ctx); let old: Kept | undefined; try { old = w.last ? (JSON.parse(w.last) as Kept) : undefined; } catch { /* first time */ }
  let v = '', label = target, outside = true;
  if (kind === 'feed') {
    const items = (await feed(target, signal)).filter((i) => test.type === 'has' ? i.title.toLowerCase().includes(test.what) : test.type === 'lacks' ? !i.title.toLowerCase().includes(test.what) : true).slice(0, 60), fresh = old?.seen ? items.filter((i) => !old.seen!.includes(i.url)) : [];
    return { change: fresh.length ? { text: fresh.slice(0, 5).map((i) => `${i.title}\n${i.url}`).join('\n'), outside: true } : null, keep: JSON.stringify({ v: '', seen: [...new Set([...items.map((i) => i.url), ...(old?.seen ?? [])])].slice(0, 200) } satisfies Kept) };
  }
  if (kind === 'page') {
    const p = await safeGet(target, { signal }); if (p.status !== 200) throw new Error(`The site answered ${p.status}.`); label = new URL(target).hostname; const html = pageText(p);
    if (w.selector) { const x = await lent.heavy.run('pick', { html, selector: w.selector }, signal, 10_000); if (x === null) throw new Error('The part of the page I watch is no longer there.'); v = x; } else v = /html|xml/i.test(p.type) ? (await lent.heavy.run('page', { html, url: p.url }, signal, 15_000)).text : html;
  } else if (kind === 'price') { const q = await quote(target, signal); v = `${q.price} ${q.currency}`; label = q.name ?? q.symbol; outside = false; }
  else if (kind === 'file') { const f = lent.places.allow(target); try { const s = await fs.promises.stat(f); v = s.isDirectory() ? (await fs.promises.readdir(f)).filter((n) => !lent.places.hidden(n)).sort().join('\n') : `${s.size} bytes, changed ${new Date(s.mtimeMs).toISOString()}`; } catch { v = 'not there'; } label = f; }
  else if (kind === 'battery') { const b = await laptop().battery(); if (!b.has) throw new Error('This computer has no battery.'); v = `${b.percent}%`; label = 'Battery'; outside = false; if (test.type === 'below' && b.plugged) return { change: null, keep: JSON.stringify({ v, hit: false } satisfies Kept) }; }
  else if (kind === 'disk') { const s = await fs.promises.statfs(diskPath(target)); v = `${Math.round((s.bavail * s.bsize) / 1073741824)} GB free`; label = 'Disk'; outside = false; }
  else { const e = (await lent.home.states(signal, true)).find((x) => x.entity_id === target); if (!e) throw new Error(`There is no device "${target}".`); v = e.state; label = typeof e.attributes.friendly_name === 'string' ? e.attributes.friendly_name : target; }

  const short = v.replace(/\s+/g, ' ').trim(), hash = v.length > 2000 ? (await import('node:crypto')).createHash('sha256').update(short).digest('hex') : short; const n = numberIn(short);
  if ((test.type === 'below' || test.type === 'above') && n === null) throw new Error(`There is no number in what I watch: "${short.slice(0, 80)}".`);
  const hit = test.type === 'changed' ? !!old && old.v !== hash : test.type === 'has' ? short.toLowerCase().includes(test.what) : test.type === 'lacks' ? !short.toLowerCase().includes(test.what) : n! < (test as { n: number }).n === (test.type === 'below') && n !== (test as { n: number }).n;
  const news = test.type === 'changed' ? hit : hit && !old?.hit, say = test.type === 'has' ? `"${test.what}" is there now.` : test.type === 'lacks' ? `"${test.what}" is no longer there.` : short.length < 200 ? `Now: ${short}${old?.v && old.v.length < 100 && old.v !== hash ? ` (before: ${old.v})` : ''}` : 'The page changed.';
  return { change: news ? { text: `${label}: ${say}${kind === 'page' ? `\n${target}` : ''}`, outside } : null, keep: JSON.stringify({ v: hash, hit } satisfies Kept) };
}
export const watchUrl = (source: string): string | undefined => { const [k, t] = split(source); return k === 'page' || k === 'feed' ? checkUrl(t).href : undefined; };
