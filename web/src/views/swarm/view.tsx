import type { Agent, Mission } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { ms } from '../../lib/format.ts';
import { go, loadMissions, useStore } from '../../lib/store.ts';
import { Carry, doing, isLive, NewCouncil, NewMission, spentLine, STATE, stopMission } from '../../parts/mission.tsx';
import { Fold, Loading, Page, Trouble, useNow } from '../../parts/ui.tsx';

const WORDS: Record<Agent['state'], string> = { queued: 'Waiting for a free place', running: 'Working', waiting: 'Waiting', done: 'Finished', failed: 'Did not work', stopped: 'Stopped' };
function Live({ m, now }: { m: Mission; now: number }) {
  const used = Math.min(100, (m.spent.tokens / Math.max(1, m.budget.tokens)) * 100);
  return <section className="mission"><header><div><h3 title={m.goal}>{m.goal.length > 240 ? `${m.goal.slice(0, 240)}…` : m.goal}</h3><p className="muted">{m.kind === 'council' ? 'Council. ' : m.kind === 'workshop' ? 'Workshop. ' : ''}{STATE[m.state]}. {spentLine(m, now)}</p></div><button onClick={() => stopMission(m.id)}>{m.agents.length > 1 ? 'Stop all' : 'Stop'}</button></header>
    <Carry m={m} /><div className="meter" role="meter" aria-label="Tokens used" aria-valuenow={Math.round(used)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${used}%` }} /></div>
    {m.agents.length ? <ul className="list">{m.agents.map((a) => { const on = a.state === 'running' || a.state === 'waiting' || a.state === 'queued'; return <li key={a.id} className={on ? '' : 'dim'}><div><b>{a.name}</b><p>{a.error ? a.error : on ? doing(a.doing, WORDS[a.state]) : WORDS[a.state]}{on && a.model ? <span className="muted"> with {a.model}</span> : null}</p><Fold title="Its task"><p>{a.task}</p>{a.result ? <p>{a.result}</p> : null}</Fold></div>{a.started ? <span className="num">{ms((a.ended ?? now) - a.started)}</span> : null}{on && m.kind !== 'workshop' /* its agents need each other: Stop above ends the work and keeps what is there */ ? <button className="quiet" aria-label={`Stop ${a.name}`} onClick={() => stopMission(m.id, a.id)}>Stop</button> : null}</li>; })}</ul> : m.state === 'planning' ? <p className="muted">{m.kind === 'council' ? 'Choosing the sides.' : 'Splitting the goal into tasks.'}</p> : null}</section>;
}
function Swarm() {
  const all = useStore((s) => s.missions), st = useStore((s) => s.missionsState), live = Object.values(all).filter(isLive).sort((a, b) => b.created - a.created), now = useNow(live.length > 0), done = Object.values(all).length - live.length;
  if (st !== 'ready' && st !== 'loading') return <Page title="Swarm"><Trouble what="Agents are not available." why={st} retry={() => void loadMissions()} /></Page>;
  return <Page title="Swarm" sub={live.length ? 'Agents at work right now. Stopping one keeps what it already found.' : 'Several agents work on one goal at the same time, then one of them checks the result.'}>
    {st === 'loading' ? <Loading what="agents" /> : live.map((m) => <Live key={m.id} m={m} now={now} />)}
    {live.length ? <><Fold title="Start another"><NewMission /></Fold><Fold title="Ask the council"><NewCouncil /></Fold></> : <><NewMission /><NewCouncil /></>}{done ? <p><button className="link" onClick={() => go('missions')}>See {done} earlier {done === 1 ? 'mission' : 'missions'}</button></p> : null}</Page>;
}
export default defineView({ id: 'swarm', title: 'Swarm', order: 20, Component: Swarm, keywords: ['agents'] });
