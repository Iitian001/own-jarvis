import { useState } from 'react';
import type { Mission, MissionState } from '../../../shared/index.ts';
import { link } from '../lib/link.ts';
import { cap, ms, num } from '../lib/format.ts';
import { fail, go, toast, useStore } from '../lib/store.ts';

export const STATE: Record<MissionState, string> = { planning: 'Planning', running: 'Working', 'needs-owner': 'Needs you', done: 'Finished', failed: 'Did not work', stopped: 'Stopped' };
export const isLive = (m: Mission): boolean => ['planning', 'running', 'needs-owner'].includes(m.state);
export const stopMission = (missionId: string, agentId?: string): void => { if (!link.send({ type: 'mission.stop', missionId, ...(agentId ? { agentId } : {}) })) toast('Not connected to Jarvis.', 'warn'); };
export const spentLine = (m: Mission, now: number): string => `${num(m.spent.tokens)} of ${num(m.budget.tokens)} tokens, ${ms(m.spent.activeMs ?? (m.ended ?? now) - m.spent.startedAt)}, ${m.spent.toolCalls} actions`;
export const doing = (s: string | undefined, or: string): string => (s ? cap(s) : or);

export function NewMission({ done }: { done?(): void }) {
  const [goal, setGoal] = useState(''), [test, setTest] = useState(''), limits = useStore((s) => s.settings?.limits);
  const start = () => { if (goal.trim().length < 3) return; if (link.send({ type: 'mission.start', goal: goal.trim(), ...(test.trim() ? { finishTest: test.trim() } : {}) })) { setGoal(''); setTest(''); done?.(); } else fail(new Error('Not connected to Jarvis. Nothing was started.')); };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); start(); }}><label>What should they find out or do?<textarea className="field" rows={3} value={goal} maxLength={8000} onChange={(e) => setGoal(e.target.value)} placeholder="Compare the three best laptops for video editing under 1500 euros, with sources" /></label>
    <label>How do we know it is finished? <i>Optional</i><input className="field" value={test} maxLength={2000} onChange={(e) => setTest(e.target.value)} placeholder="Every price has a link that is less than a month old" /></label>
    <div className="row"><button className="primary" disabled={goal.trim().length < 3}>Start</button>{limits ? <span className="muted">Up to {limits.agentsAtOnce} agents at once, {num(limits.missionTokens)} tokens, {limits.missionMinutes} minutes. <button type="button" className="link" onClick={() => go('settings', 'limits')}>Change</button></span> : null}</div></form>;
}
