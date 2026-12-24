import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Channel } from '../../../shared/index.ts';
import { JarvisCore, type CoreState } from '../core/core.ts';
import { feel } from '../lib/feel.ts';
import { cap, gb } from '../lib/format.ts';
import { link } from '../lib/link.ts';
import { liveAgents, mood, themeNow, useStore, type Mood } from '../lib/store.ts';
import { theVoice } from '../lib/voice.ts';

const LOOK: Record<Mood, CoreState> = { offline: 'offline', off: 'offline', alert: 'alert', listening: 'listening', speaking: 'speaking', screen: 'thinking', agents: 'working', tool: 'thinking', thinking: 'thinking', idle: 'idle' };
let core: JarvisCore | null = null;
export const theCore = (): JarvisCore | null => core;

/** The canvas covers the page; the core is placed over whatever `.stage` (or the setup screen's `.stage`) is there. */
export function CoreCanvas() {
  const cv = useRef<HTMLCanvasElement>(null), look = useStore((s) => s.settings?.look), theme = useStore(themeNow), m = useStore(mood), auto = useStore((s) => s.safety.mode === 'auto' && !s.safety.halted);
  const reducedOS = matchMedia('(prefers-reduced-motion: reduce)'), [os, setOs] = useState(reducedOS.matches);
  useEffect(() => {
    try { core = new JarvisCore(cv.current!, { quality: 'high', reducedMotion: reducedOS.matches }); } catch { document.documentElement.dataset.nogl = ''; return; } // no WebGL: words carry everything
    const c = core; let was = ''; (window as unknown as { jarvisCore: JarvisCore }).jarvisCore = c;
    const place = () => { const el = document.querySelector('.stage'); if (!el) return; const r = el.getBoundingClientRect(), box = `${innerWidth}x${innerHeight}`; if (box !== was) { was = box; c.resize(innerWidth, innerHeight); }
      const small = innerWidth < 760, foot = small ? 0 : Number(el.getAttribute('data-foot') ?? 0), h = r.height - foot; c.place(r.left + r.width / 2, r.top + h * (small ? .5 : .48), Math.max(34, Math.min(r.width * .42, h * (small ? .42 : .4)))); };
    place(); const seen = new ResizeObserver(place), tie = () => { seen.disconnect(); seen.observe(document.documentElement); const s = document.querySelector('.stage'); if (s) seen.observe(s); place(); };
    const mo = new MutationObserver(tie); mo.observe(document.getElementById('root')!, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-foot', 'data-view'] }); tie();
    const zero = new Float32Array(32); let raf = 0, live = false;
    const ears = () => { raf = requestAnimationFrame(ears); const v = theVoice(), st = v?.status.state, on = st === 'listening' || st === 'hearing' || st === 'speaking'; if (on) { live = true; c.setAudio(v!.bands(), v!.level()); } else if (live) { live = false; c.setAudio(zero, 0); } }; ears();
    const offFeel = feel(() => core), f = (e: MediaQueryListEvent) => setOs(e.matches); reducedOS.addEventListener('change', f); c.start();
    return () => { offFeel(); reducedOS.removeEventListener('change', f); cancelAnimationFrame(raf); mo.disconnect(); seen.disconnect(); c.dispose(); core = null; };
  }, []); // eslint-disable-line
  useEffect(() => { const c = core; if (!c || !look) return; c.reduced = os || look.reducedMotion; c.setTheme(theme); if (look.quality !== 'auto' && c.quality !== look.quality) c.setQuality(look.quality); }, [theme, look?.quality, look?.reducedMotion, os]); // eslint-disable-line
  useEffect(() => { core?.setState(LOOK[m]); }, [m]);
  useEffect(() => { if (core) core.auto = auto; }, [auto]);
  const agents = useStore(useShallow(liveAgents)); useEffect(() => { core?.setAgents(agents.map((a) => ({ id: a.id, activity: a.state === 'waiting' ? .2 : a.doing ? .9 : .5 }))); }, [agents]);
  return <canvas ref={cv} className="core" aria-hidden />;
}

function Labels() {
  const agents = useStore(useShallow(liveAgents)), box = useRef<HTMLDivElement>(null), on = useStore((s) => mood(s) === 'agents');
  useEffect(() => { if (!on || !core) return; let raf = 0; const f = () => { raf = requestAnimationFrame(f); const el = box.current, r = el?.parentElement?.getBoundingClientRect(); if (!el || !r || !core) return;
      for (const n of el.children as Iterable<HTMLElement>) { const p = core.agentScreen(n.dataset.id!); if (!p) { n.style.opacity = '0'; continue; } n.style.opacity = '1'; n.style.transform = `translate(${Math.min(r.width - 80, Math.max(80, p.x - r.left))}px,${p.y - r.top}px) translate(-50%,${p.above ? '-100%' : '6px'})`; } }; f(); return () => cancelAnimationFrame(raf); }, [on, agents]);
  return on ? <div ref={box}>{agents.slice(0, 8).map((a) => <div key={a.id} data-id={a.id} className="alabel"><b>{a.name}</b><span>{cap(a.doing ?? '') || (a.state === 'waiting' ? 'Waiting' : 'Working')}</span></div>)}</div> : null;
}
function Telemetry() {
  const all = useStore((s) => s.tele), d = all.at(-1); if (!d) return null;
  const pts = all.map((x, i) => `${((i / (all.length - 1)) * 100).toFixed(1)},${(23 - ((x.cpuPct ?? 0) / 100) * 22).toFixed(1)}`).join(' ');
  return <dl className="tele" aria-label="This computer, live">{d.cpuPct != null ? <div className="wide"><dt>Processor</dt><dd>{d.cpuPct}%</dd>{all.length > 6 ? <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden><polyline points={pts} /></svg> : null}</div> : null}
    {d.memUsed != null && d.memTotal != null ? <div><dt>Memory</dt><dd>{gb(d.memUsed)} <i>of {gb(d.memTotal)}</i></dd></div> : null}{d.diskFree != null ? <div><dt>Disk free</dt><dd>{gb(d.diskFree)}</dd></div> : null}</dl>;
}
/** What Jarvis is doing on the owner's screen, with the live picture when there is one. */
function ScreenStrip() {
  const s = useStore((x) => x.screen), acts = useStore((x) => x.screenActs), [pic, setPic] = useState(''), on = !!s && ['running', 'owner-has-control', 'waiting-for-ok'].includes(s.state);
  useEffect(() => { let u = ''; const off = link.onBinary(Channel.screen, (d) => { const next = URL.createObjectURL(new Blob([new Uint8Array(d)], { type: 'image/jpeg' })); setPic(next); if (u) URL.revokeObjectURL(u); u = next; }); return () => { off(); if (u) URL.revokeObjectURL(u); }; }, []);
  useEffect(() => { if (!on) setPic(''); }, [on]);
  if (!on) return null; const say = (action: 'pause' | 'resume' | 'stop') => link.send({ type: 'screen.control', action });
  return <section className="strip" aria-label="Screen control">{pic ? <img src={pic} alt="What Jarvis sees on your screen" /> : null}<div className="strip-body"><b>{s.state === 'running' ? 'Using your screen' : s.state === 'waiting-for-ok' ? 'Waiting for your OK' : 'You have control'}</b><p>{s.state === 'owner-has-control' ? (s.note ?? 'You moved the mouse, so Jarvis let go.') : (s.task ?? s.note ?? '')}</p>
    {acts.length ? <ol>{acts.slice(-3).map((a) => <li key={a.at + a.text} className={a.ok ? '' : 'bad'}><span>{a.text}</span><i className="num">{Math.round(a.ms)} ms</i></li>)}</ol> : null}
    <div className="row">{s.state === 'owner-has-control' ? <button className="primary" onClick={() => say('resume')}>Let Jarvis go on</button> : s.state === 'running' ? <button onClick={() => say('pause')}>Pause</button> : null}<button onClick={() => say('stop')}>End screen control</button></div><p className="muted">Move the mouse to take over. Press Esc twice to stop.</p></div></section>;
}
export function Stage() {
  const m = useStore(mood), cap = useStore((s) => s.caption), heard = useStore((s) => s.heard), v = useStore((s) => s.voice?.state), strip = useStore((s) => !!s.screen && ['running', 'owner-has-control', 'waiting-for-ok'].includes(s.screen.state));
  const listening = v === 'listening' || v === 'hearing', text = cap?.text || (listening && heard ? heard.text : ''), who = cap?.who ?? 'owner', show = !!text && (listening || v === 'speaking' || v === 'thinking');
  const words = text.length > 160 ? '…' + text.slice(-150).replace(/^\S*\s/, '') : text;
  return <div className="stage" data-foot={strip ? 300 : show ? 210 : 96}><Labels />{show && !strip ? <p className={'caption ' + who} aria-live="off">{words}</p> : null}<ScreenStrip />{strip ? null : <Telemetry />}{m === 'off' ? <p className="caption owner">Everything is off</p> : null}</div>;
}
