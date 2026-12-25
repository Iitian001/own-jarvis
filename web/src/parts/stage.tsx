import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Channel } from '../../../shared/index.ts';
import type { CoreState, JarvisCore } from '../core/core.ts';
import { feel } from '../lib/feel.ts';
import { cap, gb } from '../lib/format.ts';
import { link } from '../lib/link.ts';
import { go, liveAgents, mood, themeNow, toast, useStore, type Mood } from '../lib/store.ts';
import { theVoice } from '../lib/voice.ts';

const LOOK: Record<Mood, CoreState> = { offline: 'offline', off: 'offline', alert: 'alert', listening: 'listening', speaking: 'speaking', screen: 'thinking', agents: 'working', tool: 'thinking', thinking: 'thinking', idle: 'idle' };
let core: JarvisCore | null = null;
export const theCore = (): JarvisCore | null => core;

/** The picture was cut down although the owner chose more. Said once for each choice, not at every start. */
const tellRelief = (how: 'slower' | 'still'): void => { const q = useStore.getState().settings?.look.quality ?? 'auto', key = 'jarvis.relief', now = `${q}:${how}`; try { if (localStorage.getItem(key) === now) return; localStorage.setItem(key, now); } catch { /* then it is said again */ }
  toast(how === 'still' ? 'Drawing the moving picture took too much of this computer, so I show a still one. Everything else works as before.' : 'Drawing takes a lot of this computer, so the picture moves more slowly. Everything else works as before.', 'info', { label: 'Picture quality', run: () => go('settings') }); };
/** Something that must follow the picture, like the names next to the agents. */
const follow = new Set<() => void>();
/** The canvas covers the page; the core is placed over whatever `.stage` is there. It loads after the page itself, so a slow computer shows the chat first. */
export function CoreCanvas() {
  const cv = useRef<HTMLCanvasElement>(null), [on, setOn] = useState(false), look = useStore((s) => s.settings?.look), theme = useStore(themeNow), m = useStore(mood), auto = useStore((s) => s.safety.mode === 'auto' && !s.safety.halted), hands = useStore((s) => s.screen?.state === 'running');
  const reducedOS = matchMedia('(prefers-reduced-motion: reduce)'), [os, setOs] = useState(reducedOS.matches);
  useEffect(() => {
    let end = (): void => {}, gone = false; const root = document.documentElement;
    const begin = (Core: typeof JarvisCore): void => {
      const zero = new Float32Array(32); let live = false;
      const ears = () => { const v = theVoice(), st = v?.status.state, hear = st === 'listening' || st === 'hearing' || st === 'speaking'; if (hear) { live = true; c.setAudio(v!.bands(), v!.level()); } else if (live) { live = false; c.setAudio(zero, 0); } };
      let c: JarvisCore; try { c = core = new Core(cv.current!, { reducedMotion: reducedOS.matches, before: ears, after: () => follow.forEach((f) => f()), onRelief: tellRelief, onQuality: () => root.toggleAttribute('data-still', c.quality === 'still') }); } catch { root.dataset.nogl = ''; return; } // no WebGL: words carry everything
      let was = '', tied: Element | null = null, soon = 0; (window as unknown as { jarvisCore: JarvisCore }).jarvisCore = c; root.toggleAttribute('data-still', c.quality === 'still');
      const place = () => { const el = document.querySelector('.stage'); if (!el) return; const r = el.getBoundingClientRect(), box = `${innerWidth}x${innerHeight}`, fresh = box !== was; if (fresh) { was = box; c.resize(innerWidth, innerHeight); }
        const small = innerWidth < 760, foot = small ? 0 : Number(el.getAttribute('data-foot') ?? 0), h = r.height - foot; c.place(r.left + r.width / 2, r.top + h * (small ? .5 : .48), Math.max(34, Math.min(r.width * .42, h * (small ? .42 : .4)))); c.touch(); if (fresh && c.paused && !document.hidden) { c.step(0); c.render(); } };
      const seen = new ResizeObserver(place), tie = () => { soon = 0; const s = document.querySelector('.stage'); if (s !== tied) { tied = s; seen.disconnect(); seen.observe(root); if (s) seen.observe(s); } place(); };
      const mo = new MutationObserver((l) => { if (l.some((x) => x.type === 'attributes') || document.querySelector('.stage') !== tied) soon ||= window.setTimeout(tie, 0); }); mo.observe(document.getElementById('root')!, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-foot', 'data-view'] }); tie();
      const hidden = () => c.pause('hidden', document.hidden); hidden(); document.addEventListener('visibilitychange', hidden); const offFeel = feel(() => core); c.start(); setOn(true);
      end = () => { offFeel(); document.removeEventListener('visibilitychange', hidden); clearTimeout(soon); mo.disconnect(); seen.disconnect(); c.dispose(); core = null; };
    };
    const f = (e: MediaQueryListEvent) => setOs(e.matches); reducedOS.addEventListener('change', f);
    const t = setTimeout(() => { void import('../core/core.ts').then((x) => { if (!gone) begin(x.JarvisCore); }, () => { root.dataset.nogl = ''; }); }, 30);
    return () => { gone = true; clearTimeout(t); reducedOS.removeEventListener('change', f); end(); };
  }, []); // eslint-disable-line
  useEffect(() => { const c = core; if (!c || !look) return; c.reduced = os || look.reducedMotion; c.setTheme(theme); c.choose(look.quality); }, [on, theme, look?.quality, look?.reducedMotion, os]); // eslint-disable-line
  useEffect(() => { core?.setState(LOOK[m]); }, [on, m]);
  useEffect(() => { if (core) { core.auto = auto; core.touch(); } }, [on, auto]);
  useEffect(() => { core?.pause('screen', hands); }, [on, hands]); // the screen belongs to the work now: nothing of ours may move or cost time
  const agents = useStore(useShallow(liveAgents)); useEffect(() => { core?.setAgents(agents.map((a) => ({ id: a.id, activity: a.state === 'waiting' ? .2 : a.doing ? .9 : .5 }))); }, [on, agents]);
  return <canvas ref={cv} className="core" aria-hidden />;
}

/** Names next to the agents' lobes. Each has its own plate, because the threads behind are bright, and they move apart when two would touch. */
function Labels() {
  const agents = useStore(useShallow(liveAgents)), box = useRef<HTMLDivElement>(null), on = useStore((s) => mood(s) === 'agents');
  useEffect(() => { if (!on) return; const f = () => { const el = box.current, r = el?.parentElement?.getBoundingClientRect(); if (!el || !r || !core) return; const put: { x: number; y: number; w: number; h: number }[] = [];
      for (const n of el.children as Iterable<HTMLElement>) { const p = core.agentScreen(n.dataset.id!); if (!p) { n.style.opacity = '0'; continue; } const w = n.offsetWidth, h = n.offsetHeight, x = Math.min(r.width - w - 8, Math.max(8, p.x - r.left - w / 2)); let y = p.y - r.top + (p.above ? -h : 6); y = Math.min(r.height - h - 8, Math.max(8, y));
        for (let k = 0; k < 8; k++) { const o = put.find((q) => x < q.x + q.w + 6 && q.x < x + w + 6 && y < q.y + q.h + 6 && q.y < y + h + 6); if (!o) break; y = p.above && o.y - h - 6 > 8 ? o.y - h - 6 : o.y + o.h + 6; }
        put.push({ x, y, w, h }); n.style.opacity = '1'; n.style.transform = `translate(${x}px,${y}px)`; } }; f(); follow.add(f); return () => { follow.delete(f); }; }, [on, agents]);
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
export function Stage({ children }: { children?: ReactNode }) {
  const cap = useStore((s) => s.caption), heard = useStore((s) => s.heard), v = useStore((s) => s.voice?.state), strip = useStore((s) => !!s.screen && ['running', 'owner-has-control', 'waiting-for-ok'].includes(s.screen.state));
  const listening = v === 'listening' || v === 'hearing', text = cap?.text || (listening && heard ? heard.text : ''), who = cap?.who ?? 'owner', show = !!text && (listening || v === 'speaking' || v === 'thinking');
  const words = text.length > 160 ? '…' + text.slice(-150).replace(/^\S*\s/, '') : text;
  return <div className="stage" data-foot={strip ? 300 : show ? 210 : 96}><Labels />{show && !strip ? <p className={'caption ' + who} aria-live="off">{words}</p> : null}<ScreenStrip />{strip || children ? null : <Telemetry />}{show || strip ? null : children}</div>;
}
