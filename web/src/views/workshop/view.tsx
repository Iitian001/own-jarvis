import { useEffect, useRef, useState } from 'react';
import type { PartApi, Project, ProjectChange, ProjectDetail, ProjectRound, RoundState } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { diff } from '../../lib/diff.ts';
import { ms, num, when } from '../../lib/format.ts';
import { getFile } from '../../lib/link.ts';
import { fail, onBeat, part, toast, useStore } from '../../lib/store.ts';
import { doing } from '../../parts/mission.tsx';
import { Empty, Fold, Loading, Page, Sure, Trouble, useLoad, useNow } from '../../parts/ui.tsx';
import './workshop.css';

const KIND: Record<Project['kind'], string> = { page: 'Page', program: 'Program', folder: 'Your folder' };
const STATE: Record<RoundState, string> = { working: 'Work is going on', done: 'Ready', unsure: 'There, but not proven', refused: 'You said no', stopped: 'Stopped in the middle', failed: 'Did not work' };
type Do = PartApi['POST /api/workshop/:id']['body']['do'];
const act = (id: string, what: Do, then?: () => void): void => { void part('POST /api/workshop/:id', { params: { id }, body: { do: what } }).then((r) => { if (!r.ok) toast(r.why ?? 'That did not work.', 'warn'); else then?.(); }, fail); };
/** Changes come as a sign only; the list is then read again. */
const useBeat = (id?: string): number => { const [n, set] = useState(0); useEffect(() => onBeat((e) => { if (e.type === 'hello' || (e.type === 'workshop.changed' && (!id || e.id === id))) set((x) => x + 1); }), [id]); return n; };

function Picture({ id, name }: { id: string; name: string }) {
  const [u, set] = useState(''); useEffect(() => { let on = true, url = ''; getFile(id).then((b) => { if (on) { url = URL.createObjectURL(b); set(url); } }, () => {}); return () => { on = false; if (url) URL.revokeObjectURL(url); }; }, [id]);
  return u ? <img className="v-workshop-pic" src={u} alt={`How ${name} looks`} /> : null;
}
/** Every line that is different. */
const Changes = ({ list }: { list: ProjectChange[] }) => list.length ? <>{list.map((c) => <section key={c.path} className="v-workshop-file"><h4>{c.path}{c.before === null ? <i> new file</i> : c.after === null ? <i> taken away</i> : null}</h4><pre>{diff(c.before ?? '', c.after ?? '').map((b, i, all) => {
  if (b.is !== 'same') return b.is === 'old' ? <del key={i}>{b.text}</del> : <ins key={i}>{b.text}</ins>; const l = b.text.split('\n'), top = i > 0 ? 3 : 0, end = i < all.length - 1 ? 4 : 0;
  return <span key={i}>{l.length > top + end + 2 ? `${l.slice(0, top).join('\n')}${top ? '\n' : ''}   … ${l.length - top - end} lines as before …\n${end ? l.slice(-end).join('\n') : ''}` : b.text}</span>; })}</pre></section>)}</> : <p className="muted">No file is different.</p>;
function Round({ p, r, busy }: { p: Project; r: ProjectRound; busy: boolean }) {
  const [open, setOpen] = useState(false), { data, error } = useLoad(() => (open && r.version !== r.from ? part('GET /api/workshop/:id/changes/:version', { params: { id: p.id, version: String(r.version) } }) : Promise.resolve(undefined)), [open, r.version, r.state]);
  const back = (version: number) => { void part('POST /api/workshop/:id/back', { params: { id: p.id }, body: { version } }).then((x) => toast(x.say, x.ok ? 'info' : 'warn'), fail); }, passed = r.checks.filter((c) => c.ok).length, here = r.version === p.version && r.version !== r.from;
  return <li className="mission-row"><div className="v-workshop-round"><button className="row-main" aria-expanded={open} onClick={() => setOpen(!open)}><b>{r.words.length > 160 ? `${r.words.slice(0, 160)}…` : r.words}</b><p><span className={r.state === 'done' ? 'ok' : r.state === 'working' ? '' : 'bad'}>{STATE[r.state]}</span>, {when(r.made)}{r.checks.length ? `, ${passed} of ${r.checks.length} checks passed` : ''}{r.version !== r.from ? `, version ${r.version}` : ''}</p></button>
    {here && !busy && (r.from || p.kind === 'folder') ? <button onClick={() => back(r.from)}>Undo</button> : r.version !== r.from && !here && !busy ? <button className="quiet" onClick={() => back(r.version)}>Use this version</button> : null}</div>
    {open ? <div className="mission-body">{r.words.length > 160 ? <p>{r.words}</p> : null}{r.note ? <p>{r.note}</p> : null}{r.checks.length ? <ul className="v-workshop-checks">{r.checks.map((c, i) => <li key={i} className={c.ok ? 'ok' : 'bad'}><b>{c.name}</b><span>{c.ok ? 'passed' : 'failed'}</span>{c.detail ? <p>{c.detail}</p> : null}</li>)}</ul> : null}
      {r.version === r.from ? <p className="muted">No file was changed.</p> : error ? <p className="bad">{error}</p> : data ? <Changes list={data.changes} /> : <Loading what="the changes" />}</div> : null}</li>;
}
function File({ p, path, size }: { p: ProjectDetail; path: string; size: number }) {
  const [open, setOpen] = useState(false), { data, error } = useLoad(() => (open ? part('GET /api/workshop/:id/file', { params: { id: p.id }, query: { path } }) : Promise.resolve(undefined)), [open, p.updated]);
  return <li className="mission-row"><button className="row-main" aria-expanded={open} onClick={() => setOpen(!open)}><b className="plain">{path}</b><p>{size < 1000 ? `${size} bytes` : `${num(Math.round(size / 1000))} KB`}</p></button>{open ? error ? <p className="bad">{error}</p> : data ? <pre className="v-workshop-text">{data.text}</pre> : <Loading what="the file" /> : null}</li>;
}
/** The agents at work on it, live. */
function Work({ p }: { p: Project }) {
  const m = useStore((s) => (p.busy ? s.missions[p.busy.missionId] : undefined)), now = useNow(!!p.busy); if (!p.busy) return null; const wait = p.busy.state === 'needs-owner';
  return <section className="v-workshop-work" aria-live="polite">{wait ? <div className="trouble"><div><b>It waits for you</b><p>{p.busy.doing ?? 'It stopped before it was finished.'}</p><p>What was made so far is kept.</p></div><button className="primary" onClick={() => act(p.id, 'go')}>Go on</button></div> : <p><b>{doing(p.busy.doing, 'Starting')}</b></p>}
    {m?.agents.length ? <ul className="list">{m.agents.map((a) => { const on = ['running', 'waiting', 'queued'].includes(a.state); return <li key={a.id} className={on ? '' : 'dim'}><div><b>{a.name}</b><p>{a.error ? a.error : on ? doing(a.doing, a.state === 'queued' ? 'Waiting for its turn' : 'Working') : a.result ?? (a.state === 'done' ? 'Finished' : 'Stopped')}</p></div>{a.started ? <span className="num">{ms((a.ended ?? now) - a.started)}</span> : null}</li>; })}</ul> : null}
    <div className="row"><button onClick={() => act(p.id, 'stop')}>Stop</button>{m ? <span className="muted num">{num(m.spent.tokens)} of {num(m.budget.tokens)} tokens</span> : null}</div></section>;
}
function Start({ p }: { p: ProjectDetail }) {
  const [args, setArgs] = useState(''), [folder, setFolder] = useState(''), box = useRef<HTMLPreElement>(null), text = p.running?.out ?? p.last?.out ?? ''; useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [text]);
  const go = () => { void part('POST /api/workshop/:id/start', { params: { id: p.id }, body: { args, ...(folder.trim() ? { folder: folder.trim() } : {}) } }).then(() => toast('I ask you before it starts.'), fail); };
  return <section className="group"><h3>Start it</h3>{p.running ? <p>It is running. <button onClick={() => act(p.id, 'stop')}>Stop</button></p> : <form className="form" onSubmit={(e) => { e.preventDefault(); go(); }}>
    <label>Folder it works in <i>Empty: its own folder &quot;results&quot;</i><input className="field" value={folder} maxLength={1000} onChange={(e) => setFolder(e.target.value)} placeholder="Pictures/Holiday" /></label>
    <label>Options <i>Without --go it only shows what it would change</i><input className="field mono" value={args} maxLength={1000} onChange={(e) => setArgs(e.target.value)} placeholder="--go" /></label><div className="row"><button className="primary">Start</button></div></form>}
    {!p.running && p.last ? <p className="muted">Last time, {when(p.last.at)}: {p.last.ok ? 'finished.' : (p.last.note ?? 'it did not finish well.')}{p.last.made.length ? ` New: ${p.last.made.join(', ')}` : ''}</p> : null}{p.running || p.last ? <pre ref={box} className="v-workshop-text">{text || '(it wrote nothing)'}</pre> : null}</section>;
}
function One({ id, close }: { id: string; close(): void }) {
  const beat = useBeat(id), { data: p, error, again } = useLoad(() => part('GET /api/workshop/:id', { params: { id } }), [id, beat]), [words, setWords] = useState(''), [sent, setSent] = useState(false);
  if (error && !p) return <Page title="Workshop" side={<button onClick={close}>All projects</button>}><Trouble what="This project could not be opened." why={error} retry={again} /></Page>; if (!p) return <Page title="Workshop"><Loading what="the project" /></Page>;
  const last = p.rounds.find((r) => !r.own), odd = !p.busy && last && ['unsure', 'stopped', 'failed'].includes(last.state), change = () => { setSent(true); void part('POST /api/workshop/:id/change', { params: { id }, body: { words: words.trim() } }).then(() => setWords(''), fail).finally(() => setSent(false)); };
  return <Page title={p.name} sub={p.summary ?? (p.busy ? 'The agents have just begun.' : undefined)} side={<button onClick={close}>All projects</button>}>
    <div className="row">{p.kind === 'page' && p.url ? <button className="primary" onClick={() => act(id, 'open')}>Open</button> : null}{p.dir ? <button onClick={() => act(id, 'show')}>Show its folder</button> : null}<Sure sure="Take off the list" run={() => act(id, 'forget', close)}>Remove from list</Sure></div>
    <Work p={p} />
    {odd ? <div className="trouble"><div><b>{STATE[last.state]}</b><p>{last.note ?? 'It is not finished.'}</p></div><button className="primary" onClick={() => act(id, 'go')}>Go on</button></div> : null}
    {p.picture ? <Picture id={p.picture} name={p.name} /> : null}
    {p.how ? <section className="group"><h3>{p.kind === 'folder' ? 'How it is started' : 'How to use it'}</h3><p>{p.how}</p></section> : null}
    {p.busy ? null : <form className="form" onSubmit={(e) => { e.preventDefault(); if (words.trim().length > 2) change(); }}><label>What should be different?<textarea className="field" rows={2} maxLength={6000} value={words} onChange={(e) => setWords(e.target.value)} placeholder={p.kind === 'folder' ? 'Show an error when the file is missing' : 'Change the colour to blue'} /></label>{p.kind === 'folder' ? <p className="muted">You see every changed line before anything is saved.</p> : null}<div className="row"><button className="primary" disabled={sent || words.trim().length < 3}>Change it</button></div></form>}
    {p.kind === 'program' && p.version ? <Start p={p} /> : null}
    {p.rounds.length ? <section className="group"><h3>Versions</h3><ul className="list">{p.rounds.map((r, i) => <Round key={`${r.version}-${r.made}-${i}`} p={p} r={r} busy={!!p.busy} />)}</ul></section> : null}
    {p.files.length ? <Fold title={p.kind === 'folder' ? 'Files I changed' : 'Files'} note={`${p.files.length}`}><ul className="list">{p.files.map((f) => <File key={f.path} p={p} path={f.path} size={f.size} />)}</ul></Fold> : null}
    <Fold title="What it can do on this computer"><ul className="v-workshop-walls">{p.walls.map((w) => <li key={w}>{w}</li>)}</ul>{p.dir ? <p className="muted">{p.dir}</p> : null}</Fold></Page>;
}
function Workshop() {
  const beat = useBeat(), { data, error, again } = useLoad(() => part('GET /api/workshop'), [beat]), [at, setAt] = useState<string>(), [words, setWords] = useState(''), [folder, setFolder] = useState(''), [sent, setSent] = useState(false);
  if (at) return <One key={at} id={at} close={() => setAt(undefined)} />;
  const start = (body: { words: string } | { folder: string }) => { setSent(true); void part('POST /api/workshop', { body }).then((r) => { setWords(''); setFolder(''); setAt(r.id); }, fail).finally(() => setSent(false)); };
  return <Page title="Workshop" sub="Say what you need. Several agents write it at the same time, test it, and show it to you.">
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (words.trim().length > 2) start({ words: words.trim() }); }}><label>What should I build?<textarea className="field" rows={3} maxLength={6000} value={words} onChange={(e) => setWords(e.target.value)} placeholder="A website for my flower shop, with opening hours and a picture gallery" /></label><p className="muted">Pages, small games, and programs that work on your files.</p><div className="row"><button className="primary" disabled={sent || words.trim().length < 3}>Build it</button></div></form>
    <Fold title="Look at a folder I already have"><form className="form" onSubmit={(e) => { e.preventDefault(); if (folder.trim()) start({ folder: folder.trim() }); }}><label>Folder<input className="field" value={folder} maxLength={1000} onChange={(e) => setFolder(e.target.value)} placeholder="Documents/my-shop" /></label><p className="muted">I read it and explain it. What the AI reads goes to the provider you use. I change nothing until you have seen every line.</p><div className="row"><button disabled={sent || !folder.trim()}>Read it</button></div></form></Fold>
    {error && !data ? <Trouble what="The projects could not be loaded." why={error} retry={again} /> : !data ? <Loading what="projects" /> : data.length ? <section className="group"><h3>Projects</h3><ul className="list">{data.map((p) => <li key={p.id}><button className="row-main" onClick={() => setAt(p.id)}><b>{p.name}</b><p>{p.busy ? p.busy.state === 'needs-owner' ? <span className="bad">Waits for you</span> : doing(p.busy.doing, 'Work is going on') : p.running ? 'Running now' : <span className={p.rounds[0] && !['done', 'refused'].includes(p.rounds[0].state) ? 'bad' : ''}>{p.rounds[0] ? STATE[p.rounds[0].state] : ''}</span>}. {KIND[p.kind]}, {when(p.updated)}</p></button>{p.busy && p.busy.state !== 'needs-owner' ? <button onClick={() => act(p.id, 'stop')}>Stop</button> : p.url && !p.busy ? <button onClick={() => act(p.id, 'open')}>Open</button> : null}</li>)}</ul></section> : <Empty title="No projects yet">Your projects are kept in Documents, in the folder Jarvis Projects.</Empty>}</Page>;
}
export default defineView({ id: 'workshop', title: 'Workshop', order: 30, Component: Workshop, keywords: ['build', 'website', 'game', 'program', 'project', 'code', 'folder'] });
