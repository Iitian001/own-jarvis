import { useEffect, useMemo, useState } from 'react';
import type { AuditRow } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { cap, ms } from '../../lib/format.ts';
import { api, call } from '../../lib/link.ts';
import { fail, onBeat, toast } from '../../lib/store.ts';
import { Empty, Loading, Page, Trouble, useLoad } from '../../parts/ui.tsx';

type Line = { key: number; ts: number; what: string; detail: string; state: string; tone: '' | 'ok' | 'bad'; group: 'action' | 'question' | 'control'; body: unknown };
const SAID: Record<string, string> = { stop: 'You stopped the work', kill: 'Everything was turned off', release: 'Jarvis was turned back on', settings: 'Settings changed', mode: 'Safety mode changed', undo: 'You undid an action', grant: 'You allowed a tool for a while', revoke: 'You took a permission back' };
const o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const short = (v: unknown): string => { const x = o(v); const s = Object.values(x).filter((y) => typeof y === 'string' || typeof y === 'number').join(', ') || (Object.keys(x).length ? JSON.stringify(v) : ''); return s.replace(/\s+/g, ' ').slice(0, 220); };
/** The log keeps a row when an action starts and one when it ends. Here they become one line. Newest first. */
function lines(rows: AuditRow[], names: Map<string, string>): Line[] {
  const out: Line[] = [], ends = new Map<string, AuditRow[]>(), asks = new Map<string, string>(), said = new Map<string, AuditRow>();
  for (const r of rows) { if (r.kind === 'ask') asks.set(String(o(r.body).id), String(o(r.body).preview ?? '')); if (r.kind === 'approved' || r.kind === 'denied') said.set(String(o(r.body).id), r); }
  for (const r of rows) { // newest to oldest: an end is seen before its start
    const b = o(r.body), k = `${r.runId}|${r.tool}`, tool = r.tool ? (names.get(r.tool) ?? r.tool.replace(/_/g, ' ')) : '', base = { key: r.seq, ts: r.ts, body: r.body };
    if (r.kind === 'done' || r.kind === 'failed') { const l = ends.get(k) ?? []; l.push(r); ends.set(k, l); }
    else if (r.kind === 'start') { const e = ends.get(k)?.pop(), eb = o(e?.body); out.push({ ...base, what: tool, detail: e?.kind === 'failed' ? String(eb.error ?? '') : short(b.args), state: !e ? 'Started' : `${e.kind === 'done' ? 'Done' : 'Failed'}, ${ms(Number(eb.ms ?? 0))}`, tone: !e ? '' : e.kind === 'done' ? 'ok' : 'bad', group: 'action' }); }
    else if (r.kind === 'refused' && b.code === 'owner') continue; // the question above it already says so
    else if (r.kind === 'refused') out.push({ ...base, what: tool, detail: String(b.why ?? ''), state: 'Not done', tone: 'bad', group: 'action' });
    else if (r.kind === 'ask') { const a = said.get(String(b.id)); out.push({ ...base, what: `Asked you: ${tool}`, detail: String(b.preview ?? ''), state: a ? (a.kind === 'approved' ? 'You said yes' : 'You said no') : 'No answer', tone: a?.kind === 'approved' ? 'ok' : '', group: 'question' }); }
    else if ((r.kind === 'approved' || r.kind === 'denied') && asks.has(String(b.id))) continue;
    else out.push({ ...base, what: SAID[r.kind] ?? cap(r.kind.replace(/[-_.]/g, ' ')), detail: r.kind === 'mode' ? { ask: 'Careful', auto: 'Auto', locked: 'Look only' }[String(b.mode)] ?? '' : r.kind === 'settings' ? Object.entries(b).map(([s, v]) => `${s}: ${Object.keys(o(v)).join(', ')}`).join('; ') : r.tool ? tool : '', state: '', tone: '', group: 'control' });
  }
  return out;
}
const day = (t: number): string => new Date(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
function Activity() {
  const [rows, setRows] = useState<AuditRow[] | null>(null), [error, setError] = useState(''), [end, setEnd] = useState(false), [f, setF] = useState<'all' | Line['group']>('all'), [open, setOpen] = useState<number | null>(null), tools = useLoad(() => api('GET /api/tools'), []);
  const load = (before?: number) => fetchRows(before).then((r) => { setRows((x) => (before && x ? [...x, ...r] : r)); setEnd(r.length < 200); setError(''); }, (e: Error) => setError(e.message));
  useEffect(() => { void load(); let t = 0; const off = onBeat((e) => { if (['tool.end', 'approval.request', 'approval.resolved', 'safety', 'settings', 'stopped'].includes(e.type)) { clearTimeout(t); t = window.setTimeout(() => void load(), 300); } }); return () => { off(); clearTimeout(t); }; }, []); // eslint-disable-line
  const names = useMemo(() => new Map(tools.data?.map((t) => [t.name, t.title.replace(/\?$/, '')])), [tools.data]), all = useMemo(() => lines(rows ?? [], names).filter((l) => f === 'all' || l.group === f), [rows, names, f]);
  const verify = () => { void api('GET /api/audit/verify').then((v) => (v.ok ? toast(`The log is complete: ${v.rows.toLocaleString()} entries, none changed.`) : toast(`The log was changed from outside Jarvis, at entry ${v.at}: ${v.why}.`, 'error')), fail); };
  let last = '';
  return <Page title="Activity" sub="Every action Jarvis took or was refused, newest first. The log is sealed, so changes to it show." side={rows?.length ? <button onClick={verify}>Check the log</button> : null}>
    {rows?.length ? <div className="seg" role="radiogroup" aria-label="Show">{([['all', 'All'], ['action', 'Actions'], ['question', 'Questions'], ['control', 'Your changes']] as const).map(([v, l]) => <button key={v} role="radio" aria-checked={f === v} onClick={() => setF(v)}>{l}</button>)}</div> : null}
    {error && !rows ? <Trouble what="The log could not be opened." why={error} retry={() => void load()} /> : !rows ? <Loading what="the log" /> : !all.length ? <Empty title="Nothing here yet">{f === 'all' ? 'Each thing Jarvis does will be written here.' : 'No entries of this kind.'}</Empty> :
      <ul className="log">{all.map((l) => { const d = day(l.ts), head = d !== last ? <li key={d} className="day"><h3>{d}</h3></li> : null; last = d; return [head, <li key={l.key}><button aria-expanded={open === l.key} onClick={() => setOpen(open === l.key ? null : l.key)}><span className="num">{new Date(l.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span><span className="what"><b>{l.what}</b>{l.detail ? <small>{l.detail}</small> : null}</span><span className={'num ' + l.tone}>{l.state}</span></button>{open === l.key ? <pre className="args">{JSON.stringify(l.body, null, 2)}</pre> : null}</li>]; })}</ul>}
    {rows?.length && !end ? <button onClick={() => void load(rows.at(-1)!.seq)}>Show older</button> : null}</Page>;
}
const fetchRows = async (before?: number): Promise<AuditRow[]> => { return call<AuditRow[]>('GET', `/api/activity?limit=200${before ? `&before=${before}` : ''}`); };
export default defineView({ id: 'activity', title: 'Activity', order: 70, Component: Activity, keywords: ['log', 'history', 'audit'] });
