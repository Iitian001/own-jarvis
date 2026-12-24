import { useState } from 'react';
import { PushPin, PushPinSlash } from '@phosphor-icons/react';
import type { Memory, MemoryArea } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { when } from '../../lib/format.ts';
import { fail, part, toast, useStore } from '../../lib/store.ts';
import { Empty, Loading, Page, Sure, Trouble, useLoad } from '../../parts/ui.tsx';

const AREAS: [MemoryArea, string][] = [['about', 'About you'], ['preferences', 'What you like'], ['people', 'People'], ['routines', 'Routines'], ['projects', 'Projects'], ['corrections', 'Things you corrected']];
function Row({ m, again }: { m: Memory; again(): void }) {
  const [edit, setEdit] = useState<string | null>(null); const change = (body: { text?: string; pinned?: boolean }) => part('PATCH /api/memory/:id', { params: { id: m.id }, body }).then((r) => { if (r.ok === false) toast(r.why ?? 'That could not be saved.', 'warn'); setEdit(null); again(); }, fail);
  if (edit !== null) return <li><form className="edit-line" onSubmit={(e) => { e.preventDefault(); if (edit.trim()) void change({ text: edit.trim() }); }}><textarea autoFocus className="field" rows={2} aria-label="Change this memory" value={edit} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEdit(null)} /><div className="row"><button className="primary">Save</button><button type="button" className="quiet" onClick={() => setEdit(null)}>Cancel</button></div></form></li>;
  return <li><div><b className="plain">{m.text}</b><p>{m.quote && m.quote !== m.text ? `You said "${m.quote}", ${when(m.created)}` : `Saved ${when(m.created)}`}</p></div><button className={'icon' + (m.pinned ? ' on' : '')} aria-pressed={m.pinned} aria-label={m.pinned ? 'Unpin' : 'Pin: always keep in mind'} title={m.pinned ? 'Always in mind. Click to unpin' : 'Pin: always keep in mind'} onClick={() => void change({ pinned: !m.pinned })}>{m.pinned ? <PushPinSlash size={16} /> : <PushPin size={16} />}</button><button className="quiet" onClick={() => setEdit(m.text)}>Edit</button><Sure sure="Forget it" run={() => { void part('DELETE /api/memory/:id', { params: { id: m.id } }).then(() => { toast('Forgotten.'); again(); }, fail); }}>Forget</Sure></li>;
}
function MemoryView() {
  const tick = useStore((s) => s.memoryTick), [q, setQ] = useState(''), [neu, setNeu] = useState(''), [area, setArea] = useState<MemoryArea>('about');
  const { data, error, again } = useLoad(() => part('GET /api/memory', q.trim() ? { query: { q: q.trim() } } : {}), [tick, q]), list = data?.filter((m) => m.status === 'active');
  const add = () => { if (neu.trim()) void part('POST /api/memory', { body: { text: neu.trim(), area } }).then((r) => { if (!r.ok) return toast(r.why ?? 'That could not be saved.', 'warn'); setNeu(''); again(); }, fail); };
  return <Page title="Memory" sub="Everything Jarvis keeps about you, on this computer only. Only your own words can become a memory.">
    {error && !data ? <Trouble what="Memory could not be opened." why={error} retry={again} /> : <>
      <form className="add-line" onSubmit={(e) => { e.preventDefault(); add(); }}><input className="field" placeholder="Tell Jarvis something to remember" aria-label="New memory" value={neu} maxLength={600} onChange={(e) => setNeu(e.target.value)} /><select className="field" aria-label="Kind" value={area} onChange={(e) => setArea(e.target.value as MemoryArea)}>{AREAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><button className="primary" disabled={!neu.trim()}>Remember</button></form>
      {data && (list!.length > 6 || q) ? <input className="field" type="search" placeholder="Search memory" aria-label="Search memory" value={q} onChange={(e) => setQ(e.target.value)} /> : null}
      {!data ? <Loading what="memory" /> : !list!.length ? <Empty title={q ? 'Nothing found' : 'Nothing saved yet'}>{q ? 'Try other words.' : 'When you mention something lasting, such as a name or a habit, Jarvis saves it and tells you. You can undo that right away.'}</Empty> : AREAS.map(([v, l]) => { const own = list!.filter((m) => m.area === v); return own.length ? <section key={v} className="group"><h3>{l}</h3><ul className="list">{own.map((m) => <Row key={m.id} m={m} again={again} />)}</ul></section> : null; })}</>}</Page>;
}
export default defineView({ id: 'memory', title: 'Memory', order: 50, Component: MemoryView, keywords: ['remember', 'forget', 'about me'] });
