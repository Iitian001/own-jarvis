import { useEffect, useState } from 'react';
import type { Approval, SafetyState } from '../../shared/index.ts';
import { link, pair, type LinkState } from './lib/link.ts';
import { views } from './lib/views.ts';

/** The bare frame: connection, stop, questions that need the owner, and every view. The UI part replaces its look. */
export function App() {
  const [state, setState] = useState<LinkState>('connecting'), [asks, setAsks] = useState<Approval[]>([]), [safety, setSafety] = useState<SafetyState>(), [view, setView] = useState(views[0]?.id);
  useEffect(() => {
    const off = [link.onState(setState), link.on('hello', (e) => { setAsks(e.approvals); setSafety(e.safety); }), link.on('safety', (e) => setSafety(e.state)),
      link.on('approval.request', (e) => setAsks((a) => [...a.filter((x) => x.id !== e.approval.id), e.approval])), link.on('approval.resolved', (e) => setAsks((a) => a.filter((x) => x.id !== e.id)))];
    pair().then((ok) => (ok ? link.connect() : setState('signed-out')), () => setState('lost')); return () => { off.forEach((f) => f()); link.close(); };
  }, []);
  if (state === 'signed-out') return <main><h1>Jarvis</h1><p>This page is not connected. Run <code>npm start</code> again to open a new one.</p></main>;
  const Current = views.find((v) => v.id === view)?.Component;
  return <main>
    <h1>Jarvis</h1>
    <p role="status">{state !== 'open' ? 'Connecting…' : safety?.halted ? 'Everything is stopped.' : 'Connected.'}</p>
    {safety?.halted ? <button onClick={() => link.send({ type: 'kill.release' })}>Turn Jarvis back on</button> : <button onClick={() => link.send({ type: 'kill' })}>Stop everything</button>}
    {asks.map((a) => <section key={a.id} aria-label="Needs your OK"><h2>{a.title}</h2><pre>{a.preview}</pre><p>{a.reason}</p>
      <button onClick={() => link.send({ type: 'approval.answer', id: a.id, digest: a.digest, yes: true })}>Allow once</button> <button onClick={() => link.send({ type: 'approval.answer', id: a.id, digest: a.digest, yes: false })}>Do not allow</button></section>)}
    <nav>{views.filter((v) => !v.hidden).map((v) => <button key={v.id} aria-current={v.id === view ? 'page' : undefined} onClick={() => setView(v.id)}>{v.title}</button>)}</nav>
    {Current && state === 'open' ? <Current /> : null}
  </main>;
}
