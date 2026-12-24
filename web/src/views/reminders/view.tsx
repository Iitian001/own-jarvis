import { useEffect, useState } from 'react';
import { X } from '@phosphor-icons/react';
import type { Job, JobKind, JobRun, JobWhen } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { cap, when, whenWords } from '../../lib/format.ts';
import { answerNudge, fail, go, part, setStore, useStore } from '../../lib/store.ts';
import { Empty, Loading, Page, Sure, Trouble, useLoad } from '../../parts/ui.tsx';

const RAN: Record<JobRun['state'], string> = { started: 'Running now', done: 'Last ran', failed: 'Last try did not work', missed: 'Missed', interrupted: 'Cut off', retry: 'Trying again' };
type Got = { when: JobWhen; nextAt?: number };
function New({ done }: { done(): void }) {
  const [text, setText] = useState(''), [time, setTime] = useState(''), [kind, setKind] = useState<Exclude<JobKind, 'watch'>>('remind'), [got, setGot] = useState<Got | null>(null), [why, setWhy] = useState(''), bg = useStore((s) => s.settings?.background.enabled);
  useEffect(() => { setGot(null); setWhy(''); if (!time.trim()) return; const t = setTimeout(() => { void part('POST /api/jobs/when', { body: { text: time.trim() } }).then((r) => (r.ok && r.when ? setGot({ when: r.when, nextAt: r.nextAt }) : setWhy(r.why ?? 'Try "tomorrow at 9" or "every weekday at 8:30".')), (e: Error) => setWhy(e.message)); }, 250); return () => clearTimeout(t); }, [time]);
  const save = () => { if (!got || !text.trim()) return; const t = text.trim(); void part('POST /api/jobs', { body: { kind, title: t.length > 80 ? t.slice(0, 79) + '…' : t, text: t, when: got.when } }).then(() => { setText(''); setTime(''); done(); }, fail); };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}><div className="seg" role="radiogroup" aria-label="Kind">{([['remind', 'Remind me'], ['act', 'Do something']] as const).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={kind === v} onClick={() => setKind(v)}>{l}</button>)}</div>
    <label>{kind === 'remind' ? 'What about?' : 'What should Jarvis do?'}<input className="field" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={kind === 'remind' ? 'Call the bank' : 'Tell me the news about electric cars'} /></label>
    <label>When?<input className="field" value={time} maxLength={120} onChange={(e) => setTime(e.target.value)} placeholder="tomorrow at 9, or every weekday at 8:30" /></label>
    <p className={'muted' + (why ? ' bad' : '')} role="status">{got ? `${whenWords(got.when)}${got.when.type !== 'once' && got.nextAt ? `. Next: ${when(got.nextAt)}` : ''}` : why || 'Write the time in your own words.'}</p>
    {kind === 'act' && !bg ? <div className="note"><p>Jarvis may not use your model while you are away until you turn that on.</p><button type="button" onClick={() => go('settings', 'background')}>Look at the setting</button></div> : null}
    <div className="row"><button className="primary" disabled={!got || !text.trim()}>{kind === 'remind' ? 'Set reminder' : 'Plan it'}</button></div></form>;
}
function Reminders() {
  const tick = useStore((s) => s.jobsTick), notes = useStore((s) => s.notes), { data, error, again } = useLoad(() => part('GET /api/jobs'), [tick]);
  const jobs = [...(data?.jobs ?? [])].sort((a, b) => Number(b.enabled) - Number(a.enabled) || (a.nextAt ?? 9e15) - (b.nextAt ?? 9e15)), last = (j: Job) => data?.runs.find((r) => r.jobId === j.id);
  const drop = (id: string) => setStore({ notes: notes.filter((x) => x.id !== id) }), nudge = (id: string, answer: 'seen' | 'less' | 'never') => void answerNudge(id, answer);
  const set = (j: Job, enabled: boolean) => { void part('PATCH /api/jobs/:id', { params: { id: j.id }, body: { enabled } }).then(again, fail); };
  return <Page title="Reminders" sub="Things to tell you, and things to do, at a set time.">
    {notes.length ? <section className="group"><h3>Just now</h3><ul className="list">{notes.map((n) => <li key={n.id}><div><b>{n.title}</b>{n.text && n.text !== n.title ? <p>{n.text}</p> : null}<p className="muted">{cap(when(n.at))}{n.late ? ', late because Jarvis was closed' : ''}</p></div>{n.kind === 'nudge' ? <><button className="quiet" onClick={() => nudge(n.id, 'less')}>Less of this</button><Sure sure="Never again" run={() => nudge(n.id, 'never')}>Never</Sure></> : null}<button className="icon" aria-label="Clear" onClick={() => (n.kind === 'nudge' ? nudge(n.id, 'seen') : drop(n.id))}><X size={14} /></button></li>)}</ul></section> : null}
    {error && !data ? <Trouble what="Reminders could not be opened." why={error} retry={again} /> : !data ? <Loading what="reminders" /> : <><New done={again} />{jobs.length ? <ul className="list">{jobs.map((j) => { const r = last(j); return <li key={j.id} className={j.enabled ? '' : 'dim'}><div><b>{j.title}</b><p>{whenWords(j.when)}{j.kind === 'act' ? '. Jarvis does this' : j.kind === 'watch' ? '. Jarvis watches this' : ''}{j.enabled && j.nextAt && j.when.type !== 'once' ? `. Next ${when(j.nextAt)}` : ''}.{r ? <span className={r.state === 'failed' || r.state === 'missed' ? 'bad' : ''}> {RAN[r.state]}{r.state === 'started' ? '' : ` ${when(r.ended ?? r.started)}`}.</span> : null}</p></div>
      <button type="button" role="switch" aria-checked={j.enabled} aria-label={`${j.title}: on or off`} className="switch" onClick={() => set(j, !j.enabled)} /><Sure sure="Remove it" run={() => { void part('DELETE /api/jobs/:id', { params: { id: j.id } }).then(again, fail); }}>Remove</Sure></li>; })}</ul> : <Empty title="Nothing planned">Fill in the form, or just say "remind me tomorrow at 9 to call the bank".</Empty>}</>}</Page>;
}
export default defineView({ id: 'reminders', title: 'Reminders', order: 60, Component: Reminders, keywords: ['schedule', 'timer', 'plan', 'jobs'] });
