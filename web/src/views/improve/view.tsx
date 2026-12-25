import { useEffect, useState } from 'react';
import type { ImproveCheck, ImproveIdea, ImproveState, ImproveStatus, ImproveUpdate, ImproveVersion, PartApi } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { diff } from '../../lib/diff.ts';
import { cap, ms, num, when } from '../../lib/format.ts';
import { fail, go, onBeat, part, saveSettings, toast, useStore } from '../../lib/store.ts';
import { Empty, Fold, Loading, Page, Sure, Switch, Trouble, useLoad } from '../../parts/ui.tsx';
import './improve.css';

/* A page that was open while Jarvis restarted with another version still has the old code: load it again, once. Never while something is written in a box. */
let ran: number | undefined; const look = () => { void part('GET /api/improve').then((s) => { if (ran !== undefined && ran !== s.running) { const go = () => { const e = document.activeElement; if (e instanceof HTMLTextAreaElement && e.value) setTimeout(go, 5000); else location.reload(); }; go(); } ran = s.running; }, () => {}); };
onBeat((e) => { if (e.type === 'hello') look(); });

const STATE: Record<ImproveState, string> = { writing: 'Working on a copy', checking: 'Checking', ready: 'Waits for your answer', testing: 'Testing', waiting: 'Ready, waits for a quiet moment', done: 'In use', paused: 'Paused', failed: 'Did not work out', dropped: 'Dropped', returned: 'Taken back' };
const LIVE = new Set<ImproveState>(['writing', 'checking', 'ready', 'testing', 'waiting', 'paused']);
type Do = PartApi['POST /api/improve/updates/:id']['body']['do'];
const act = (id: string, what: Do) => { void part('POST /api/improve/updates/:id', { params: { id }, body: { do: what } }).then((r) => { if (!r.ok) toast(r.why ?? 'That did not work.', 'warn'); }, fail); };

const Checks = ({ list }: { list: ImproveCheck[] }) => <ul className="v-improve-checks">{list.map((c) => <li key={c.name} className={c.ok ? 'ok' : c.ok === false ? 'bad' : ''}><b>{c.name}</b><span>{c.ok ? 'passed' : c.ok === false ? 'failed' : 'not possible here'}{c.ms ? ` in ${ms(c.ms)}` : ''}</span>{c.detail ? <p className="muted">{c.detail}</p> : null}</li>)}</ul>;
/** The change itself: old lines and new lines of each file. */
function Changes({ id, stamp }: { id: string; stamp: number }) {
  const { data, error } = useLoad(() => part('GET /api/improve/updates/:id', { params: { id } }), [id, stamp]); if (error && !data) return <p className="muted">The change could not be read: {error}</p>; if (!data) return <Loading what="the change" />; if (!data.changes.length) return <p className="muted">There is nothing to show any more.</p>;
  return <>{data.changes.map((c) => <section key={c.path} className="v-improve-file"><h4>{c.path}{c.before === null ? <i> new file</i> : null}</h4><pre>{diff(c.before ?? '', c.after).map((b, i, all) => {
    if (b.is !== 'same') return b.is === 'old' ? <del key={i}>{b.text}</del> : <ins key={i}>{b.text}</ins>; const l = b.text.split('\n'), top = i > 0 ? 3 : 0, end = i < all.length - 1 ? 4 : 0; return <span key={i}>{l.length > top + end + 2 ? `${l.slice(0, top).join('\n')}${top ? '\n' : ''}   … ${l.length - top - end} lines as before …\n${end ? l.slice(-end).join('\n') : ''}` : b.text}</span>; })}</pre></section>)}</>;
}
function Update({ u, starter }: { u: ImproveUpdate; starter: boolean }) {
  const busy = ['writing', 'checking', 'testing'].includes(u.state);
  return <article className="v-improve-now"><header><div><h3>{u.title}</h3><p className="muted" role="status">{STATE[u.state]}{u.doing ? `: ${u.doing}` : u.paused ? `: ${u.paused.text}` : ''}</p></div></header>
    {u.summary && !busy ? <p>{u.summary}</p> : null}
    {u.state === 'ready' ? <p className="muted">Nothing of it has run yet. The question shows the whole change, what is tested after your yes, and how to undo it.</p> : null}
    {u.numbers.length ? <dl className="v-improve-nums">{u.numbers.map((n) => <div key={n.what}><dt>{n.what}</dt><dd><span>{n.before}</span> before, <b>{n.after}</b> now</dd></div>)}</dl> : null}
    {u.files.length ? <Fold title={`The change: ${u.files.length} ${u.files.length === 1 ? 'file' : 'files'}`} note={`${u.files.reduce((n, f) => n + f.added, 0)} new lines, ${u.files.reduce((n, f) => n + f.removed, 0)} removed`}><Changes id={u.id} stamp={u.state === 'ready' ? 1 : 0} /></Fold> : null}
    {u.checks.length ? <Fold title="Checks" note={`${u.checks.filter((c) => c.ok).length} passed`} open={u.state === 'testing'}><Checks list={u.checks} /></Fold> : null}
    <div className="row">{u.state === 'ready' ? <button className="primary" disabled={u.asked} onClick={() => act(u.id, 'ask')}>{u.asked ? 'The question is open' : 'Show me the question'}</button> : null}
      {u.state === 'paused' ? <button className="primary" onClick={() => act(u.id, 'go')}>Continue</button> : null}{busy ? <button onClick={() => act(u.id, 'stop')}>Stop</button> : null}
      {u.state === 'waiting' && starter ? <button className="primary" onClick={() => act(u.id, 'restart')}>Restart now</button> : null}{u.state !== 'waiting' && !u.asked ? <Sure sure="Drop it" run={() => act(u.id, 'drop')}>Drop it</Sure> : null}<span className="muted num">{num(u.tokens)} tokens</span></div></article>;
}
function Idea({ i, busy }: { i: ImproveIdea; busy: boolean }) {
  const drop = () => { void part('POST /api/improve/ideas/:id', { params: { id: i.id }, body: { do: 'drop' } }).catch(fail); };
  const skill = () => { void part('POST /api/improve/ideas/:id', { params: { id: i.id }, body: { do: 'skill' } }).then((r) => { toast('I am writing the skill. This can take a minute.'); return part('POST /api/skills/make', { body: { request: `The owner asks for this kind of thing often. Make it a skill: ${r.words ?? i.title}` } }); }).then((r) => { toast(r.ok ? `The skill "${r.skill.name}" is written and tested. Look at it before you switch it on.` : 'The skill did not pass its tests. It is saved as a draft.', r.ok ? 'info' : 'warn'); go('settings', 'skills'); }, fail); };
  return <li><div><b>{i.title}</b><p>{i.why}</p></div>{i.kind === 'code' ? <button disabled={busy} title={busy ? 'One update at a time' : undefined} onClick={() => { void part('POST /api/improve/updates', { body: { idea: i.id } }).catch(fail); }}>Prepare it</button> : i.kind === 'skill' ? <button onClick={skill}>Make the skill</button> : null}<button className="quiet" onClick={drop} aria-label={`No thanks: ${i.title}`}>No thanks</button></li>;
}
function Versions({ s }: { s: ImproveStatus }) {
  const use = (n: number) => { void part('POST /api/improve/version', { body: { n } }).then((r) => toast(r.say, r.ok ? 'info' : 'warn'), fail); }, info = (v: ImproveVersion) => [v.made ? `Made ${when(v.made)}` : '', v.bad ? `Did not work: ${v.bad}` : '', v.older ? 'Made for an older download' : '', ...v.numbers.map((n) => `${n.what}: ${n.before} before, ${n.after} after`)].filter(Boolean).join('. ');
  return <><ul className="list">{s.versions.map((v) => <li key={v.n} className={v.bad || v.older ? 'dim' : ''}><div><b>{v.n ? `Version ${v.n}: ${v.title}` : 'Original'}</b><p>{v.n ? info(v) : v.title}</p></div>{v.inUse ? <span className="ok">In use</span> : v.bad || v.older ? null : <Sure className="" sure="Restart with it" run={() => use(v.n)}>{v.n === s.previous && v.n < s.running ? 'Go back' : 'Use this version'}</Sure>}</li>)}</ul>
    <Fold title="If the page ever stays empty"><p>Open a terminal in the folder of Jarvis and type one of these:</p><pre className="args">npm start -- --previous{'\n'}npm start -- --original</pre><p className="muted">The first one goes one version back. The second one uses your own download without any of my changes. Nothing you saved is lost.</p></Fold></>;
}
function Improve() {
  const [tick, bump] = useState(0), [words, setWords] = useState(''), [busy, setBusy] = useState(false), set = useStore((x) => x.settings), { data: s, error, again } = useLoad(() => part('GET /api/improve'), [tick]);
  useEffect(() => onBeat((e) => { if (e.type === 'improve.changed' || e.type === 'hello') bump((n) => n + 1); }), []);
  if (error && !s) return <Page title="Improve"><Trouble what="This page could not be opened." why={error} retry={again} /></Page>; if (!s) return <Page title="Improve"><Loading what="ideas" /></Page>;
  const live = s.updates.filter((u) => LIVE.has(u.state)), over = s.updates.filter((u) => !LIVE.has(u.state)), start = () => { setBusy(true); void part('POST /api/improve/updates', { body: { words: words.trim() } }).then(() => setWords(''), fail).finally(() => setBusy(false)); };
  return <Page title="Improve" sub="Jarvis can change its own code. It works on a copy, asks you once, tests everything, and can always go back.">
    {s.note ? <div className="note" role="status"><p className={s.note.level === 'warn' ? 'bad' : ''}>{s.note.text}</p><button onClick={() => { void part('POST /api/improve/seen').then(() => bump((n) => n + 1), fail); }}>Okay</button></div> : null}
    {s.redo && !live.length ? <div className="note"><p><b>Your download is newer than my changes.</b> I can put them on top again: {s.redo.titles.join(', ')}.</p><button className="primary" onClick={() => { void part('POST /api/improve/updates', { body: { idea: 'redo' } }).catch(fail); }}>Put them on top</button></div> : null}
    {live.map((u) => <Update key={u.id} u={u} starter={s.starter} />)}
    {!live.length ? <form className="form" onSubmit={(e) => { e.preventDefault(); if (words.trim().length >= 8) start(); }}><label>What should be better?<textarea className="field" rows={2} maxLength={4000} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Understand &quot;hide everything&quot; at once" /></label><p className="muted">I may change how pages look, my wording, quick commands and lookups. What I ask you, the Stop button, sign-in and keys stay as they are.</p><div className="row"><button className="primary" disabled={busy || words.trim().length < 8}>Prepare an update</button></div></form> : null}
    <section className="group"><h3>Ideas</h3>{s.ideas.length ? <ul className="list">{s.ideas.map((i) => <Idea key={i.id} i={i} busy={!!live.length} />)}</ul> : <Empty title="No ideas yet">I notice when something is slow or when you say the same thing again and again.</Empty>}
      <div className="row"><button onClick={() => { void part('POST /api/improve/review').then((r) => toast(r.found ? `${r.found} new ${r.found === 1 ? 'idea' : 'ideas'}.` : 'Nothing new.'), fail); }}>Look for ideas now</button></div></section>
    <section className="group"><h3>Versions</h3><Versions s={s} /></section>
    {over.length ? <section className="group"><h3>Earlier</h3><ul className="list">{over.map((u) => <li key={u.id}><div><b>{u.title}</b><p>{STATE[u.state]}{u.version ? `, version ${u.version}` : ''}, {when(u.updated)}.</p>{u.error ? <p className="v-improve-why">{u.error}</p> : null}{u.checks.length ? <Fold title="Checks" note={`${u.checks.filter((c) => c.ok).length} passed`}><Checks list={u.checks} /></Fold> : null}</div>{u.state !== 'done' && !live.length ? <button onClick={() => act(u.id, 'again')}>Try again</button> : null}</li>)}</ul></section> : null}
    {set ? <section className="group"><h3>By itself</h3><Switch label="Keep a journal and notes for ideas" hint="What you asked, how it went and how long it took. Never private chats. It stays on this laptop. The Journal page shows it." on={set.improve.learn} set={(learn) => saveSettings({ improve: { learn } })} /><Switch label="Look back once a week" hint="Costs no tokens. You choose what I do with the ideas." on={set.improve.weekly} set={(weekly) => saveSettings({ improve: { weekly } })} />
      <Switch label="Prepare one update a day by itself" hint={set.background.enabled ? 'It still asks you before anything runs.' : 'Needs "Work when I am not asking" in Settings.'} disabled={!set.background.enabled} on={set.improve.prepare && set.background.enabled} set={(prepare) => saveSettings({ improve: { prepare } })} /><p className="muted">{cap(num(s.tokens.today))} of {num(s.tokens.most)} tokens used today. <button className="quiet" onClick={() => go('settings', 'limits')}>Change the limit</button></p></section> : null}
  </Page>;
}
export default defineView({ id: 'improve', title: 'Improve', order: 70, Component: Improve, keywords: ['update', 'version', 'go back', 'code', 'better', 'ideas', 'upgrade'] });
