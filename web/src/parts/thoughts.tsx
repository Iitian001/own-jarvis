import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { JarvisCore } from '../core/core.ts';
import type { Place } from '../core/mind.ts';
import { liveTurn, onBeat, useStore, type Turn } from '../lib/store.ts';
import { thoughtsOf, type Thought } from '../lib/thoughts.ts';

type Slot = 'tl' | 'bl' | 'tr' | 'br';
const SLOT: Record<Place, Slot> = { plan: 'tl', choose: 'tl', speak: 'bl', see: 'tr', move: 'tr', hear: 'br', recall: 'br' };
const STAY = 2400;
/** The answer Jarvis works on, and for a moment after it is finished. */
export function useThinking(): Thought[] {
  const turn = useStore(liveTurn), [kept, keep] = useState<Turn | null>(null); useEffect(() => { if (turn) return keep(turn); const t = setTimeout(() => keep(null), STAY); return () => clearTimeout(t); }, [turn]);
  const now = turn ?? kept; return now ? thoughtsOf(now) : [];
}
/* The words stand in attributes and are drawn by the style: the same text is already in the conversation, where screen readers and searching find it. */
const words = (t: string) => t.split(' ').map((w, i) => <span key={i} data-w={w} style={{ '--i': Math.min(i, 14) } as CSSProperties} />);
/** What he thinks right now, each thought tied to its place in the mind by a thin line. One for each corner: a new one takes the place of the older one there. */
export function Thoughts({ list, core, follow, low }: { list: Thought[]; core(): JarvisCore | null; follow: Set<() => void>; /** words of the voice stand below: only the upper corners are free */ low: boolean }) {
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), told = useRef(new Set<string>());
  const at = new Map<Slot, Thought>(); for (const t of list) { const s = SLOT[t.at], to = low ? (s === 'bl' ? 'tl' : s === 'br' ? 'tr' : s) : s; at.delete(to); at.set(to, t); } const show = [...at];
  useEffect(() => { for (const t of list) if (t.id.startsWith('think-') && !told.current.has(t.id)) { told.current.add(t.id); core()?.think(t.at); } if (!list.length) told.current.clear(); }, [list.map((t) => t.id).join()]); // eslint-disable-line
  useEffect(() => { const f = () => { const el = box.current, lines = svg.current, c = core(), r = el?.getBoundingClientRect(); if (!el || !lines || !c || !r) return;
    for (const [i, n] of [...el.querySelectorAll<HTMLElement>('.thought')].entries()) { const g = lines.children[i]; if (!g) continue; const b = n.getBoundingClientRect(), s = c.spot(n.dataset.at as Place), x = s.x - r.left, y = s.y - r.top, left = n.dataset.slot![1] === 'l', top = n.dataset.slot![0] === 't';
      let X = (left ? b.right + 12 : b.left - 12) - r.left, Y = top ? b.top + 15 - r.top : b.bottom - 15 - r.top; const over = left ? X > x - 24 : X < x + 24; if (over) { X = Math.min(b.right - r.left - 8, Math.max(b.left - r.left + 8, x)); Y = top ? b.bottom - r.top + 6 : b.top - r.top - 6; }
      const mid = over ? X : X + (x - X) * .42; g.firstElementChild!.setAttribute('d', `M${X.toFixed(1)} ${Y.toFixed(1)}L${mid.toFixed(1)} ${(over ? Y + (y - Y) * .3 : Y).toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`); g.lastElementChild!.setAttribute('cx', x.toFixed(1)); g.lastElementChild!.setAttribute('cy', y.toFixed(1)); } };
    f(); follow.add(f); addEventListener('resize', f); return () => { follow.delete(f); removeEventListener('resize', f); }; }, [show.map(([s, t]) => s + t.id).join(), follow]); // eslint-disable-line
  if (!show.length) return null; const newest = show.at(-1)![1].id;
  return <div className="inmind" ref={box} aria-hidden><svg ref={svg}>{show.map(([s, t]) => <g key={s + t.id} className={t.id === newest ? 'new' : ''}><path pathLength={1} /><circle r="3" /></g>)}</svg>{show.map(([s, t]) => <p key={s + t.id} data-slot={s} data-at={t.at} className={'thought' + (t.id === newest ? ' new' : '') + (t.dropped ? ' dropped' : '')}>{words(t.text)}</p>)}</div>;
}
/** What the owner said goes in at the side of the mind, word by word. */
export function Heard({ core, calm }: { core(): JarvisCore | null; calm: boolean }) {
  const [said, set] = useState<{ id: string; text: string } | null>(null), box = useRef<HTMLParagraphElement>(null);
  useEffect(() => onBeat((e) => { if (e.type === 'chat.message' && e.message.role === 'user' && e.message.text && !document.hidden) set({ id: e.message.id, text: e.message.text.split(/\s+/).slice(0, 12).join(' ') }); }), []);
  useEffect(() => { const el = box.current, c = core(); if (!said || !el) return; if (calm || !c || c.quality === 'still' || !el.offsetWidth) return set(null); const to = c.spot('hear'), all = [...el.children] as HTMLElement[]; let last: Animation | undefined;
    all.forEach((w, i) => { const r = w.getBoundingClientRect(), x = to.x - r.left - r.width / 2, y = to.y - r.top - r.height / 2; last = w.animate([{ opacity: 0, transform: 'none' }, { opacity: 1, transform: 'none', offset: .25 }, { opacity: 1, transform: `translate(${x * .55}px,${y * .5 - 30}px) scale(.7)`, offset: .75 }, { opacity: 0, transform: `translate(${x}px,${y}px) scale(.15)` }], { duration: 900, delay: i * 55, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'both' }); });
    const t = setTimeout(() => c.think('hear'), 700); last?.finished.then(() => set((s) => (s === said ? null : s)), () => {}); return () => { clearTimeout(t); all.forEach((w) => w.getAnimations().forEach((a) => a.cancel())); }; }, [said, calm]); // eslint-disable-line
  return said ? <p className="heard" ref={box} aria-hidden>{words(said.text)}</p> : null;
}
