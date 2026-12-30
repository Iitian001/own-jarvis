/** First run: from nothing to talking. A few short steps, each one can be skipped. */
import { useEffect, useState } from 'react';
import { inApp } from '../lib/app.ts';
import { focusComposer, hasBrain, part, saveSettings, useStore } from '../lib/store.ts';
import { voiceInstalled } from '../lib/voice-slot.ts';
import { voiceOn } from '../lib/voice.ts';
import { AboutYou } from './about.tsx';
import { AddProvider, ChatGpt, Providers } from './accounts.tsx';
import { Looks } from './looks.tsx';
import { useLoad } from './ui.tsx';

const KEY = 'jarvis.setup';
export const setupDone = (): boolean => { try { return localStorage.getItem(KEY) === 'done'; } catch { return false; } };
export function Setup({ close }: { close(): void }) {
  const steps = voiceInstalled ? (['name', 'look', 'brain', 'about', 'voice', 'rules'] as const) : (['name', 'look', 'brain', 'about', 'rules'] as const);
  const [i, setI] = useState(0), step = steps[i]!, [name, setName] = useState(''), [place, setPlace] = useState(''), [other, setOther] = useState(false), [told, setTold] = useState(0), brain = useStore(hasBrain), list = useStore((s) => s.providers), auth = useStore((s) => s.auth);
  const signedIn = !!auth?.signedIn; useEffect(() => { if (step === 'brain' && signedIn) { const t = setTimeout(() => setI((x) => x + 1), 1400); return () => clearTimeout(t); } }, [signedIn, step]);
  const end = () => { try { localStorage.setItem(KEY, 'done'); } catch { /* private window */ } close(); setTimeout(focusComposer, 60); }, next = () => (i + 1 < steps.length ? setI(i + 1) : end());
  const keep = () => { void saveSettings({ owner: { name: name.trim(), place: place.trim(), ...(navigator.language ? { language: navigator.language.slice(0, 2) } : {}), units: /-(US|LR|MM)$/.test(navigator.language) ? 'imperial' : 'metric' } }); next(); };
  return <main className="setup"><div className="scroll"><ol className="dots" aria-label={`Step ${i + 1} of ${steps.length}`}>{steps.map((s, k) => <li key={s} aria-current={k === i ? 'step' : undefined} className={k < i ? 'past' : ''} />)}</ol>
    {step === 'name' ? <form className="form" onSubmit={(e) => { e.preventDefault(); keep(); }}><h2>Hello. What should Jarvis call you?</h2><label>Your name<input autoFocus className="field" value={name} maxLength={60} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label><label>Where you live <i>Optional, for the weather</i><input className="field" value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} placeholder="A town is enough" /></label><p className="muted">This stays on your computer.</p><div className="row"><button className="primary">Next</button><button type="button" className="quiet" onClick={end}>Skip the setup</button></div></form> : null}
    {step === 'look' ? <div className="form"><h2>What should Jarvis look like?</h2><p>You can change it whenever you like, in Settings or by saying: look like a galaxy.</p><Looks about={false} /><div className="row"><button className="primary" onClick={next}>Next</button><button className="quiet" onClick={() => setI(i - 1)}>Back</button></div></div> : null}
    {step === 'brain' ? <div className="form"><h2>Give Jarvis something to think with</h2><ChatGpt />{list?.some((p) => p.kind !== 'chatgpt-plan') ? <Providers /> : other ? <AddProvider /> : list || !auth ? <button className="link" onClick={() => setOther(true)}>Use another provider instead: your own key and address, or a model on this computer</button> : null}<div className="row"><button className={brain ? 'primary' : ''} onClick={next}>{brain ? 'Next' : 'Do this later'}</button><button className="quiet" onClick={() => setI(i - 1)}>Back</button></div></div> : null}
    {step === 'about' ? <div className="form"><h2>What should Jarvis know about you?</h2><p>Only what you want, and only on this computer. You see every line before it is saved. Leave out passwords, card and ID numbers.</p><AboutYou saved={(n) => setTold((x) => x + n)} /><div className="row"><button className={told ? 'primary' : ''} onClick={next}>{told ? 'Next' : 'Do this later'}</button><button className="quiet" onClick={() => setI(i - 1)}>Back</button></div></div> : null}
    {step === 'voice' ? <VoiceStep next={next} back={() => setI(i - 1)} /> : null}
    {step === 'rules' ? <div className="form"><h2>You stay in charge</h2><ul className="rules"><li><b>Harmless things happen at once.</b> Opening a page, setting a timer, looking something up.</li><li><b>Real consequences always ask first.</b> Sending, buying, deleting, passwords and commands show you the exact action, and your yes counts once.</li><li><b>The Stop button is always at the top.</b> When Jarvis uses your screen, move the mouse to take over.</li><li><b>It works only when you ask.</b> Background work is off until you turn it on in Settings.</li></ul><div className="row"><button className="primary" onClick={end}>Start talking</button><button className="quiet" onClick={() => setI(i - 1)}>Back</button></div></div> : null}
  </div></main>;
}
function VoiceStep({ next, back }: { next(): void; back(): void }) {
  const live = useStore((s) => s.voice), { data, error } = useLoad(() => part('GET /api/voice'), []), st = live ?? data?.status, [err, setErr] = useState(''), [asked, setAsked] = useState(false);
  const missing = !!data && (live ? Object.values(live.parts).includes('missing') : data.needMb > 0), loading = Object.values(st?.parts ?? {}).includes('downloading'), on = !!live && !['off', 'loading', 'error'].includes(live.state);
  const get = () => { setErr(''); void part('POST /api/voice/download').then((r) => { if (!r.ok) setErr(r.why ?? 'The download did not start.'); }, (e: Error) => setErr(e.message)); };
  const turnOn = () => { setAsked(true); void voiceOn().then(() => saveSettings({ voice: { enabled: true } })); };
  return <div className="form"><h2>Do you want to talk out loud?</h2><p>Speech is understood and spoken on this computer. Sound never leaves it. {inApp ? '' : 'The browser will ask to use your microphone.'}</p>
    {error ? <p className="bad">{error}</p> : loading ? <><p role="status">Getting the voice files{st?.downloadPct != null ? `, ${Math.round(st.downloadPct)}%` : ''}. This happens once.</p><div className="meter"><i style={{ width: `${st?.downloadPct ?? 0}%` }} /></div></> : missing && !on ? <button className="primary" onClick={get}>Get the voice files{data?.needMb ? ` (${data.needMb} MB)` : ''}</button> : on ? <p className="ok" role="status">The microphone is on. Say "Hey Jarvis", or press the microphone button.</p> : <button className="primary" onClick={turnOn}>Turn on the microphone</button>}
    {err || (asked && live?.error) ? <p className="bad" role="alert">{err || live?.error}</p> : null}<div className="row"><button className={on ? 'primary' : ''} onClick={next}>{on ? 'Next' : loading ? 'Go on, it keeps loading' : 'Only type for now'}</button><button className="quiet" onClick={back}>Back</button></div></div>;
}
