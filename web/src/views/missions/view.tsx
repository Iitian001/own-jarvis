import { useState } from 'react';
import type { Mission } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { when } from '../../lib/format.ts';
import { fail, go, loadMissions, part, setStore, toast, useStore } from '../../lib/store.ts';
import { Markdown } from '../../parts/markdown.tsx';
import { Carry, isLive, NewMission, spentLine, STATE } from '../../parts/mission.tsx';
import { Empty, Loading, Page, Sure, Trouble } from '../../parts/ui.tsx';

function One({ m }: { m: Mission }) {
  const [open, setOpen] = useState(false), live = isLive(m), bad = m.state === 'failed' || m.state === 'needs-owner';
  return <li className="mission-row"><button className="row-main" aria-expanded={open} onClick={() => setOpen(!open)}><b>{m.goal}</b><p><span className={bad ? 'bad' : m.state === 'done' ? 'ok' : ''}>{STATE[m.state]}</span>, {when(m.ended ?? m.created)}</p></button>
    <Carry m={m} />
    {open ? <div className="mission-body">{m.answer ? <Markdown text={m.answer} /> : m.error && !live ? <p className="bad">{m.error}</p> : <p className="muted">{m.state === 'needs-owner' ? 'What it found so far is kept.' : live ? 'Still working.' : 'It ended without a report.'}</p>}<p className="muted">{spentLine(m, Date.now())}, {m.agents.length} agents. Started {when(m.created)}.</p>
      <div className="row">{live && m.state !== 'needs-owner' ? <button onClick={() => go('swarm')}>Watch it</button> : null}{m.answer ? <button onClick={() => void navigator.clipboard.writeText(m.answer!).then(() => toast('Copied.'), fail)}>Copy report</button> : null}
        {live ? null : <Sure sure="Remove for good" run={() => { void part('DELETE /api/missions/:id', { params: { id: m.id } }).then(() => loadMissions(), fail); }}>Remove</Sure>}</div></div> : null}</li>;
}
function Missions() {
  const all = useStore((s) => s.missions), st = useStore((s) => s.missionsState), [neu, setNeu] = useState(false), list = Object.values(all).sort((a, b) => b.created - a.created);
  return <Page title="Missions" sub="Bigger work you handed over, and what came back." side={st === 'ready' && list.length ? <button onClick={() => setNeu(!neu)}>{neu ? 'Close' : 'New mission'}</button> : null}>
    {neu ? <NewMission done={() => { setNeu(false); go('swarm'); }} /> : null}
    {st === 'loading' ? <Loading what="missions" /> : st !== 'ready' ? <Trouble what="Missions could not be loaded." why={st} retry={() => void loadMissions()} /> : list.length ? <ul className="list">{list.map((m) => <One key={m.id} m={m} />)}</ul> : neu ? null : <Empty title="No missions yet" act={<button className="primary" onClick={() => setNeu(true)}>Start one</button>}>Give Jarvis a goal with several parts, such as a comparison or some research. The report is kept here.</Empty>}</Page>;
}
export default defineView({ id: 'missions', title: 'Missions', order: 40, Component: Missions, keywords: ['research', 'report'] });
