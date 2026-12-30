/** "About you": the owner types, pastes or opens a text about themselves, looks at every line, and decides which ones Jarvis keeps. */
import { useRef, useState } from 'react';
import type { MemoryArea } from '../../../shared/index.ts';
import { AREAS, factsIn, type Fact } from '../lib/facts.ts';
import { part, toast } from '../lib/store.ts';

type Line = Fact & { on: boolean; why?: string };
export function AboutYou({ saved }: { saved?(n: number): void }) {
  const [text, setText] = useState(''), [lines, setLines] = useState<Line[] | null>(null), [more, setMore] = useState(0), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), pick = useRef<HTMLInputElement>(null);
  const look = () => { const r = factsIn(text); setMore(r.more); setBad(r.facts.length ? '' : 'There is no line to keep yet.'); if (r.facts.length) setLines(r.facts.map((f) => ({ ...f, on: true }))); };
  const open = (f: File | undefined) => { if (!f) return; setBad(''); if (f.size > 200_000) return setBad('That file is too long. Up to 200 KB of plain text fits.'); void f.text().then((t) => (t.includes('\0') ? setBad('That is not a plain text file. Save it as .txt or .md first.') : setText((old) => (old.trim() ? `${old.trimEnd()}\n${t}` : t))), () => setBad('That file could not be read.')); };
  const set = (i: number, p: Partial<Line>) => setLines((l) => l && l.map((x, k) => (k === i ? { ...x, ...p, ...(p.on === undefined ? { why: undefined } : {}) } : x)));
  const chosen = lines?.filter((l) => l.on && l.text.trim()) ?? [];
  const keep = async () => {
    setBusy(true); let n = 0; const left: Line[] = [];
    for (const l of lines ?? []) { if (!l.on || !l.text.trim()) continue; const r = await part('POST /api/memory', { body: { text: l.text.trim(), area: l.area } }).catch((e: Error) => ({ ok: false, why: e.message })); if (r.ok) n++; else left.push({ ...l, on: false, why: r.why ?? 'That could not be saved.' }); }
    setBusy(false); if (n) { toast(`Kept: ${n} ${n === 1 ? 'thing' : 'things'}. You can change or forget each one on the Memory page.`); saved?.(n); } setLines(left.length ? left : null); if (!left.length) { setText(''); setMore(0); }
  };
  if (!lines) return <div className="about-you"><label>About you<textarea className="field" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'One thing on each line, for example:\nI study architecture\nMy sister is called Maya\nI like short answers'} /></label>
    <input ref={pick} type="file" hidden accept=".txt,.md,.markdown,text/plain,text/markdown" aria-label="A text file about you" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
    {bad ? <p className="bad" role="alert">{bad}</p> : null}<div className="row"><button type="button" className={text.trim() ? 'primary' : ''} disabled={!text.trim()} onClick={look}>Show me the list</button><button type="button" className="quiet" onClick={() => pick.current?.click()}>Open a text file</button></div></div>;
  return <div className="about-you"><p>Nothing is saved yet. Take the tick away from what Jarvis should not keep.</p>
    <ul>{lines.map((l, i) => <li key={i}><input type="checkbox" checked={l.on} aria-label={`Keep: ${l.text}`} onChange={(e) => set(i, { on: e.target.checked })} /><div><textarea className="field" rows={l.text.length > 60 ? 2 : 1} maxLength={1000} aria-label={`Line ${i + 1}`} value={l.text} onChange={(e) => set(i, { text: e.target.value })} />{l.why ? <p className="bad" role="alert">{l.why}</p> : null}</div><select className="field" aria-label={`Kind of line ${i + 1}`} value={l.area} onChange={(e) => set(i, { area: e.target.value as MemoryArea })}>{AREAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></li>)}</ul>
    {more ? <p className="bad">{more} more {more === 1 ? 'line is' : 'lines are'} not in this list. Keep these first, then put in the rest.</p> : null}
    <div className="row"><button type="button" className="primary" disabled={busy || !chosen.length} onClick={() => void keep()}>{busy ? 'Saving' : `Keep ${chosen.length}`}</button><button type="button" className="quiet" disabled={busy} onClick={() => setLines(null)}>Back to the text</button></div></div>;
}
