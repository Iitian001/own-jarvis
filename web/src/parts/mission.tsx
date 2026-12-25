import { useState } from 'react';
import type { Mission, MissionState } from '../../../shared/index.ts';
import { link } from '../lib/link.ts';
import { cap, ms, num } from '../lib/format.ts';
import { fail, go, part, setStore, toast, useStore } from '../lib/store.ts';

export const STATE: Record<MissionState, string> = { planning: 'Planning', running: 'Working', 'needs-owner': 'Needs you', done: 'Finished', failed: 'Did not work', stopped: 'Stopped' };
export const isLive = (m: Mission): boolean => ['planning', 'running', 'needs-owner'].includes(m.state);
export const stopMission = (missionId: string, agentId?: string): void => { if (!link.send({ type: 'mission.stop', missionId, ...(agentId ? { agentId } : {}) })) toast('Not connected to Jarvis.', 'warn'); };
export const spentLine = (m: Mission, now: number): string => `${num(m.spent.tokens)} of ${num(m.budget.tokens)} tokens, ${ms(m.spent.activeMs ?? (m.ended ?? now) - m.spent.startedAt)}, ${m.spent.toolCalls} actions`;
export const doing = (s: string | undefined, or: string): string => (s ? cap(s) : or);

const resume = (id: string, unsure?: 'skip' | 'again') => { void part('POST /api/missions/:id/resume', { params: { id }, body: unsure ? { unsure } : {} }).then((m) => { setStore((s) => ({ missions: { ...s.missions, [m.id]: m } })); go('swarm'); }, fail); };
/** A mission that waits for the owner: why, and the buttons that move it on. */
export function Carry({ m }: { m: Mission }) {
  if (m.state !== 'needs-owner') return null;
  return m.unsure ? <div className="trouble"><div><b>Jarvis was closed in the middle of this step</b><p>{m.unsure}</p><p>It may already have happened. Please check, then choose.</p></div><button onClick={() => resume(m.id, 'skip')}>It happened, skip it</button><button onClick={() => resume(m.id, 'again')}>Do it again</button></div>
    : <div className="trouble"><div><b>It waits for you</b><p>{m.error ?? 'It stopped before it was finished.'}</p></div><button className="primary" onClick={() => resume(m.id)}>Continue</button></div>;
}
export function NewMission({ done }: { done?(): void }) {
  const [goal, setGoal] = useState(''), [test, setTest] = useState(''), limits = useStore((s) => s.settings?.limits);
  const start = () => { if (goal.trim().length < 3) return; if (link.send({ type: 'mission.start', goal: goal.trim(), ...(test.trim() ? { finishTest: test.trim() } : {}) })) { setGoal(''); setTest(''); done?.(); } else fail(new Error('Not connected to Jarvis. Nothing was started.')); };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); start(); }}><label>What should they find out or do?<textarea className="field" rows={3} value={goal} maxLength={8000} onChange={(e) => setGoal(e.target.value)} placeholder="Compare the three best laptops for video editing under 1500 euros, with sources" /></label>
    <label>How do we know it is finished? <i>Optional</i><input className="field" value={test} maxLength={2000} onChange={(e) => setTest(e.target.value)} placeholder="Every price has a link that is less than a month old" /></label>
    <div className="row"><button className="primary" disabled={goal.trim().length < 3}>Start</button>{limits ? <span className="muted">Up to {limits.agentsAtOnce} agents at once, {num(limits.missionTokens)} tokens, {limits.missionMinutes} minutes. <button type="button" className="link" onClick={() => go('settings', 'limits')}>Change</button></span> : null}</div></form>;
}
/** A decision, argued from several sides. */
export function NewCouncil() {
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), ask = () => { setBusy(true); void part('POST /api/council', { body: { question: q.trim() } }).then((m) => { setQ(''); setStore((s) => ({ missions: { ...s.missions, [m.id]: s.missions[m.id] ?? m } })); }, fail).finally(() => setBusy(false)); };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 4) ask(); }}><label>Ask the council<textarea className="field" rows={2} value={q} maxLength={4000} onChange={(e) => setQ(e.target.value)} placeholder="Should I buy a used electric car, or wait a year? I drive 40 km a day." /></label><p className="muted">Several agents take different sides, check each other against sources, and you get one short verdict with the best argument against it.</p><div className="row"><button className="primary" disabled={busy || q.trim().length < 5}>Ask</button></div></form>;
}
