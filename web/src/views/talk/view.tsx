import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ArrowDown, CheckCircle, ClockCounterClockwise, Copy, EyeSlash, Lightning, MagnifyingGlass, MinusCircle, Plus, Trash, XCircle } from '@phosphor-icons/react';
import type { Conversation, ErrorKind } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { ms, num, when } from '../../lib/format.ts';
import { fail, go, hasBrain, loadConversations, loadTalk, newConversation, openConversation, part, sendMessage, toast, undo, useStore, type Msg, type ToolRow, type Turn } from '../../lib/store.ts';
import { CardView } from '../../parts/cards.tsx';
import { Markdown } from '../../parts/markdown.tsx';
import { Empty, Fold, Loading, Sure, Trouble, useNow } from '../../parts/ui.tsx';

const NO_MSGS: Msg[] = [], NO_TURNS: Turn[] = [];
type Item = { key: string; ts: number; msg?: Msg; turn?: Turn };
/** One line of time: what the owner said, and each answer together with the work behind it. */
function line(messages: Msg[], turns: Turn[]): Item[] {
  const left = new Set(turns), out: Item[] = [];
  for (const m of messages) {
    if (m.role === 'user') { out.push({ key: m.id, ts: m.ts, msg: m }); continue; }
    const t = turns.find((x) => left.has(x) && (x.end?.messageId === m.id || (!!m.runId && x.runId === m.runId))) ?? turns.find((x) => left.has(x) && !!x.quick && x.text === m.text && Math.abs(x.started - m.ts) < 20_000);
    if (t) left.delete(t); out.push({ key: t?.id ?? m.id, ts: t?.started ?? m.ts, msg: m, turn: t });
  }
  for (const t of left) out.push({ key: t.id, ts: t.started, turn: t }); return out.map((x, i) => ({ x, i })).sort((a, b) => a.x.ts - b.x.ts || a.i - b.i).map((o) => o.x);
}

const REFUSED: Record<string, string> = { owner: 'You said no', rule: 'Not allowed', expired: 'No answer in time', stopped: 'Stopped', arguments: 'Asked wrongly' };
function Tool({ t }: { t: ToolRow }) {
  const now = useNow(!t.done, 500), d = t.done, one = t.preview.split('\n').find((x) => x.trim()) ?? '';
  return <li className={'tool' + (d ? (d.ok ? '' : ' bad') : ' live')}><Fold title={<>{d ? (d.ok ? <CheckCircle size={15} /> : d.refused ? <MinusCircle size={15} /> : <XCircle size={15} />) : <span className="spin" aria-label="working" />}<b>{t.title}</b><span className="one">{d?.refused ? (REFUSED[d.refused] ?? d.summary) : !d && t.note ? t.note : one}</span></>} note={ms(d ? d.ms : now - t.started)}>
    <pre>{t.preview}</pre>{d ? <p>{d.ok ? 'Result: ' : 'It did not work: '}{d.summary}</p> : null}</Fold>{d?.undoable ? <button className="quiet" onClick={() => void undo(t.callId)}>Undo</button> : d?.undone ? <span className="muted">Undone</span> : null}</li>;
}
const FIX: Partial<Record<ErrorKind, [string, string, string]>> = { 'signed-out': ['Sign in', 'settings', 'accounts'], auth: ['Check the key', 'settings', 'accounts'], quota: ['Use another provider', 'settings', 'accounts'], 'plan-limit': ['Use another provider', 'settings', 'accounts'], 'private-data': ['Choose who may see private things', 'settings', 'accounts'], 'model-not-found': ['Choose a model', 'settings', 'accounts'], unsupported: ['Choose a model', 'settings', 'accounts'], budget: ['Change the limits', 'settings', 'limits'] };
const ENDS: Record<string, string> = { aborted: 'Stopped.', length: 'The answer was cut off: it reached the longest length.', 'max-steps': 'Stopped after too many steps. Say "go on" to continue.', budget: 'Stopped: the limit you set was reached.', refused: 'The model refused to answer this.' };

function Answer({ msg, turn, last, again }: { msg?: Msg; turn?: Turn; last: boolean; again?(): void }) {
  const text = msg?.text || turn?.text || '', live = !!turn && turn.status !== 'ended', err = turn?.end?.error, fix = err && FIX[err.kind], waiting = live && !text && !turn!.tools.some((t) => !t.done);
  return <article className="jarvis"><h3 className="sr">Jarvis</h3>
    {turn?.reasoning ? <Fold title={waiting ? 'Thinking' : 'Thoughts'} note={waiting ? <span className="think">{turn.reasoning.slice(-90).replace(/\s+/g, ' ')}</span> : null}><p className="thoughts">{turn.reasoning}</p></Fold> : null}
    {turn?.tools.length ? <ul className="tools">{turn.tools.map((t) => <Tool key={t.callId} t={t} />)}</ul> : null}
    {waiting && !turn!.reasoning ? <p className="wait" role="status"><span className="spin" />{turn!.status === 'waiting-for-ok' ? 'Waiting for your OK' : (turn!.note ?? 'Thinking')}</p> : null}
    {text ? <Markdown text={text} /> : null}{turn?.cards.map((c, i) => <CardView key={c.id ?? i} card={c} />)}
    {err && turn?.end?.reason !== 'aborted' ? <div className="trouble" role="alert"><XCircle size={18} /><div>{err.kind === 'plan-limit' ? <><b>ChatGPT limit reached</b><p>{err.message}</p></> : <b>{err.message}</b>}{err.retryAfterMs ? <p>Try again in {ms(err.retryAfterMs)}.</p> : null}</div>{err.link ? <a className="button" href={err.link.url} target="_blank" rel="noreferrer noopener">{err.link.label}</a> : null}{fix ? <button className="primary" onClick={() => go(fix[1], fix[2])}>{fix[0]}</button> : null}{last && again ? <button onClick={again}>Try again</button> : null}</div> : turn?.end && ENDS[turn.end.reason] ? <p className="muted">{ENDS[turn.end.reason]}</p> : null}
    {!live && text ? <footer><button className="quiet" aria-label="Copy this answer" onClick={() => void navigator.clipboard.writeText(text).then(() => toast('Copied.'), fail)}><Copy size={13} />Copy</button>
      {turn?.quick ? <span><Lightning size={12} weight="fill" />{turn.quick.job ? 'Done on the screen in' : 'Instant,'} {ms(turn.quick.ms)}</span> : null}{turn?.end?.firstTextMs != null ? <span>First word {ms(turn.end.firstTextMs)}</span> : null}{turn?.end?.model ? <span>{turn.end.model}{turn.end.usage ? `, ${num(turn.end.usage.input + turn.end.usage.output)} tokens` : ''}</span> : null}{turn?.switched ? <span title={turn.switched.because}>Answered by {turn.switched.to}: {turn.switched.from} could not</span> : null}{!turn && msg ? <span>{when(msg.ts)}</span> : null}</footer> : null}</article>;
}
const You = ({ m }: { m: Msg }) => <article className={'you' + (m.failed ? ' failed' : '')}><h3 className="sr">You</h3>{m.images?.length ? <div className="sent-pics">{m.images.map((p, i) => <img key={i} src={`data:${p.mediaType};base64,${p.data}`} alt={`Picture you sent ${i + 1}`} />)}</div> : null}{m.text ? <p>{m.text}</p> : null}{m.pasted?.map((t, i) => <Fold key={i} title="Pasted text" note={`${t.split('\n').length} lines`}><pre>{t}</pre></Fold>)}{m.failed ? <small className="bad">Not delivered. Press the up arrow to bring it back.</small> : null}</article>;

function History({ close }: { close(): void }) {
  const all = useStore((s) => s.conversations), err = useStore((s) => s.conversationsError), now = useStore((s) => s.conversationId), [q, setQ] = useState(''), [hits, setHits] = useState<Conversation[] | null>(null);
  useEffect(() => { void loadConversations(); }, []); useEffect(() => { if (!q.trim()) return setHits(null); const t = setTimeout(() => void loadConversations(q.trim()).then(setHits), 200); return () => clearTimeout(t); }, [q]);
  const list = hits ?? all;
  return <div className="history"><div className="search"><MagnifyingGlass size={16} /><input autoFocus placeholder="Search everything you talked about" aria-label="Search conversations" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && close()} /></div>
    {err ? <Trouble what="Earlier conversations could not be loaded." why={err} retry={() => void loadConversations()} /> : !list ? <Loading what="conversations" /> : !list.length ? <Empty title={q ? 'Nothing found' : 'No earlier conversations'}>{q ? 'Try other words.' : 'What you talk about shows up here.'}</Empty> :
      <ul className="list">{list.map((c) => <li key={c.id}><button className="row-main" aria-current={c.id === now ? 'true' : undefined} onClick={() => { openConversation(c.id); close(); }}><b className="plain">{c.title || 'Untitled'}</b><p>{when(c.updated)}{c.incognito ? ', private' : ''}</p></button><Sure sure="Delete for good" label={`Delete ${c.title || 'this conversation'}`} run={() => { void part('DELETE /api/conversations/:id', { params: { id: c.id } }).then(() => { if (c.id === now) newConversation(); return loadConversations(); }, fail); }}><Trash size={16} /></Sure></li>)}</ul>}</div>;
}
const greet = (): string => { const h = new Date().getHours(); return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
function Start() {
  const name = useStore((s) => s.settings?.owner.name), brain = useStore(hasBrain), voice = useStore((s) => s.voiceHere), screen = useStore((s) => s.screen);
  const tries = ['What can you do?', ...(screen && screen.state !== 'off' && screen.state !== 'unavailable' ? ['Open YouTube and search for lo-fi music'] : []), 'Remind me tomorrow at 9 to call the bank', 'What is in the news today?'];
  if (brain === false) return <div className="hello"><h2>{greet()}{name ? `, ${name}` : ''}</h2><p>Jarvis needs a model to think with. Your ChatGPT plan works, and so does a key from another provider.</p><div className="row"><button className="primary" onClick={() => go('settings', 'accounts')}>Connect one now</button></div></div>;
  return <div className="hello"><h2>{greet()}{name ? `, ${name}` : ''}</h2><p>{voice ? 'Type below, or press the microphone and talk.' : 'Type below to start.'}</p><ul>{tries.map((t) => <li key={t}><button onClick={() => sendMessage({ text: t })}>{t}</button></li>)}</ul></div>;
}
function Talk() {
  const id = useStore((s) => s.conversationId), [messages, turns, loaded, error] = useStore(useShallow((s) => { const t = s.talks[id]; return [t?.messages ?? NO_MSGS, t?.turns ?? NO_TURNS, t?.loaded ?? false, t?.error] as const; }));
  const title = useStore((s) => s.conversations?.find((c) => c.id === id)?.title), private_ = useStore((s) => s.incognito), [hist, setHist] = useState(false), items = useMemo(() => line(messages, turns), [messages, turns]);
  const end = useRef<HTMLDivElement>(null), stick = useRef(true), [away, setAway] = useState(false);
  useEffect(() => { void loadTalk(id); stick.current = true; }, [id]);
  useEffect(() => { const el = end.current?.closest('.scroll'); if (!el) return; let top = el.scrollTop; const f = () => { const far = el.scrollHeight - el.scrollTop - el.clientHeight > 90; if (!far) stick.current = true; else if (el.scrollTop < top - 1) stick.current = false; /* only the owner goes up; a picture that comes late just makes it longer */ top = el.scrollTop; setAway(far && !stick.current); }; el.addEventListener('scroll', f, { passive: true }); const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight; }); ro.observe(el); const log = el.querySelector('.talk'); if (log) ro.observe(log); return () => { el.removeEventListener('scroll', f); ro.disconnect(); }; }, []);
  const said = messages.filter((m) => m.role === 'user').length; useEffect(() => { stick.current = true; setAway(false); }, [said]); // who says something wants to see the answer
  useEffect(() => { const el = end.current?.closest('.scroll'); if (el && stick.current) el.scrollTop = el.scrollHeight; }, [items, hist]);
  const again = () => { const m = messages.findLast((x) => x.role === 'user'); if (m) sendMessage({ text: m.text, images: m.images, pasted: m.pasted, incognito: private_ }); };
  return <><div className="talk-top"><span title={title}>{private_ ? <><EyeSlash size={15} /> Private chat</> : (title || (items.length ? 'This conversation' : 'New conversation'))}</span><button className="icon" aria-label="Earlier conversations" title="Earlier conversations" aria-expanded={hist} onClick={() => setHist(!hist)}><ClockCounterClockwise size={18} /></button><button className="icon" aria-label="New private chat" title="New private chat: nothing is remembered" onClick={() => { newConversation(true); setHist(false); }}><EyeSlash size={18} /></button><button className="icon" aria-label="New conversation" title="New conversation" onClick={() => { newConversation(); setHist(false); }}><Plus size={18} /></button></div>
    {hist ? <History close={() => setHist(false)} /> : <div className="talk" role="log" aria-label="Conversation" aria-live="polite">
      {error ? <Trouble what="This conversation could not be loaded." why={error} retry={() => void loadTalk(id, true)} /> : !loaded && !items.length ? <Loading what="the conversation" /> : !items.length ? <Start /> : null}
      {items.map((x, i) => (x.msg?.role === 'user' ? <You key={x.key} m={x.msg} /> : <Answer key={x.key} msg={x.msg} turn={x.turn} last={i === items.length - 1} again={again} />))}</div>}<div ref={end} />
    {away && !hist ? <button className="newest" onClick={() => { const el = end.current?.closest('.scroll'); el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }}><ArrowDown size={14} />Newest</button> : null}</>;
}
export default defineView({ id: 'talk', title: 'Talk', order: 10, Component: Talk, keywords: ['chat', 'conversation'] });
