/** Everything the page knows, fed only by real events from Jarvis. No sample data lives here. */
import { create } from 'zustand';
import type { Agent, Approval, AuthStatus, BrainError, BrainMode, Card, Conversation, Health, Mission, PartApi, ProviderInfo, SafetyState, ScreenStatus, ServerEvent, Settings, StoredMessage, Telemetry, TurnStatus, Usage, VoiceStatus } from '../../../shared/index.ts';
import { inApp } from './app.ts';
import { api, call, link, type LinkState } from './link.ts';

export type ToolRow = { callId: string; runId: string; name: string; title: string; preview: string; note?: string; started: number; done?: { ok: boolean; ms: number; summary: string; undoable: boolean; refused?: string; undone?: boolean } };
export type Turn = {
  id: string; conversationId: string; runId: string; source: 'typed' | 'voice' | 'schedule'; started: number; status: TurnStatus | 'ended'; note?: string;
  text: string; reasoning: string; tools: ToolRow[]; cards: Card[]; switched?: { from: string; to: string; because: string };
  /** done by the fast lane */ quick?: { ms: number; ok: boolean; /** a whole job on the screen, not one instant thing */ job?: boolean };
  end?: { reason: string; error?: BrainError; messageId?: string; usage?: Usage; model?: string; firstTextMs?: number; totalMs?: number };
};
export type Picture = { mediaType: string; data: string };
export type Msg = StoredMessage & { pending?: boolean; images?: Picture[]; pasted?: string[]; failed?: boolean };
export type Talk = { messages: Msg[]; turns: Turn[]; loaded: boolean; loading?: boolean; error?: string };
export type Toast = { id: number; level: 'info' | 'warn' | 'error'; text: string; act?: { label: string; run(): void } };
/** `was`: the text of the same question when the owner last saw it, in the same piece of work. */
export type Question = Approval & { was?: string };

type State = {
  conn: LinkState; everOpen: boolean; lostAt?: number; version: string; platform: string; dataDir: string; secrets?: { backend: string; note: string };
  safety: SafetyState; settings?: Settings; health: Health[]; approvals: Question[]; tele: Telemetry[];
  view: string; section: string; palette: boolean; /** nothing said in this chat is remembered */ incognito: boolean;
  conversationId: string; talks: Record<string, Talk>; conversations?: Conversation[]; conversationsError?: string;
  missions: Record<string, Mission>; missionsState: 'loading' | 'ready' | string;
  auth?: AuthStatus; providers?: ProviderInfo[]; brainKnown: boolean; talkMode?: { mode: BrainMode; modes: { id: BrainMode; label: string; about: string }[] }; usage: Record<string, { providerId: string; model: string; today: Usage }>;
  voice?: VoiceStatus; voiceHere?: boolean; caption: { text: string; who: 'owner' | 'jarvis' } | null; heard: { text: string; final: boolean } | null;
  /** this page holds the live camera */ camera: boolean; /** it reads the owner's hand signs, or gets ready to */ hands: false | 'soon' | 'on'; /** what the last sign did */ signed: { text: string; ok: boolean; at: number } | null; /** the display on top of Windows shows the camera's sign too */ desk: boolean; screen?: ScreenStatus; screenActs: { text: string; ms: number; ok: boolean; at: number }[];
  notes: { id: string; kind: 'reminder' | 'nudge'; title: string; text: string; late?: boolean; at: number }[];
  toasts: Toast[]; memoryTick: number; jobsTick: number; skillsTick: number; providersTick: number; contactsTick: number;
};
const KEEP = 'jarvis.conversation';
const remembered = (() => { try { return localStorage.getItem(KEEP); } catch { return null; } })();
export const newId = (): string => crypto.randomUUID();

export const useStore = create<State>()(() => ({
  conn: 'connecting', everOpen: false, version: '', platform: '', dataDir: '', safety: { mode: 'ask', halted: false }, health: [], approvals: [], tele: [],
  view: 'talk', section: '', palette: false, incognito: false, conversationId: remembered || newId(), talks: {}, missions: {}, missionsState: 'loading', brainKnown: false, usage: {},
  caption: null, heard: null, camera: false, hands: false, signed: null, desk: false, screenActs: [], notes: [], toasts: [], memoryTick: 0, jobsTick: 0, skillsTick: 0, providersTick: 0, contactsTick: 0,
}));
const set = useStore.setState, get = useStore.getState;
export const setStore = set; export const store = get;

/** Typed calls to the routes in shared/part-api.ts. */
export const part = <K extends keyof PartApi>(route: K, o: { params?: Record<string, string>; query?: Record<string, string>; body?: PartApi[K] extends { body?: infer B } ? B : never } = {}): Promise<PartApi[K]['reply']> => {
  const [m, p] = route.split(' ') as ['GET', string]; const q = o.query ? '?' + new URLSearchParams(o.query).toString() : '';
  return call<PartApi[K]['reply']>(m, p.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(o.params?.[k] ?? '')) + q, o.body);
};

/* ---------- small helpers ---------- */
let toastId = 0;
export function toast(text: string, level: Toast['level'] = 'info', act?: Toast['act'], stay?: number): void {
  const id = ++toastId; set((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text), { id, level, text, act }].slice(-4) }));
  setTimeout(() => dropToast(id), stay ?? (level === 'error' ? 12_000 : act ? 9000 : 5000));
}
export const dropToast = (id: number): void => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
export const fail = (e: unknown): void => toast(e instanceof Error ? (e.message === 'Failed to fetch' ? 'Jarvis did not answer. Is it still running?' : e.message) : String(e), 'error');
export const go = (view: string, section = ''): void => set({ view, section, palette: false });

const EMPTY: Talk = { messages: [], turns: [], loaded: false };
export const talkOf = (id: string): Talk => get().talks[id] ?? EMPTY;
const editTalk = (id: string, f: (t: Talk) => Talk): void => set((s) => ({ talks: { ...s.talks, [id]: f(s.talks[id] ?? EMPTY) } }));
const editTurn = (match: (t: Turn) => boolean, f: (t: Turn) => Turn): boolean => {
  const { talks } = get();
  for (const [id, talk] of Object.entries(talks)) { let i = -1; for (let k = talk.turns.length - 1; k >= 0; k--) if (match(talk.turns[k]!)) { i = k; break; } if (i >= 0) { const turns = talk.turns.slice(); turns[i] = f(turns[i]!); set({ talks: { ...talks, [id]: { ...talk, turns } } }); return true; } }
  return false;
};
const blankTurn = (o: Pick<Turn, 'id' | 'conversationId' | 'runId' | 'source'>): Turn => ({ ...o, started: Date.now(), status: 'thinking', text: '', reasoning: '', tools: [], cards: [] });

/* ---------- conversations ---------- */
export async function loadTalk(id: string, force = false): Promise<void> {
  const t = talkOf(id); if ((t.loaded && !force) || t.loading) return;
  editTalk(id, (x) => ({ ...x, loading: true, error: undefined }));
  try {
    const messages = await part('GET /api/conversations/:id/messages', { params: { id } });
    editTalk(id, (x) => { const pics = new Map(x.messages.map((m) => [m.id, m])); return { ...x, loading: false, loaded: true, messages: [...messages.filter((m) => m.role !== 'tool').map((m) => ({ ...m, images: (m as Msg).images ?? pics.get(m.id)?.images })), ...x.messages.filter((m) => m.pending && !messages.some((n) => n.id === m.id))] }; });
  } catch (e) { const gone = /not running|gone|no such/i.test(String(e)); editTalk(id, (x) => ({ ...x, loading: false, loaded: gone || !x.messages.length ? gone : x.loaded, error: gone ? undefined : (e as Error).message })); }
}
export async function loadConversations(q = ''): Promise<Conversation[]> {
  try { const list = await part('GET /api/conversations', q ? { query: { q } } : {}); if (!q) set({ conversations: list, conversationsError: undefined }); return list; } catch (e) { set({ conversationsError: (e as Error).message }); return []; }
}
export function openConversation(id: string): void { try { localStorage.setItem(KEEP, id); } catch { /* private window */ } set((s) => ({ conversationId: id, view: 'talk', palette: false, incognito: s.conversations?.find((c) => c.id === id)?.incognito ?? (talkOf(id).messages.length ? false : s.incognito) })); void loadTalk(id); }
export const newConversation = (incognito = false): void => { const id = newId(); set({ incognito }); editTalk(id, (t) => ({ ...t, loaded: true })); openConversation(id); };

export type Outgoing = { text: string; images?: Picture[]; pasted?: string[]; conversationId?: string; incognito?: boolean };
/** True when Jarvis got it. Nothing is queued: a message that could not be sent stays in the box. */
export function sendMessage(o: Outgoing): boolean {
  const s = get(), id = o.conversationId ?? s.conversationId, clientId = newId();
  if (s.safety.halted) { toast('Everything is off. Turn Jarvis back on first.', 'warn'); return false; }
  const ok = link.send({ type: 'chat.send', conversationId: id, text: o.text, clientId, source: 'typed', ...(o.pasted?.length ? { pasted: o.pasted } : {}), ...(o.images?.length ? { images: o.images } : {}), ...(o.incognito ? { incognito: true } : {}) });
  if (!ok) { toast('Not connected to Jarvis. Your message is still in the box.', 'warn'); return false; }
  editTalk(id, (t) => ({ ...t, loaded: true, messages: [...t.messages, { id: clientId, conversationId: id, role: 'user', origin: 'owner', text: o.text, ts: Date.now(), source: 'typed', pending: true, images: o.images, pasted: o.pasted }] }));
  if (id === s.conversationId) try { localStorage.setItem(KEEP, id); } catch { /* private window */ }
  return true;
}
export const stopTalk = (id = get().conversationId): void => { link.send({ type: 'chat.stop', conversationId: id }); };

/* ---------- safety ---------- */
export async function stopAll(): Promise<void> {
  const ok = link.send({ type: 'stop.all' }); link.send({ type: 'voice.control', action: 'hush' });
  if (!ok) await api('POST /api/safety/stop').catch(fail);
}
export async function kill(): Promise<void> { if (!link.send({ type: 'kill' })) await api('POST /api/safety/kill').catch(fail); }
export const release = (): void => { void api('POST /api/safety/release').then((state) => set({ safety: state }), fail); };
export async function setMode(mode: SafetyState['mode'], minutes?: number): Promise<void> { try { set({ safety: await api('POST /api/safety/mode', {}, { mode, ...(minutes ? { minutes } : {}) }) }); } catch (e) { fail(e); } }
export async function answer(a: Approval, yes: boolean): Promise<boolean> {
  try { await api('POST /api/approvals/:id', { id: a.id }, { digest: a.digest, yes, via: 'click' }); set((s) => ({ approvals: s.approvals.filter((x) => x.id !== a.id) })); return true; } catch (e) { fail(e); void api('GET /api/approvals').then((approvals) => set({ approvals }), () => {}); return false; }
}
export async function saveSettings(patch: { [K in keyof Settings]?: Partial<Settings[K]> }): Promise<boolean> { try { set({ settings: await api('PATCH /api/settings', {}, patch) }); return true; } catch (e) { fail(e); return false; } }
export async function undo(callId: string): Promise<void> {
  try { const r = await api('POST /api/undo/:callId', { callId }); if (!r.ok) return toast(r.why ?? 'That could not be undone.', 'warn'); editTurn((t) => t.tools.some((x) => x.callId === callId), (t) => ({ ...t, tools: t.tools.map((x) => (x.callId === callId && x.done ? { ...x, done: { ...x.done, undone: true, undoable: false } } : x)) })); toast('Undone.'); } catch (e) { fail(e); }
}

/** Auto mode turns the whole display red, so it can never be on without showing. Daylight keeps its paper look for bright rooms. */
export const themeNow = (s: State): Settings['look']['theme'] => { const t = s.settings?.look.theme ?? 'halcyon'; return s.safety.mode === 'auto' && !s.safety.halted && t !== 'daylight' ? 'crimson' : t; };
export const setTalkMode = (mode: Exclude<BrainMode, 'red'>): void => { void part('POST /api/brain/mode', { body: { mode } }).then((r) => set((s) => ({ talkMode: s.talkMode ? { ...s.talkMode, mode: r.mode } : undefined })), fail); };

export const answerNudge = (id: string, answer: 'seen' | 'less' | 'never'): Promise<void> => part('POST /api/nudges/:id', { params: { id }, body: { answer } }).then(() => set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })), fail);
/** Hints from before this page was opened. */
const loadNudges = (): void => { void part('GET /api/nudges').then((l) => set((s) => ({ notes: [...s.notes, ...l.filter((n) => !s.notes.some((x) => x.id === n.id)).map((n) => ({ id: n.id, kind: 'nudge' as const, title: 'Jarvis noticed', text: n.text, at: n.created }))].slice(0, 30) })), () => {}); };

/* ---------- parts ---------- */
/** Every part reports its health when it starts, also when it is broken. One that never reported is not installed, so there is nothing to ask it. */
const has = (id: string): boolean => get().health.some((h) => h.part === id), absent = <T,>(): Promise<T> => Promise.reject(new Error('This part of Jarvis is not running.'));
export async function loadBrains(): Promise<void> {
  const [a, p, u] = await Promise.allSettled([has('auth') ? part('GET /api/auth') : absent<Awaited<ReturnType<typeof part<'GET /api/auth'>>>>(), has('providers') ? part('GET /api/providers') : absent<Awaited<ReturnType<typeof part<'GET /api/providers'>>>>(), has('providers') ? part('GET /api/usage') : absent<Awaited<ReturnType<typeof part<'GET /api/usage'>>>>()]);
  set((s) => ({ brainKnown: true, auth: a.status === 'fulfilled' ? a.value : undefined, providers: p.status === 'fulfilled' ? p.value : undefined, usage: u.status === 'fulfilled' && Array.isArray(u.value) ? Object.fromEntries(u.value.map((x) => [x.providerId + '/' + x.model, x])) : s.usage }));
}
export const loadMissions = (): Promise<void> => (has('swarm') ? part('GET /api/missions') : absent<Mission[]>()).then((l) => set({ missions: Object.fromEntries(l.map((m) => [m.id, m])), missionsState: 'ready' }), (e: Error) => set({ missionsState: e.message }));
/** The provider that answers next: the first one that is on and works. */
export const mainProvider = (s: State): ProviderInfo | undefined => s.providers?.filter((p) => p.enabled && (p.state === 'ready' || !!p.limit)).sort((a, b) => a.order - b.order)[0];
/** Is there anything that can answer? undefined = not known yet. */
export const hasBrain = (s: State): boolean | undefined => (!s.brainKnown ? undefined : !!s.auth?.signedIn || !!s.providers?.some((p) => p.enabled && p.kind !== 'chatgpt-plan' && (p.state === 'ready' || p.state === 'untested')));

/* ---------- events ---------- */
/** Others (core animation, sounds) listen to these without going through React. */
export type Beat = (e: ServerEvent) => void;
const beats = new Set<Beat>(); export const onBeat = (f: Beat): (() => void) => { beats.add(f); return () => { beats.delete(f); }; };

/* Text arrives in many small pieces; one screen update per frame is enough. */
let buf: Map<string, { text: string; reasoning: string }> = new Map(), frame = 0;
const flush = (): void => { frame = 0; const b = buf; buf = new Map(); for (const [id, x] of b) editTurn((t) => t.id === id, (t) => ({ ...t, status: x.text ? 'writing' : t.status, text: t.text + x.text, reasoning: (t.reasoning + x.reasoning).slice(-4000) })); };
const piece = (id: string, k: 'text' | 'reasoning', d: string): void => { const x = buf.get(id) ?? { text: '', reasoning: '' }; x[k] += d; buf.set(id, x); frame ||= document.hidden ? window.setTimeout(flush, 50) : requestAnimationFrame(flush); };

const asked = new Map<string, string>();
const upMission = (m: Mission): void => set((s) => ({ missions: { ...s.missions, [m.id]: m }, missionsState: 'ready' }));
const upAgent = (a: Agent): void => set((s) => { const m = s.missions[a.missionId]; if (!m) return s; const i = m.agents.findIndex((x) => x.id === a.id), agents = m.agents.slice(); if (i < 0) agents.push(a); else agents[i] = a; return { missions: { ...s.missions, [m.id]: { ...m, agents } } }; });

export function handle(e: ServerEvent): void {
  switch (e.type) {
    case 'hello': {
      set({ version: e.version, safety: e.safety, settings: e.settings, health: e.health, approvals: e.approvals, everOpen: true });
      if (e.stale) { // we missed things: nothing that was "in progress" can be trusted, ask again
        set((s) => ({ talks: Object.fromEntries(Object.entries(s.talks).map(([id, t]) => [id, { ...t, loaded: id === s.conversationId ? t.loaded : false, turns: t.turns.filter((x) => x.status === 'ended') }])) }));
      }
      void loadBrains(); void loadMissions();
      if (has('providers')) { void loadTalk(get().conversationId, e.stale); void loadConversations(); void part('GET /api/brain/mode').then((talkMode) => set({ talkMode }), () => {}); }
      if (has('schedule')) loadNudges(); if (has('screen')) void part('GET /api/screen').then((screen) => set({ screen }), () => {});
      void api('GET /api/state').then((x) => set({ platform: x.platform, dataDir: x.dataDir, secrets: x.secrets }), () => {}); break;
    }
    case 'error': toast(e.message, 'error'); if (e.replyTo === 'chat.send') set((s) => ({ talks: Object.fromEntries(Object.entries(s.talks).map(([id, t]) => [id, { ...t, messages: t.messages.map((m) => (m.pending ? { ...m, failed: true } : m)) }])) })); break;
    case 'notice': toast(e.text, e.level); break;
    case 'chat.message': {
      const m = e.message; if (m.role === 'tool') break;
      editTalk(m.conversationId, (t) => { const old = t.messages.find((x) => x.id === e.clientId || x.id === m.id), next: Msg = { ...m, images: old?.images ?? (m as Msg).images, pasted: old?.pasted }; return { ...t, messages: old ? t.messages.map((x) => (x === old ? next : x)) : [...t.messages, next] }; });
      if (!get().conversations?.some((c) => c.id === m.conversationId)) void loadConversations(); break;
    }
    case 'turn.start': {
      editTalk(e.conversationId, (t) => ({ ...t, turns: [...t.turns.filter((x) => x.id !== e.turnId), blankTurn({ id: e.turnId, conversationId: e.conversationId, runId: e.runId, source: e.source })] }));
      break; // A voice turn in another tab must not switch this tab's conversation.
    }
    case 'turn.status': editTurn((t) => t.id === e.turnId, (t) => ({ ...t, status: e.status, note: e.note })); break;
    case 'turn.text': piece(e.turnId, 'text', e.delta); break;
    case 'turn.reasoning': piece(e.turnId, 'reasoning', e.delta); break;
    case 'turn.switched': editTurn((t) => t.id === e.turnId, (t) => ({ ...t, switched: { from: e.from, to: e.to, because: e.because.message } })); break;
    case 'turn.end': flush(); editTurn((t) => t.id === e.turnId, (t) => ({ ...t, status: 'ended', text: e.text ?? t.text, end: { reason: e.reason, error: e.error, messageId: e.messageId, usage: e.usage, model: e.model, firstTextMs: e.firstTextMs, totalMs: e.totalMs } })); if (e.error && ['signed-out', 'auth'].includes(e.error.kind)) void loadBrains(); void loadConversations(); break;
    case 'lane': if (!e.result.handled) break; { const r = e.result, last = talkOf(e.conversationId).turns.at(-1); const f = (t: Turn): Turn => ({ ...t, status: 'ended', text: r.say ?? t.text, quick: { ms: r.ms, ok: r.ok, job: r.lane === 'plan' } });
      if (last && last.status !== 'ended') editTurn((t) => t.id === last.id, f); else editTalk(e.conversationId, (t) => ({ ...t, turns: [...t.turns, f(blankTurn({ id: 'quick:' + newId(), conversationId: e.conversationId, runId: '', source: 'typed' }))] })); } break;
    case 'card': editTalk(e.conversationId ?? get().conversationId, (t) => { const turns = t.turns.slice(), i = turns.length - 1; if (i < 0) return { ...t, turns: [{ ...blankTurn({ id: 'card:' + newId(), conversationId: e.conversationId ?? get().conversationId, runId: '', source: 'typed' }), status: 'ended', cards: [e.card] }] }; const x = turns[i]!; turns[i] = { ...x, cards: [...x.cards.filter((c) => !e.card.id || c.id !== e.card.id), e.card] }; return { ...t, turns }; }); break;
    case 'tool.start': {
      if (e.agentId || e.missionId || e.callId.startsWith('protocol-')) break; /* shown over the input, step by step */ const row: ToolRow = { callId: e.callId, runId: e.runId, name: e.name, title: e.title, preview: e.preview, started: Date.now() };
      if (!editTurn((t) => t.runId === e.runId, (t) => ({ ...t, status: t.status === 'ended' ? t.status : 'working', tools: [...t.tools.filter((x) => x.callId !== e.callId), row] })) && e.conversationId) editTalk(e.conversationId, (t) => ({ ...t, turns: [...t.turns, { ...blankTurn({ id: 'run:' + e.runId, conversationId: e.conversationId!, runId: e.runId, source: 'typed' }), status: 'working', tools: [row] }] })); break;
    }
    case 'tool.progress': editTurn((t) => t.tools.some((x) => x.callId === e.callId), (t) => ({ ...t, tools: t.tools.map((x) => (x.callId === e.callId ? { ...x, note: e.note } : x)) })); break;
    case 'tool.end': editTurn((t) => t.tools.some((x) => x.callId === e.callId), (t) => ({ ...t, tools: t.tools.map((x) => (x.callId === e.callId ? { ...x, done: { ok: e.ok, ms: e.ms, summary: e.summary, undoable: e.undoable, refused: e.refused } } : x)) })); break;
    case 'approval.request': { const a = e.approval, k = [a.runId, a.tool, a.title].join('\n'), was = asked.get(k); asked.set(k, a.preview); if (asked.size > 60) asked.delete(asked.keys().next().value!); set((s) => ({ approvals: [...s.approvals.filter((x) => x.id !== a.id), was !== undefined && was !== a.preview && !a.changes ? { ...a, was } : a] })); break; }
    case 'approval.resolved': set((s) => ({ approvals: s.approvals.filter((a) => a.id !== e.id) })); break;
    case 'safety': set({ safety: e.state }); break;
    case 'stopped': set((s) => ({ approvals: [], talks: Object.fromEntries(Object.entries(s.talks).map(([id, t]) => [id, { ...t, turns: t.turns.map((x) => (x.id.startsWith('run:') && x.status !== 'ended' ? { ...x, status: 'ended' as const } : x)) }])) })); void api('GET /api/approvals').then((approvals) => set({ approvals }), () => {}); break;
    case 'memory.changed': set((s) => ({ memoryTick: s.memoryTick + 1 })); if (e.fresh || e.action === 'saved') toast(`${e.area === 'corrections' ? 'Learned' : 'Saved to memory'}: ${e.text ?? 'a note about you'}`, 'info', { label: 'Undo', run: () => { void (e.fresh ? part('POST /api/memory/:id/undo', { params: { id: e.id } }) : part('DELETE /api/memory/:id', { params: { id: e.id } })).then((r) => toast(r.ok ? 'Forgotten.' : 'That was already changed.'), fail); } }); break;
    case 'contacts.changed': set((s) => ({ contactsTick: s.contactsTick + 1 })); break;
    case 'schedule.changed': set((s) => ({ jobsTick: s.jobsTick + 1 })); break;
    case 'reminder': set((s) => ({ jobsTick: s.jobsTick + 1, notes: [{ id: `${e.jobId}:${e.slot}`, kind: 'reminder' as const, title: e.title, text: e.text, late: e.late, at: Date.now() }, ...s.notes.filter((n) => n.id !== `${e.jobId}:${e.slot}`)].slice(0, 30) })); toast(e.text && e.text !== e.title ? `${e.title}: ${e.text}` : e.title, 'info', { label: 'Open', run: () => go('reminders') }, 30_000); break;
    case 'nudge': set((s) => ({ notes: [{ id: e.id, kind: 'nudge' as const, title: 'Jarvis noticed', text: e.text, at: Date.now() }, ...s.notes.filter((n) => n.id !== e.id)].slice(0, 30) })); if (e.level !== 'badge') toast(e.text, 'info', { label: 'Less of this', run: () => { void answerNudge(e.id, 'less'); } }, 30_000); break;
    case 'mission': upMission(e.mission); break;
    case 'agent': upAgent(e.agent); break;
    case 'skill.changed': set((s) => ({ skillsTick: s.skillsTick + 1 })); break;
    case 'voice.transcript': set({ heard: { text: e.transcript.text, final: e.transcript.final } }); break;
    case 'screen.status': set({ screen: e.status }); break;
    case 'screen.action': set((s) => ({ screenActs: [...s.screenActs, { text: e.text, ms: e.ms, ok: e.ok, at: Date.now() }].slice(-6) })); break;
    case 'auth': set({ auth: { signedIn: e.signedIn, account: e.account, plan: e.plan, note: e.note }, brainKnown: true }); void loadBrains(); break;
    case 'providers': set((s) => ({ providers: e.providers, brainKnown: true, providersTick: s.providersTick + 1 })); break;
    case 'brain.mode': set((s) => ({ talkMode: s.talkMode ? { ...s.talkMode, mode: e.mode } : undefined })); break;
    case 'usage': set((s) => ({ usage: { ...s.usage, [e.providerId + '/' + e.model]: { providerId: e.providerId, model: e.model, today: e.today } } })); break;
    case 'settings': set({ settings: e.settings }); break;
    case 'health': set((s) => ({ health: s.health.some((h) => h.part === e.health.part) ? s.health.map((h) => (h.part === e.health.part ? e.health : h)) : [...s.health, e.health] })); break;
    case 'telemetry': set((s) => ({ tele: [...s.tele.slice(-59), e.t] })); break;
    case 'ui': if (e.do === 'open-view' && e.value) { const [v, sec] = e.value.split('/'); go(v!, sec); } else if (e.do === 'theme' && e.value) { const t = e.value as Settings['look']['theme']; if (['halcyon', 'vigil', 'crimson', 'daylight'].includes(t)) void saveSettings({ look: { theme: t } }); } else if (e.do === 'focus-composer') focusComposer(); else if (inApp && e.value && e.do === 'open-conversation') openConversation(e.value); break;
    default: break;
  }
  for (const b of beats) b(e);
}
export const focusComposer = (): void => { document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(); };
/** Connects the store to the link. Returns the way to undo it. */
export function wire(): () => void {
  const off = [link.onAny(handle), link.onState((conn) => set((s) => ({ conn, everOpen: s.everOpen || conn === 'open', lostAt: conn === 'lost' ? (s.lostAt ?? Date.now()) : conn === 'open' ? undefined : s.lostAt })))];
  return () => off.forEach((f) => f());
}

/* ---------- what is going on, in one word ---------- */
export type Mood = 'offline' | 'off' | 'alert' | 'listening' | 'speaking' | 'screen' | 'agents' | 'tool' | 'thinking' | 'idle';
export const liveAgents = (s: State): Agent[] => Object.values(s.missions).filter((m) => m.state === 'running' || m.state === 'planning' || m.state === 'needs-owner').flatMap((m) => m.agents.filter((a) => a.state === 'running' || a.state === 'waiting'));
export const liveTurn = (s: State): Turn | undefined => { for (const t of Object.values(s.talks)) { const x = t.turns.at(-1); if (x && x.status !== 'ended') return x; } return undefined; };
export function mood(s: State): Mood {
  if (s.conn !== 'open') return 'offline'; if (s.safety.halted) return 'off'; if (s.approvals.length) return 'alert';
  if (s.voice?.state === 'listening' || s.voice?.state === 'hearing') return 'listening'; if (s.voice?.state === 'speaking') return 'speaking';
  if (s.screen?.state === 'running') return 'screen'; if (liveAgents(s).length) return 'agents';
  const t = liveTurn(s); if (t) return t.tools.some((x) => !x.done) ? 'tool' : 'thinking';
  return Object.values(s.missions).some((m) => m.state === 'planning') ? 'thinking' : 'idle';
}
export const busy = (m: Mood): boolean => ['alert', 'speaking', 'screen', 'agents', 'tool', 'thinking'].includes(m);
