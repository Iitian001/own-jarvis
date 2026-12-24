import { useMemo } from 'react';
import { defineView } from '../../lib/define-view.ts';
import { clock, when, whenWords } from '../../lib/format.ts';
import { fail, go, hasBrain, part, sendMessage, stopTalk, useStore } from '../../lib/store.ts';
import { CardView } from '../../parts/cards.tsx';
import { Markdown } from '../../parts/markdown.tsx';
import { isLive } from '../../parts/mission.tsx';
import { Page, Trouble, useLoad } from '../../parts/ui.tsx';

const dayKey = (): string => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ASK = 'Give me my briefing for today: the weather where I am, what is planned today, anything that needs me, and three news stories that matter to me. Keep it short, in plain sentences, and leave out what you cannot look up.';
const TITLE = 'Daily briefing';
/** The facts come straight from Jarvis's own lists; the written part is a normal, real answer in its own conversation. */
function Briefing() {
  const id = `briefing-${dayKey()}`, talk = useStore((s) => s.talks[id]), name = useStore((s) => s.settings?.owner.name), asks = useStore((s) => s.approvals), missions = useStore((s) => s.missions), notes = useStore((s) => s.notes), brain = useStore(hasBrain), bg = useStore((s) => s.settings?.background.enabled), jobsTick = useStore((s) => s.jobsTick);
  const jobs = useLoad(() => part('GET /api/jobs'), [jobsTick]), earlier = useLoad(() => part('GET /api/conversations/:id/messages', { params: { id } }).catch(() => []), [id]);
  const turn = talk?.turns.at(-1), live = !!turn && turn.status !== 'ended', saved = [...(talk?.messages ?? []), ...(earlier.data ?? [])].filter((m) => m.role === 'assistant').sort((a, b) => b.ts - a.ts)[0], text = (live ? turn!.text : turn?.text || saved?.text) ?? '';
  const today = useMemo(() => { const end = new Date(); end.setHours(24, 0, 0, 0); return (jobs.data?.jobs ?? []).filter((j) => j.enabled && j.nextAt && j.nextAt < end.getTime()).sort((a, b) => a.nextAt! - b.nextAt!); }, [jobs.data]);
  const missed = notes.filter((n) => n.late), need = Object.values(missions).filter((m) => m.state === 'needs-owner'), day = Date.now() - 86_400_000, done = Object.values(missions).filter((m) => !isLive(m) && (m.ended ?? 0) > day), daily = jobs.data?.jobs.find((j) => j.title === TITLE);
  const h = new Date().getHours(), hello = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const every = () => { void part('POST /api/jobs', { body: { kind: 'act', title: TITLE, text: ASK, when: { type: 'cron', cron: '30 8 * * *', tz: Intl.DateTimeFormat().resolvedOptions().timeZone } } }).then(jobs.again, fail); };
  return <Page title={`${hello}${name ? `, ${name}` : ''}`} sub={new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}>
    <div className="brief">
      {asks.length || need.length || missed.length ? <section><h3>Needs you</h3><ul>{asks.length ? <li>{asks.length === 1 ? 'One question is waiting for your answer.' : `${asks.length} questions are waiting for your answer.`}</li> : null}{need.map((m) => <li key={m.id}><button className="link" onClick={() => go('missions')}>{m.goal}</button> cannot go on without you.</li>)}{missed.map((n) => <li key={n.id}>You missed a reminder: {n.text || n.title}</li>)}</ul></section> : null}
      <section><h3>Planned today</h3>{jobs.error ? <p className="muted">The plan could not be loaded.</p> : today.length ? <ul>{today.map((j) => <li key={j.id}><span className="num">{clock(j.nextAt!)}</span> {j.title}</li>)}</ul> : jobs.data ? <p className="quiet-line">Nothing more in your reminders today. <button className="link" onClick={() => go('reminders')}>Add one</button></p> : null}</section>
      {done.length ? <section><h3>Finished in the last day</h3><ul>{done.map((m) => <li key={m.id}><button className="link" onClick={() => go('missions')}>{m.goal}</button>{m.state === 'done' ? '' : ` (${m.state === 'failed' ? 'did not work' : 'stopped'})`}</li>)}</ul></section> : null}
      <section><h3>From Jarvis</h3>{turn?.end?.error ? <Trouble what={turn.end.error.message} /> : null}{text ? <Markdown text={text} /> : live ? <p className="wait" role="status"><span className="spin" />{turn!.tools.findLast((t) => !t.done)?.title ?? 'Looking things up'}</p> : <p className="quiet-line">{brain === false ? 'Connect a model first, then Jarvis can write one.' : 'Weather, news and your day, looked up now.'}</p>}{turn?.cards.map((c, i) => <CardView key={c.id ?? i} card={c} />)}
        <div className="row">{brain === false ? <button className="primary" onClick={() => go('settings', 'accounts')}>Connect a model</button> : live ? <button onClick={() => stopTalk(id)}>Stop</button> : <button className="primary" onClick={() => sendMessage({ text: ASK, conversationId: id })}>{text ? 'Write it again' : 'Write my briefing'}</button>}</div></section>
    </div>
    <p className="muted">{daily ? <>{whenWords(daily.when)}{daily.enabled ? '' : ' (off)'}{daily.nextAt && daily.enabled ? `, next ${when(daily.nextAt)}` : ''}. <button className="link" onClick={() => go('reminders')}>Change</button></> : bg ? <>Want it ready by itself? <button className="link" onClick={every}>Every day at 08:30</button></> : <>To get it every morning by itself, <button className="link" onClick={() => go('settings', 'background')}>allow background work</button> first.</>}</p></Page>;
}
export default defineView({ id: 'briefing', title: 'Briefing', order: 30, Component: Briefing, keywords: ['today', 'news', 'morning'] });
