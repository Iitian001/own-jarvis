import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ActionKind, Approval, RunOrigin } from '../../../shared/index.ts';
import { api } from '../lib/link.ts';
import { clock } from '../lib/format.ts';
import { answer, fail, toast, useStore } from '../lib/store.ts';
import { Fold } from './ui.tsx';

const WHAT: Record<ActionKind, string> = { send: 'Sends something out', buy: 'Spends money', delete: 'Deletes', secret: 'Uses a password or key', shell: 'Runs a command on this computer', unclear: 'Jarvis cannot tell what this does', write: 'Changes something', external: 'Uses another service', local: 'Small change on this computer', read: 'Reads' };
const WHO: Record<RunOrigin, string> = { owner: 'your message', voice: 'something you said', agent: 'an agent', schedule: 'a planned job', watcher: 'a watcher', proactive: 'Jarvis itself' };

export function Approvals() { const list = useStore((s) => s.approvals); const a = list[0]; return a ? <Card key={a.id} a={a} more={list.length - 1} /> : null; }

function Card({ a, more }: { a: Approval; more: number }) {
  const box = useRef<HTMLElement>(null), pre = useRef<HTMLPreElement>(null), [ready, setReady] = useState(false), [sent, setSent] = useState(false), [rest, setRest] = useState(false);
  const agent = useStore((s) => (a.agentId ? Object.values(s.missions).flatMap((m) => m.agents).find((x) => x.id === a.agentId)?.name : undefined));
  // The card can appear right under the pointer: a click already on its way must not count as an answer.
  useEffect(() => { const t = setTimeout(() => setReady(true), 700); const el = document.activeElement; if (!el || el === document.body || !(el instanceof HTMLTextAreaElement && el.value)) box.current?.focus({ preventScroll: true }); return () => clearTimeout(t); }, []);
  const look = () => { const p = pre.current; if (p) setRest(p.scrollHeight - p.scrollTop - p.clientHeight > 4); }; useLayoutEffect(look, [a.preview]);
  const say = (yes: boolean) => { setSent(true); void answer(a, yes).then((ok) => { if (!ok) setSent(false); }); };
  const canGrant = a.risk === 2 && ['write', 'external', 'local'].includes(a.kind);
  return <section ref={box} tabIndex={-1} role="alertdialog" aria-labelledby="ap-t" aria-describedby="ap-d" className={'approval risk-' + a.risk}>
    <p className="ap-kind">{WHAT[a.kind]}{a.reversible ? ', can be undone' : ''}{more ? <span>{more} more after this</span> : null}</p>
    <h2 id="ap-t">{a.title}</h2>
    <pre ref={pre} id="ap-d" tabIndex={0} onScroll={look}>{a.preview}</pre>{rest ? <p className="ap-more">There is more. Scroll down inside the box to read all of it.</p> : null}
    <p className="by">{a.reason} Asked for by {agent ? `the agent ${agent}` : WHO[a.origin]}. The question ends at {clock(a.expires)}.</p>
    <div className="row"><button className="primary attn" disabled={!ready || sent} onClick={() => say(true)}>Allow once</button><button disabled={sent} onClick={() => say(false)}>Do not allow</button>
      {canGrant ? <button className="quiet" disabled={!ready || sent} onClick={() => { void api('POST /api/grants', {}, { tool: a.tool, days: 30 }).then(() => { toast('Allowed for 30 days. You can take it back in Settings, Safety.'); say(true); }, fail); }}>Allow this kind for 30 days</button> : null}</div>
    <Fold title="Exact details"><pre className="args">{a.tool}{'\n'}{JSON.stringify(a.args, null, 2)}</pre></Fold></section>;
}
