import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ActionKind, RunOrigin } from '../../../shared/index.ts';
import { api } from '../lib/link.ts';
import { clock } from '../lib/format.ts';
import { diff } from '../lib/diff.ts';
import { answer, fail, part, toast, useStore, type Question } from '../lib/store.ts';
import { Fold } from './ui.tsx';

const WHAT: Record<ActionKind, string> = { send: 'Sends something out', buy: 'Spends money', delete: 'Deletes', secret: 'Uses a password or key', shell: 'Runs a command on this computer', unclear: 'Jarvis cannot tell what this does', write: 'Changes something', external: 'Uses another service', local: 'Small change on this computer', read: 'Reads' };
const WHO: Record<RunOrigin, string> = { owner: 'your message', voice: 'something you said', agent: 'an agent', schedule: 'a planned job', watcher: 'a watcher', proactive: 'Jarvis itself' };

export function Approvals() { const list = useStore((s) => s.approvals); const a = list[0]; return a ? <Card key={a.id} a={a} more={list.length - 1} /> : null; }

/** The preview, with the steps as a real list. When a line of the plan is not found in the preview, both are shown whole: nothing may get lost. */
function What({ a }: { a: Question }) {
  const plan = a.steps?.map((x, i) => `${i + 1}. ${x.text}${x.detail ? `: ${x.detail}` : ''}`).join('\n') ?? '', at = plan ? a.preview.indexOf(plan) : -1, before = at < 0 ? '' : a.preview.slice(0, at).trimEnd(), after = at < 0 ? a.preview : a.preview.slice(at + plan.length).trimStart();
  return <>{a.changes?.length ? <section className="ap-new" aria-label="What changed"><b>Changed since you last saw it</b><dl>{a.changes.map((c, i) => <div key={i}><dt>{c.label}</dt><dd>{!c.before ? <ins>{c.after}</ins> : !c.after ? <del>{c.before}</del> : <Diff a={c.before} b={c.after} />}</dd></div>)}</dl></section>
    : a.was !== undefined ? <section className="ap-new" aria-label="What changed"><b>Changed since you last saw it</b><p><Diff a={a.was} b={a.preview} /></p></section> : null}
    {before ? <pre>{before}</pre> : null}{a.steps?.length ? <ol className="ap-steps">{a.steps.map((x, i) => <li key={i}>{x.text}{x.detail ? <pre>{x.detail}</pre> : null}</li>)}</ol> : null}{after ? <pre>{after}</pre> : null}</>;
}
const Diff = ({ a, b }: { a: string; b: string }) => <>{diff(a, b).map((x, i) => (x.is === 'old' ? <del key={i}>{x.text}</del> : x.is === 'new' ? <ins key={i}>{x.text}</ins> : <span key={i}>{x.text}</span>))}</>;

function Card({ a, more }: { a: Question; more: number }) {
  const box = useRef<HTMLElement>(null), pre = useRef<HTMLDivElement>(null), [ready, setReady] = useState(false), [sent, setSent] = useState(false), [rest, setRest] = useState(false);
  const agent = useStore((s) => (a.agentId ? Object.values(s.missions).flatMap((m) => m.agents).find((x) => x.id === a.agentId)?.name : undefined));
  // The card can appear right under the pointer: a click already on its way must not count as an answer.
  useEffect(() => { const t = setTimeout(() => setReady(true), 700); const el = document.activeElement; if (!el || el === document.body || !(el instanceof HTMLTextAreaElement && el.value)) box.current?.focus({ preventScroll: true }); return () => clearTimeout(t); }, []);
  const look = () => { const p = pre.current; if (p) setRest(p.scrollHeight - p.scrollTop - p.clientHeight > 4); }; useLayoutEffect(() => { look(); const o = new ResizeObserver(look); if (pre.current) o.observe(pre.current); return () => o.disconnect(); }, [a.id]); // eslint-disable-line
  const say = (yes: boolean) => { setSent(true); void answer(a, yes).then((ok) => { if (!ok) setSent(false); }); };
  const always = (a.args as { always?: { key: string; label: string } } | null)?.always;
  const canGrant = a.risk === 2 && ['write', 'external', 'local'].includes(a.kind);
  return <section ref={box} tabIndex={-1} role="alertdialog" aria-labelledby="ap-t" aria-describedby="ap-d" className={'approval risk-' + a.risk}>
    <p className="ap-kind">{a.tool === 'apply_update' ? 'Changes the code of Jarvis' : WHAT[a.kind]}{a.reversible ? ', can be undone' : ''}{more ? <span>{more} more after this</span> : null}</p>
    <h2 id="ap-t">{a.title}</h2>
    <div ref={pre} id="ap-d" className="ap-what" tabIndex={0} onScroll={look}><What a={a} /></div>{rest ? <p className="ap-more">There is more. Scroll down inside the box to read all of it.</p> : null}
    <p className="by">{a.reason} Asked for by {agent ? `the agent ${agent}` : WHO[a.origin]}. The question ends at {clock(a.expires)}. On Windows, Ctrl+Alt+Y allows and Ctrl+Alt+N refuses, with the left Alt key. Let go of all keys between two questions. Allow with the mouse still works.</p>
    <div className="row"><button className="primary attn" disabled={!ready || sent} onClick={() => say(true)}>Allow once</button><button disabled={sent} onClick={() => say(false)}>Do not allow</button>
      {canGrant ? <button className="quiet" disabled={!ready || sent} onClick={() => { void api('POST /api/grants', {}, { tool: a.tool, days: 30 }).then(() => { toast('Allowed for 30 days. You can take it back in Settings, Safety.'); say(true); }, fail); }}>Allow this kind for 30 days</button> : null}
      {always && a.kind === 'unclear' ? <button className="quiet" disabled={!ready || sent} onClick={() => { setSent(true); void part('POST /api/screen/trust', { body: { key: always.key } }).then((r) => { if (r.ok) toast('I will not ask about this button again. You can take it back in Settings, Screen.'); say(true); }, (e) => { setSent(false); fail(e); }); }}>{always.label}</button> : null}</div>
    <Fold title="Exact details"><pre className="args">{a.tool}{'\n'}{JSON.stringify(a.args, null, 2)}</pre></Fold></section>;
}
