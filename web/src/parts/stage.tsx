import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Channel } from '../../../shared/index.ts';
import type { CoreState, JarvisCore } from '../core/core.ts';
import { feel } from '../lib/feel.ts';
import { cap, gb } from '../lib/format.ts';
import { imagining } from '../lib/imagine.ts';
import { link } from '../lib/link.ts';
import { go, liveAgents, mood, themeNow, toast, useStore, type Mood } from '../lib/store.ts';
import { theVoice } from '../lib/voice.ts';
import { Heard, Thoughts, useThinking } from './thoughts.tsx';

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
      let c: JarvisCore; try { c = core = new Core(cv.current!, { shape: useStore.getState().settings?.look.shape ?? 'brain', reducedMotion: reducedOS.matches, before: ears, after: () => follow.forEach((f) => f()), onRelief: tellRelief, onQuality: () => root.toggleAttribute('data-still', c.quality === 'still') }); } catch { root.dataset.nogl = ''; return; } // no WebGL: words carry everything
      let was = '', tied: Element | null = null, chat: Element | null = null, soon = 0; (window as unknown as { jarvisCore: JarvisCore }).jarvisCore = c; c.setState(LOOK[mood(useStore.getState())]); root.toggleAttribute('data-still', c.quality === 'still');
      const place = () => { const el = document.querySelector('.stage'); if (!el) return; const r = el.getBoundingClientRect(), box = `${innerWidth}x${innerHeight}`, fresh = box !== was; if (fresh) { was = box; c.resize(innerWidth, innerHeight); }
        const small = innerWidth < 760, talk = document.querySelector('main')?.getBoundingClientRect(), over = !small && !!talk && talk.left < r.right - 40 && talk.top > r.top + 80; /* an empty conversation stands under the mind, which then has the whole window */
        const foot = small ? 0 : over ? r.bottom - talk.top : Number(el.getAttribute('data-foot') ?? 0), h = r.height - foot; c.place(r.left + r.width / 2, r.top + h * .5, Math.max(34, Math.min(r.width * .4, h * (over ? .56 : small ? .54 : .44)))); if (fresh && c.paused && !document.hidden) { c.step(0); c.render(); } };
      const seen = new ResizeObserver(place), tie = () => { soon = 0; const s = document.querySelector('.stage'); if (s !== tied) { tied = s; seen.disconnect(); seen.observe(root); if (s) seen.observe(s); } const talk = document.querySelector('main'); if (talk && talk !== chat) { chat = talk; seen.observe(talk); } place(); };
      const mo = new MutationObserver((l) => { if (l.some((x) => x.type === 'attributes') || document.querySelector('.stage') !== tied || document.querySelector('main') !== chat) soon ||= window.setTimeout(tie, 0); }); mo.observe(document.getElementById('root')!, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-foot', 'data-view'] }); tie();
      const hidden = () => c.pause('hidden', document.hidden); hidden(); document.addEventListener('visibilitychange', hidden); const offFeel = feel(() => core), offSeen = imagining(() => core); c.start(); setOn(true);
      end = () => { offFeel(); offSeen(); document.removeEventListener('visibilitychange', hidden); clearTimeout(soon); mo.disconnect(); seen.disconnect(); c.dispose(); core = null; };
    };
    const f = (e: MediaQueryListEvent) => setOs(e.matches); reducedOS.addEventListener('change', f);
    // Starting the picture keeps a slow computer busy for one or two seconds. So the chat comes first: only when Jarvis has told the page what it shows, and a moment to put it there. Without an answer the picture comes all the same.
    // On a slow computer it also waits until the start lines are gone, or they would stand still. Slow is measured: one piece of work of the page itself took 100 ms or more (a fast computer needs less than 50, one six times slower about 200).
    const WAIT = 120, SLOW = 100, LINES = 3000; let longest = 0; const work = new PerformanceObserver((l) => { for (const e of l.getEntries()) longest = Math.max(longest, e.duration); }); try { work.observe({ type: 'longtask', buffered: true }); } catch { /* not told here: then it counts as fast */ }
    // The code of the picture is fetched at once, only the drawing waits: fetched later, it could come from another program that took the port after Jarvis was closed.
    const code = import('../core/core.ts'); code.catch(() => {}); let t = 0, asked = false; const get = (): void => { work.disconnect(); void code.then((x) => { if (!gone) begin(x.JarvisCore); }, () => { root.dataset.nogl = ''; }); };
    const load = (): void => { if (asked) return; asked = true; off(); clearTimeout(late); const from = performance.now(), after = (): void => { if (document.querySelector('.start') && performance.now() - from < LINES) t = window.setTimeout(after, 50); else get(); }; t = window.setTimeout(() => (longest >= SLOW ? after() : get()), WAIT); };
    const told = (x: ReturnType<typeof useStore.getState>): boolean => !!x.settings || x.conn === 'signed-out', off = useStore.subscribe((x) => { if (told(x)) load(); }), late = window.setTimeout(load, 3000); if (told(useStore.getState())) load();
    return () => { gone = true; work.disconnect(); off(); clearTimeout(late); clearTimeout(t); reducedOS.removeEventListener('change', f); end(); };
  }, []); // eslint-disable-line
  useEffect(() => { const c = core; if (!c || !look) return; c.reduced = os || look.reducedMotion; c.setTheme(theme); c.setShape(look.shape); c.choose(look.quality); }, [on, theme, look?.shape, look?.quality, look?.reducedMotion, os]); // eslint-disable-line
  const mail = useStore((s) => /^mail_/.test(s.approvals[0]?.tool ?? '')); useLayoutEffect(() => { if (!core) return; core.asks = mail ? 'mail' : 'question'; core.setState(LOOK[m]); core.touch(); }, [on, m, mail]);
  useEffect(() => { if (core) { core.auto = auto; core.touch(); } }, [on, auto]);
  useEffect(() => { core?.pause('screen', hands); }, [on, hands]); // the screen belongs to the work now: nothing of ours may move or cost time
  const agents = useStore(useShallow(liveAgents)); useEffect(() => { core?.setAgents(agents.map((a) => ({ id: a.id, activity: a.state === 'waiting' ? .2 : a.doing ? .9 : .5 }))); }, [on, agents]);
  return <canvas ref={cv} className="core" aria-hidden />;
}

/** Names under the agents' small minds. Each has its own plate, because the light behind is bright, and they move apart on both axes when two would touch. Overflow names hide rather than overlap. */
function Labels() {
  const agents = useStore(useShallow(liveAgents)), box = useRef<HTMLDivElement>(null), on = useStore((s) => mood(s) === 'agents');
  useEffect(() => { if (!on) return; const f = () => { const el = box.current, r = el?.parentElement?.getBoundingClientRect(); if (!el || !r || !core) return;
      const GAP = 6, PAD = 8, put: { x: number; y: number; w: number; h: number }[] = [];
      const hit = (x: number, y: number, w: number, h: number) => put.some((q) => x < q.x + q.w + GAP && q.x < x + w + GAP && y < q.y + q.h + GAP && q.y < y + h + GAP);
      const clamp = (x: number, y: number, w: number, h: number) => ({ x: Math.min(Math.max(PAD, r.width - w - PAD), Math.max(PAD, x)), y: Math.min(Math.max(PAD, r.height - h - PAD), Math.max(PAD, y)) });
      for (const n of el.children as Iterable<HTMLElement>) { const p = core.agentScreen(n.dataset.id!); if (!p) { n.style.opacity = '0'; n.style.visibility = 'hidden'; continue; }
        const w = n.offsetWidth, h = n.offsetHeight, want = clamp(p.x - r.left - w / 2, p.y - r.top + (p.above ? -h : 6), w, h);
        let best: { x: number; y: number } | null = hit(want.x, want.y, w, h) ? null : want;
        if (!best) { const tries: { x: number; y: number }[] = [];
          for (const o of put) { tries.push({ x: want.x, y: o.y - h - GAP }, { x: want.x, y: o.y + o.h + GAP }, { x: o.x - w - GAP, y: want.y }, { x: o.x + o.w + GAP, y: want.y }, { x: o.x - w - GAP, y: o.y - h - GAP }, { x: o.x + o.w + GAP, y: o.y - h - GAP }, { x: o.x - w - GAP, y: o.y + o.h + GAP }, { x: o.x + o.w + GAP, y: o.y + o.h + GAP }); }
          for (let s = 8; s <= 200; s += 8) tries.push({ x: want.x, y: want.y + s }, { x: want.x, y: want.y - s }, { x: want.x + s, y: want.y }, { x: want.x - s, y: want.y }, { x: want.x + s, y: want.y + s }, { x: want.x - s, y: want.y + s }, { x: want.x + s, y: want.y - s }, { x: want.x - s, y: want.y - s });
          let dist = Infinity; for (const t of tries) { const c = clamp(t.x, t.y, w, h); if (hit(c.x, c.y, w, h)) continue; const d = (c.x - want.x) ** 2 + (c.y - want.y) ** 2; if (d < dist) { dist = d; best = c; } } }
        if (!best) { const maxX = Math.max(PAD, r.width - w - PAD), maxY = Math.max(PAD, r.height - h - PAD); let dist = Infinity;
          for (let y = PAD; y <= maxY; y += 8) for (let x = PAD; x <= maxX; x += 8) { if (hit(x, y, w, h)) continue; const d = (x - want.x) ** 2 + (y - want.y) ** 2; if (d < dist) { dist = d; best = { x, y }; } } }
        if (!best) { n.style.opacity = '0'; n.style.visibility = 'hidden'; n.style.transform = 'translate(-9999px,-9999px)'; continue; }
        n.style.visibility = 'visible'; n.style.opacity = '1'; n.style.transform = `translate(${best.x}px,${best.y}px)`; put.push({ ...best, w, h }); } }; f(); follow.add(f); return () => { follow.delete(f); }; }, [on, agents]);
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
  const calm = useStore((s) => !!s.settings?.look.reducedMotion), m = useStore(mood), thoughts = useThinking(), think = !strip && !children && m !== 'agents' && m !== 'alert' ? thoughts : [];
  return <div className="stage" data-foot={strip ? 300 : show ? 210 : think.length ? 120 : 96}><Labels /><Thoughts list={think} core={theCore} follow={follow} low={show} /><Heard core={theCore} calm={calm || matchMedia('(prefers-reduced-motion: reduce)').matches} />{show && !strip ? <p className={'caption ' + who} aria-live="off">{words}</p> : null}<ScreenStrip />{strip || children || think.length ? null : <Telemetry />}{show || strip ? null : children}</div>;
}
