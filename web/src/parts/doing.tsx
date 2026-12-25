import { useEffect, useState } from 'react';
import { ArrowUUpLeft, Check, CircleNotch, Minus, WarningCircle, X } from '@phosphor-icons/react';
import type { ProtocolRow, ProtocolRun } from '../../../shared/index.ts';
import { ms } from '../lib/format.ts';
import { fail, onBeat, part, undo } from '../lib/store.ts';
import './doing.css';

const MARK: Record<ProtocolRow['state'], { icon: typeof Check; say: string }> = { waiting: { icon: Minus, say: 'waiting' }, running: { icon: CircleNotch, say: 'running' }, done: { icon: Check, say: 'done' }, failed: { icon: WarningCircle, say: 'did not work' }, skipped: { icon: Minus, say: 'not done' } };
/** Every step with its state. Also used for earlier runs on the Protocols page. */
export const Rows = ({ run }: { run: ProtocolRun }) => { const [back, setBack] = useState<string[]>([]); return <ol className="p-rows">{run.rows.map((r, i) => { const m = MARK[r.state], I = m.icon; return <li key={i} className={r.state}><I size={14} weight="bold" aria-label={m.say} /><span>{r.text}{r.note ? <i>{r.note}</i> : null}</span>{r.callId && r.state === 'done' && run.state !== 'running' ? <button className="quiet" disabled={back.includes(r.callId)} onClick={() => { setBack((l) => [...l, r.callId!]); void undo(r.callId!); }}><ArrowUUpLeft size={13} /> Undo</button> : null}{r.ms !== undefined && r.state !== 'skipped' ? <b className="num">{ms(r.ms)}</b> : null}</li>; })}</ol>; };
/** What a protocol, or several tasks in one sentence, does right now: over the input, on every page. */
export function Doing() {
  const [runs, set] = useState<ProtocolRun[]>([]);
  useEffect(() => { const gone = (id: string): void => set((l) => l.filter((r) => r.id !== id)), later = new Set<number>(); const off = onBeat((e) => {
    if (e.type === 'hello') return set((l) => l.filter((r) => r.state !== 'running')); if (e.type !== 'protocol.run') return; const { run } = e; set((l) => (l.some((r) => r.id === run.id) ? l.map((r) => (r.id === run.id ? run : r)) : [...l.filter((r) => r.state === 'running'), run].slice(-3)));
    if (run.state !== 'running') later.add(window.setTimeout(() => gone(run.id), run.state === 'failed' || run.said ? 60_000 : run.rows.some((r) => r.callId) ? 12_000 : 5000)); }); return () => { off(); later.forEach((t) => clearTimeout(t)); }; }, []);
  return <>{runs.map((r) => <section key={r.id} className={'doing ' + r.state} aria-label={r.name} role="status"><header><b>{r.name}</b><span>{r.holds ?? (r.state === 'running' ? r.because ?? `${r.rows.filter((y) => y.state === 'done').length} of ${r.rows.length}` : r.state === 'done' ? `Done in ${ms(r.ms ?? 0)}` : r.state === 'stopped' ? 'Stopped' : 'Not everything worked')}</span>
    {r.state === 'running' ? <button onClick={() => { void part('POST /api/protocols/stop').catch(fail); }}>Stop</button> : <button className="icon" aria-label="Close" onClick={() => set((l) => l.filter((y) => y.id !== r.id))}><X size={14} /></button>}</header><Rows run={r} />{r.said && !r.rows.some((y) => y.note === r.said) ? <p>{r.said}</p> : null}</section>)}</>;
}
