/** Things Jarvis puts on the desk. Unknown shapes fall back to title and text. */
import { pictureIsThere } from '../lib/imagine.ts';
import { useEffect, useState, type ReactNode } from 'react';
import type { Card } from '../../../shared/index.ts';
import { getFile } from '../lib/link.ts';
import { dayOf, since } from '../lib/format.ts';
import { host, Markdown } from './markdown.tsx';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown): string => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const list = (v: unknown, ...keys: string[]): Obj[] | null => { const a = Array.isArray(v) ? v : keys.map((k) => obj(v)?.[k]).find(Array.isArray); return Array.isArray(a) && a.length && a.every(obj) ? (a as Obj[]) : null; };
const first = (o: Obj, ...keys: string[]): string => { for (const k of keys) if (o[k] != null && typeof o[k] !== 'object') return String(o[k]); return ''; };
const nice = (k: string): string => { const s = k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };

export function Picture({ id, src, alt }: { id?: string; src?: string; alt: string }) {
  const [url, set] = useState(src?.startsWith('data:image/') ? src : ''), [bad, setBad] = useState(false), [big, setBig] = useState(false);
  useEffect(() => { if (!id) return; let u = '', on = true; getFile(id).then((b) => { if (!on) return; u = URL.createObjectURL(b); set(u); }, () => setBad(true)); return () => { on = false; if (u) URL.revokeObjectURL(u); }; }, [id]);
  if (bad) return <p className="muted">The picture is no longer there.</p>; if (!url) return null;
  return <button type="button" className={'picture' + (big ? ' big' : '')} aria-label={(big ? 'Make smaller: ' : 'Make bigger: ') + alt} onClick={() => setBig(!big)}><img src={url} alt={alt} onLoad={(e) => pictureIsThere(e.currentTarget)} onError={() => setBad(true)} /></button>;
}
const Link = ({ href, children }: { href: string; children: ReactNode }) => (/^https?:\/\//.test(href) ? <a href={href} target="_blank" rel="noreferrer noopener" title={href}>{children}</a> : <>{children}</>);

function Table({ data }: { data: unknown }) {
  const o = obj(data); let cols: string[] = [], rows: string[][] = [];
  if (o && Array.isArray(o.columns) && Array.isArray(o.rows)) { cols = o.columns.map(str); rows = o.rows.map((r) => (Array.isArray(r) ? r.map(str) : cols.map((c) => str(obj(r)?.[c])))); }
  else { const l = list(data, 'rows', 'items'); if (l) { cols = [...new Set(l.flatMap((r) => Object.keys(r)))].slice(0, 8); rows = l.map((r) => cols.map((c) => str(r[c]))); } }
  return rows.length ? <div className="table-wrap" tabIndex={0}><table><thead><tr>{cols.map((c) => <th key={c}>{nice(c)}</th>)}</tr></thead><tbody>{rows.slice(0, 200).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div> : null;
}
function Body({ card }: { card: Card }) {
  const d = obj(card.data) ?? {};
  switch (card.kind) {
    case 'weather': {
      const now = obj(d.now) ?? obj(d.current) ?? d, days = list(card.data, 'days', 'daily', 'forecast'), t = first(now, 'temp', 'temperature', 'temperatureC', 'c');
      return <>{t ? <p className="big-value">{t}{/\d$/.test(t) ? '°' : ''}<span>{first(now, 'summary', 'text', 'condition', 'words', 'sky')}</span></p> : null}{days ? <ul className="days">{days.slice(0, 7).map((x, i) => <li key={i}><b>{dayOf(first(x, 'day', 'name', 'label', 'date'))}</b><span>{first(x, 'max', 'high')}°</span><i>{first(x, 'min', 'low')}°</i><small>{first(x, 'summary', 'text', 'condition', 'words', 'sky')}</small></li>)}</ul> : null}</>;
    }
    case 'news': { const l = list(card.data, 'items', 'stories', 'articles'); return l ? <ul className="stories">{l.slice(0, 12).map((x, i) => { const u = first(x, 'url', 'link'); return <li key={i}><Link href={u}>{first(x, 'title', 'headline')}</Link><small>{first(x, 'source', 'site') || (u ? host(u) : '')}{first(x, 'when', 'published', 'date') ? `, ${since(first(x, 'when', 'published', 'date'))}` : ''}</small></li>; })}</ul> : null; }
    case 'markets': { const l = list(card.data, 'items', 'quotes', 'rows'); return l ? <ul className="quotes">{l.slice(0, 20).map((x, i) => { const c = first(x, 'changePct', 'change', 'changePercent'); return <li key={i}><b>{first(x, 'name', 'symbol')}</b><span className="num">{first(x, 'price', 'last', 'value')}</span>{c ? <span className={'num ' + (c.startsWith('-') ? 'bad' : 'ok')}>{/^[+-]/.test(c) ? c : '+' + c}{c.endsWith('%') ? '' : '%'}</span> : null}</li>; })}</ul> : null; }
    case 'table': return <Table data={card.data} />;
    case 'image': { const id = first(d, 'artifactId', 'artifact', 'id'), raw = first(d, 'src', 'dataUrl') || (d.data && d.mediaType ? `data:${str(d.mediaType)};base64,${str(d.data)}` : ''); return id || raw ? <Picture id={raw ? undefined : id} src={raw} alt={card.title} /> : null; }
    case 'link': case 'page': { const u = first(d, 'url', 'href', 'link'); return u ? <p><Link href={u}>{host(u)}</Link></p> : null; }
    default: return null;
  }
}
/** The numbers and the list are drawn already: the same once more as text only hides them. */
const drawn = (c: Card): boolean => (c.kind === 'weather' && !!list(c.data, 'days')) || (c.kind === 'news' && !!list(c.data, 'items', 'stories', 'articles'));
export function CardView({ card }: { card: Card }) {
  return <section className={'card k-' + card.kind} aria-label={card.title}><h4>{card.title}</h4><Body card={card} />{card.text && !drawn(card) ? <Markdown text={card.text} /> : null}{card.source ? <p className="source">From {/^https?:/.test(card.source) ? <Link href={card.source}>{host(card.source)}</Link> : card.source}</p> : null}</section>;
}
