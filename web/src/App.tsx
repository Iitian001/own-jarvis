import { Component, useEffect, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Command as CmdIcon, Power, StopCircle, WarningCircle, X } from '@phosphor-icons/react';
import { askLink, inApp } from './lib/app.ts';
import { watchEyes } from './lib/eyes.ts';
import { notices } from './lib/feel.ts';
import { clock } from './lib/format.ts';
import { link, pair } from './lib/link.ts';
import { busy, dropToast, go, kill, liveAgents, mood, release, setStore, stopAll, themeNow, toast, useStore, wire, type Mood } from './lib/store.ts';
import { views } from './lib/views.ts';
import { autoVoice } from './lib/voice.ts';
import { Approvals } from './parts/approval.tsx';
import { Composer, Using } from './parts/composer.tsx';
import { Doing } from './parts/doing.tsx';
import { Palette } from './parts/palette.tsx';
import { Seeing } from './parts/seeing.tsx';
import { Setup, setupDone } from './parts/setup.tsx';
import { CoreCanvas, Stage } from './parts/stage.tsx';
import { Trouble, useNow } from './parts/ui.tsx';

/** Four words instead of fourteen. Each opens the page of its group that was used last; the others stand in a line above that page. A page that is new and named nowhere belongs to Work. */
const GROUPS = ([['Talk', ['talk']], ['Work', ['missions', 'swarm', 'routines', 'workshop', 'files', 'reminders', 'briefing']], ['Memory', ['memory', 'contacts', 'journal', 'activity']], ['Settings', ['settings', 'improve']]] as [string, string[]][]).map(([title, ids], i, all) => ({ title, tabs: [...ids.flatMap((id) => views.filter((v) => v.id === id && !v.hidden)), ...(i === 1 ? views.filter((v) => !v.hidden && !all.some(([, l]) => l.includes(v.id))) : [])] }));
const lastIn = new Map<string, string>(), groupOf = (view: string) => GROUPS.find((g) => g.tabs.some((t) => t.id === view));
const WORD: Record<Mood, string> = { offline: 'Not connected', off: 'Everything is off', alert: 'Needs your OK', listening: 'Listening', speaking: 'Speaking', screen: 'Using your screen', agents: 'Agents working', tool: 'Working', thinking: 'Thinking', idle: 'Ready' };

/** Escape works from anywhere; Stop also turns everything off when pressed again right after. */
function StopButton() {
  const m = useStore(mood), on = busy(m), [again, setAgain] = useState(false); useEffect(() => { if (!again) return; const t = setTimeout(() => setAgain(false), 5000); return () => clearTimeout(t); }, [again]);
  if (m === 'off') return <button className="stop go" onClick={release}><Power size={17} weight="bold" />Turn on</button>;
  return again ? <button className="stop hot" onClick={() => { setAgain(false); void kill(); }}><Power size={17} weight="bold" />Turn all off</button> : <button className={'stop' + (on ? ' hot' : '')} title="Stop all work now (Ctrl+.)" onClick={() => { void stopAll().then(() => toast('Stopped. Nothing is running.')); setAgain(true); }}><StopCircle size={17} weight="fill" />Stop</button>;
}
function Header() {
  const m = useStore(mood), n = useStore((s) => liveAgents(s).length), safety = useStore((s) => s.safety), view = useStore((s) => s.view), notes = useStore((s) => s.notes.length), v = useStore((s) => s.voice?.state);
  const word = m === 'agents' ? `${n} ${n === 1 ? 'agent' : 'agents'} working` : m === 'idle' && v === 'waiting' ? 'Say "Hey Jarvis"' : WORD[m];
  return <header><h1>Jarvis</h1><p className={'state m-' + m} role="status">{word}</p>
    {safety.mode !== 'ask' && !safety.halted ? <button className="limits" title="Change the safety mode" onClick={() => go('settings', 'safety')}>{safety.mode === 'auto' ? <>Auto<span>{safety.autoUntil ? ` until ${clock(safety.autoUntil)}` : ''}</span></> : 'Look only'}</button> : null}
    <nav aria-label="Main">{GROUPS.map((g) => <button key={g.title} aria-current={g.tabs.some((t) => t.id === view) ? 'page' : undefined} onClick={() => go(lastIn.get(g.title) ?? g.tabs[0]!.id)}>{g.title}{notes && g.tabs.some((t) => t.id === 'reminders') ? <i className="dot" aria-label={`${notes} new`} /> : null}</button>)}</nav>
    <button className="icon cmd" aria-label="Commands (Ctrl+K)" title="Commands (Ctrl+K)" onClick={() => setStore({ palette: true })}><CmdIcon size={18} /></button><StopButton /></header>;
}
/** The other pages of the same group. */
function Pages() { const view = useStore((s) => s.view), notes = useStore((s) => s.notes.length), g = groupOf(view); useEffect(() => { if (g) lastIn.set(g.title, view); }, [g, view]); return g && g.tabs.length > 1 ? <nav className="pages" aria-label={`Pages: ${g.title}`}>{g.tabs.map((t) => <button key={t.id} aria-current={t.id === view ? 'page' : undefined} onClick={() => go(t.id)}>{t.title}{t.id === 'reminders' && notes ? <i className="dot" aria-label={`${notes} new`} /> : null}</button>)}</nav> : null; }
function Lost() { const at = useStore((s) => s.lostAt), now = useNow(!!at), s = at ? (now - at) / 1000 : 0; return at && s > 1 ? <div className="banner" role="alert"><WarningCircle size={18} /><p>{s > 12 ? inApp ? 'Jarvis does not answer. It is being started again.' : <>Jarvis does not answer. If its window is closed, open the Jarvis folder and run <code>npm start</code>.</> : 'The connection was lost. Trying again.'}</p></div> : null; }
const Halted = () => (useStore((s) => s.safety.halted) ? <div className="banner" role="alert"><Power size={18} /><p>Everything is off. No action can run until you turn Jarvis back on.</p><button onClick={release}>Turn on</button></div> : null);
const Toasts = () => { const list = useStore((s) => s.toasts); return <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={'toast ' + t.level}><p>{t.text}</p>{t.act ? <button onClick={() => { t.act!.run(); dropToast(t.id); }}>{t.act.label}</button> : null}<button className="icon" aria-label="Close" onClick={() => dropToast(t.id)}><X size={14} /></button></div>)}</div>; };

/** Before Jarvis has answered there is nothing to show yet. */
const Connecting = () => <div className="boot"><div className="stage" /><p>Connecting</p></div>;
const LINE_MS = 110, HOLD_MS = 500, END_MS = 2600;
/** The start lines, over the picture and never in front of the chat: each one is a real check of a part, in the order Jarvis reports it. They follow the clock, not the number of pictures drawn: when the computer is late, lines come together and the end stays where it is. */
function Start({ done }: { done(): void }) {
  const health = useStore(useShallow((s) => s.health)), [t0] = useState(() => performance.now()), [now, setNow] = useState(t0);
  const lines = [{ part: 'link', label: 'Connected on this computer only', status: 'ok' }, ...health.map((h) => ({ part: h.part, label: `${h.label}${h.status === 'ok' ? '' : h.status === 'starting' ? ' is starting' : h.status === 'off' ? ' is off' : h.status === 'needs-setup' ? ' needs setup' : ' has a problem'}`, status: h.status }))].slice(0, 9), end = Math.min(END_MS, lines.length * LINE_MS + HOLD_MS);
  useEffect(() => { const gone = performance.now() - t0; if (gone >= end) return done(); const t = setTimeout(() => setNow(performance.now()), Math.min(end - gone, LINE_MS - (gone % LINE_MS))); return () => clearTimeout(t); }, [now, end]); // eslint-disable-line
  return <ol className="start" aria-label="Starting">{lines.slice(0, 1 + Math.floor((now - t0) / LINE_MS)).map((l) => <li key={l.part} className={l.status === 'broken' ? 'bad' : ''}>{l.label}</li>)}</ol>;
}
/** One broken view must never take the Stop button or the approvals with it. */
class Guard extends Component<{ children: ReactNode; what: string }, { error?: Error }> {
  override state: { error?: Error } = {}; static getDerivedStateFromError(error: Error) { return { error }; }
  override render() { return this.state.error ? <Trouble what={`${this.props.what} could not be shown.`} why={this.state.error.message} retry={() => this.setState({ error: undefined })} /> : this.props.children; }
}
const booted = (): boolean => { try { return sessionStorage.getItem('jarvis.boot') === '1'; } catch { return true; } };

export function App() {
  const conn = useStore((s) => s.conn), ever = useStore((s) => s.everOpen), theme = useStore(themeNow), view = useStore((s) => s.view), asks = useStore((s) => s.approvals.length), named = useStore((s) => (s.settings ? !!s.settings.owner.name : undefined)), reduced = useStore((s) => s.settings?.look.reducedMotion);
  const [boot, setBoot] = useState(!booted()), [setup, setSetup] = useState<boolean | null>(null);
  useEffect(() => {
    const m = /^#\/(\w+)(?:\/(\w+))?$/.exec(location.hash); if (m && views.some((v) => v.id === m[1])) setStore({ view: m[1]!, section: m[2] ?? '' });
    const off = [wire(), link.onAny(watchEyes), notices(), autoVoice()]; pair().then((ok) => (ok ? link.connect() : setStore({ conn: 'signed-out' })), () => { setStore({ lostAt: Date.now() }); link.connect(); });
    const keys = (e: KeyboardEvent) => { if (!e.ctrlKey && !e.metaKey) return; if (e.key === 'k') { e.preventDefault(); setStore((s) => ({ palette: !s.palette })); } else if (e.key === '.') { e.preventDefault(); void stopAll().then(() => toast('Stopped. Nothing is running.')); } };
    const hash = () => { const x = /^#\/(\w+)(?:\/(\w+))?$/.exec(location.hash); if (x && views.some((v) => v.id === x[1])) setStore({ view: x[1]!, section: x[2] ?? '' }); };
    addEventListener('keydown', keys); addEventListener('hashchange', hash); return () => { off.forEach((f) => f()); removeEventListener('keydown', keys); removeEventListener('hashchange', hash); link.close(); };
  }, []);
  const section = useStore((s) => s.section); useEffect(() => { if (/^#ticket=/.test(location.hash)) return; if (!location.hash && view === 'talk') return; const h = `#/${view}${section ? '/' + section : ''}`; if (location.hash !== h) history[location.hash ? 'pushState' : 'replaceState'](null, '', h); }, [view, section]);
  useEffect(() => { document.documentElement.dataset.theme = theme; document.documentElement.toggleAttribute('data-calm', !!reduced); }, [theme, reduced]);
  useEffect(() => { if (conn !== 'signed-out' || !inApp) return; askLink(); const t = setInterval(askLink, 10_000); return () => clearInterval(t); }, [conn]);
  useEffect(() => { document.title = asks ? `Jarvis - Needs your OK (${asks})` : 'Jarvis'; }, [asks]);
  useEffect(() => { if (setup === null && named !== undefined) setSetup(!named && !setupDone()); }, [named, setup]);
  const endBoot = () => { try { sessionStorage.setItem('jarvis.boot', '1'); } catch { /* private window */ } setBoot(false); };
  if (conn === 'signed-out') return <><CoreCanvas /><div className="boot"><div className="stage" /><div className="signed-out"><h1>This page is not connected</h1>{inApp ? <p>One moment, the window signs itself in.</p> : <p>For your safety, Jarvis opens only from its own link. Go to the Jarvis folder and run <code>npm start</code>. It opens a new page.</p>}</div></div></>;
  const Current = (views.find((v) => v.id === view) ?? views[0])!.Component;
  return <><CoreCanvas />{!ever || setup === null ? <Connecting /> : setup ? <div className="hud in-setup" data-view="setup"><header><h1>Jarvis</h1><p className="state">First start</p></header><div className="stage" /><Setup close={() => setSetup(false)} /><Toasts /></div>
    : <div className={'hud' + (asks ? ' asking' : '')} data-view={view}><Header /><Guard what="The picture"><Stage>{boot ? <Start done={endBoot} /> : null}</Stage></Guard><main><Lost /><Halted /><Pages /><div className="scroll" key={view}><Guard what="This page"><Current /></Guard></div><Doing /><Approvals /><Composer /><Using /></main><Seeing /><Toasts /></div>}<Palette /></>;
}
