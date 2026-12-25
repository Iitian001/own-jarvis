import { useEffect, useState } from 'react';
import type { Protocol, ProtocolDraft, ProtocolTry } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { cap, when } from '../../lib/format.ts';
import { fail, onBeat, part, toast } from '../../lib/store.ts';
import { Rows } from '../../parts/doing.tsx';
import { Empty, Fold, Loading, Page, Sure, Trouble, useLoad } from '../../parts/ui.tsx';
import './protocols.css';

type Shape = Pick<Protocol, 'name' | 'phrases' | 'steps' | 'starts'>;
const lines = (s: string): string[] => s.split('\n').map((l) => l.trim()).filter(Boolean), quoted = (l: string[]): string => l.map((p) => `"${p}"`).join(' or ');
const Steps = ({ list }: { list: string[] }) => <ol className="v-protocols-steps">{list.map((s, i) => <li key={i}>{s}</li>)}</ol>;
const Tried = ({ t }: { t: ProtocolTry }) => <div role="status"><p className="muted">Only looked at. Nothing was done.</p><ol className="v-protocols-steps">{t.rows.map((r, i) => <li key={i} className={r.ok ? '' : 'bad'}>{r.text}<i>{r.note}</i></li>)}</ol></div>;
const says = (p: Shape): string => [p.phrases.length ? `Say ${quoted(p.phrases)}` : '', ...p.starts.map((s) => s.text)].filter(Boolean).join('. ') || 'Only with the button';
const tryOut = (id: string, set: (t: ProtocolTry) => void): void => { void part('POST /api/protocols/:id/try', { params: { id } }).then(set, fail); };

/** Steps as lines of text. Every line is read back, and what comes out is shown before it is saved. */
function Edit({ p, of, drop, done }: { p: Shape; of?: string; /** the draft this replaces */ drop?: string; done(): void }) {
  const [name, setName] = useState(p.name), [phrases, setPhrases] = useState(p.phrases.join(', ')), [steps, setSteps] = useState(p.steps.map((s) => s.text).join('\n')), [starts, setStarts] = useState(p.starts.map((s) => s.text).join('\n')), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const send = (): void => { setBusy(true); setBad(''); void part('POST /api/protocols/draft', { body: { ...(of ? { of } : {}), name: name.trim(), phrases: phrases.split(',').map((s) => s.trim()).filter(Boolean), steps: lines(steps), starts: lines(starts) } }).then(async (r) => { if (!r.draft) return setBad(r.why ?? 'I do not understand these lines.'); if (drop) await part('POST /api/protocols/draft/:id', { params: { id: drop }, body: { save: false } }).catch(() => {}); done(); }, (e: Error) => setBad(e.message)).finally(() => setBusy(false)); };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); send(); }}><label>Name<input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
    <label>Words that start it <i>with commas between them</i><input className="field" value={phrases} maxLength={380} onChange={(e) => setPhrases(e.target.value)} placeholder="work mode, time to work" /></label>
    <label>Steps <i>one on each line</i><textarea className="field" rows={Math.min(14, Math.max(4, lines(steps).length + 1))} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={'Open Chrome on the left\nSet the volume to 30'} /></label>
    <label>Starts by itself <i>leave empty for never</i><textarea className="field" rows={Math.max(2, lines(starts).length + 1)} value={starts} onChange={(e) => setStarts(e.target.value)} placeholder={'Every weekday at 9:00\nWhen the charger is connected'} /></label>
    {bad ? <p className="bad" role="alert">{bad}</p> : null}<div className="row"><button className="primary" disabled={busy || !name.trim() || !lines(steps).length}>{busy ? 'Reading' : 'Show me the steps'}</button><button type="button" onClick={done}>Cancel</button></div></form>;
}
function Draft({ d, again }: { d: ProtocolDraft; again(): void }) {
  const [edit, setEdit] = useState(false), [t, setT] = useState<ProtocolTry | null>(null), answer = (save: boolean): void => { void part('POST /api/protocols/draft/:id', { params: { id: d.id }, body: { save } }).then(() => { if (save) toast(`${d.name} is saved.${d.phrases[0] ? ` Say "${d.phrases[0]}".` : ''}`); again(); }, fail); };
  if (edit) return <article className="v-protocols-draft"><Edit p={d} of={d.of} drop={d.id} done={() => { setEdit(false); again(); }} /></article>;
  return <article className="v-protocols-draft"><div><h3>{d.name}</h3><p className="muted">{d.of ? 'This replaces the old steps. ' : 'Not saved yet. '}{says(d)}.{d.thought ? ' The model wrote these steps from your words.' : ''}</p></div>{t ? <Tried t={t} /> : <Steps list={d.steps.map((s) => s.text)} />}
    {d.unknown.length ? <p className="bad">Left out, because no step can do it: {d.unknown.map((u) => `"${u}"`).join(', ')}.</p> : null}{d.notes.map((n) => <p key={n} className="muted">{n}</p>)}
    <div className="row"><button className="primary" disabled={!d.steps.length} onClick={() => answer(true)}>Save</button><button onClick={() => setEdit(true)}>Change</button><button onClick={() => tryOut(d.id, setT)}>Try without doing it</button><button className="quiet" onClick={() => answer(false)}>Do not save</button></div></article>;
}
function One({ p, again }: { p: Protocol; again(): void }) {
  const [edit, setEdit] = useState(false), [t, setT] = useState<ProtocolTry | null>(null), [open, setOpen] = useState(false); const id = { params: { id: p.id } };
  const turn = (on: boolean): void => { void part('PATCH /api/protocols/:id', { ...id, body: { on } }).then((r) => { if (r.notes.length) toast(r.notes.join(' '), 'warn'); again(); }, fail); };
  const run = (): void => { void part('POST /api/protocols/:id/run', id).then((r) => { if (!r.ok) toast(r.why ?? 'It did not start.', 'warn'); }, fail); };
  return <li className={'v-protocols-one' + (p.on ? '' : ' dim')}><div className="v-protocols-top"><div><b>{p.name}</b><p>{p.about ? `${p.about} ` : ''}{says(p)}.</p></div><button type="button" role="switch" aria-checked={p.on} aria-label={`${p.name}: on or off`} className="switch" onClick={() => turn(!p.on)} /></div>
    {edit ? <Edit p={p} of={p.id} done={() => { setEdit(false); again(); }} /> : <>{t ? <Tried t={t} /> : open ? <Steps list={p.steps.map((s) => s.text)} /> : null}
      <div className="row"><button className={p.on ? 'primary' : ''} onClick={run}>Run now</button><button className="quiet" aria-expanded={open || !!t} onClick={() => { setOpen(!(open || t)); setT(null); }}>{open || t ? 'Hide steps' : `${p.steps.length} ${p.steps.length === 1 ? 'step' : 'steps'}`}</button><button className="quiet" onClick={() => tryOut(p.id, setT)}>Try without doing it</button><button className="quiet" onClick={() => setEdit(true)}>Change</button><Sure sure="Delete it" run={() => { void part('DELETE /api/protocols/:id', id).then(again, fail); }}>Delete</Sure></div></>}</li>;
}
function New({ done }: { done(): void }) {
  const [words, setWords] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const send = (): void => { setBusy(true); setBad(''); void part('POST /api/protocols/draft', { body: { words: words.trim() } }).then((r) => { if (r.draft) { setWords(''); done(); } else setBad(r.why ?? 'I do not understand this.'); }, (e: Error) => setBad(e.message)).finally(() => setBusy(false)); };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); if (words.trim().length > 2) send(); }}><label>Make one in your own words<textarea className="field" rows={2} maxLength={2000} value={words} onChange={(e) => setWords(e.target.value)} placeholder="When I say work mode, open Chrome, VS Code and Spotify, put Chrome left and VS Code right, and set the volume to 30" /></label>
    {bad ? <p className="bad" role="alert">{bad}</p> : <p className="muted">You see the steps before anything is saved. Sending, paying and deleting always ask again.</p>}<div className="row"><button className="primary" disabled={busy || words.trim().length < 3}>{busy ? 'Working it out' : 'Show me the steps'}</button></div></form>;
}
function Protocols() {
  const [tick, bump] = useState(0), { data, error, again } = useLoad(() => part('GET /api/protocols'), [tick]);
  useEffect(() => onBeat((e) => { if (e.type === 'protocols.changed' || e.type === 'hello' || (e.type === 'protocol.run' && e.run.state !== 'running')) bump((n) => n + 1); }), []);
  if (error && !data) return <Page title="Routines"><Trouble what="Routines could not be opened." why={error} retry={again} /></Page>; if (!data) return <Page title="Routines"><Loading what="routines" /></Page>;
  const mine = data.protocols.filter((p) => !p.ready), ready = data.protocols.filter((p) => p.ready);
  return <Page title="Routines" sub="One sentence starts many things. Running one needs no model. A routine that starts by itself never takes the mouse, and never sends, pays or deletes.">
    {data.drafts.map((d) => <Draft key={d.id} d={d} again={again} />)}<New done={again} />
    <section className="group"><h3>Yours</h3>{mine.length ? <ul className="list">{mine.map((p) => <One key={p.id} p={p} again={again} />)}</ul> : <Empty title="None yet">Say or write what should happen, and by which words. For several things just once, say them in one go: "open Notepad, Calculator, Paint, my documents and the storage settings".</Empty>}</section>
    {ready.length ? <section className="group"><h3>Ready to use</h3><p className="muted">These are off until you turn them on. Change them as you like.</p><ul className="list">{ready.map((p) => <One key={p.id} p={p} again={again} />)}</ul></section> : null}
    {data.runs.length ? <section className="group"><h3>Lately</h3>{data.runs.slice(0, 10).map((r) => <Fold key={r.id} title={r.name} note={`${r.state === 'done' ? 'done' : r.state === 'stopped' ? 'stopped' : 'not everything worked'}, ${when(r.started)}`}>{r.because ? <p>{cap(r.because)}.</p> : null}<Rows run={r} />{r.summary ? <p>{r.summary}</p> : null}</Fold>)}</section> : null}</Page>;
}
export default defineView({ id: 'routines', title: 'Routines', order: 35, Component: Protocols, keywords: ['protocol', 'routine', 'mode', 'together', 'macro', 'work mode', 'focus', 'good night', 'automation'] });
