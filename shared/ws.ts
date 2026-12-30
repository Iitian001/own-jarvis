import * as z from 'zod';
import type { BrainError, BrainMode, ProviderInfo, Usage } from './brain.ts';
import type { ActionKind, Card, Risk } from './tools.ts';
import type { Approval, ApprovalStatus, SafetyState } from './approvals.ts';
import type { MemoryArea, StoredMessage } from './memory.ts';
import type { Agent, Mission } from './swarm.ts';
import type { SpeechItem, Transcript, VoiceStatus, VoiceTurn } from './voice.ts';
import type { FastResult, ScreenStatus } from './screen.ts';
import type { Settings } from './settings.ts';
import type { Health, Telemetry } from './telemetry.ts';
import type { ProtocolRun } from './protocols.ts';

/* ---------- browser -> server. Checked with zod before any handler sees it. ---------- */
const id = z.string().min(1).max(100);
export const ClientMessages = {
  /** Re-sent after a reconnect with the last seq seen; missed events are replayed when still held. */
  'hello': z.object({ type: z.literal('hello'), since: z.number().int().nonnegative().optional() }),
  'chat.send': z.object({
    type: z.literal('chat.send'), conversationId: id, text: z.string().max(100_000), clientId: id.optional(),
    source: z.enum(['typed', 'voice']).default('typed'),
    /** Text the owner pasted. Counts as outside text, not as the owner's words. */
    pasted: z.array(z.string().max(200_000)).max(10).optional(),
    images: z.array(z.object({ mediaType: z.string().max(60), data: z.string().max(12_000_000) })).max(6).optional(),
    incognito: z.boolean().optional(),
  }),
  /** Stop one conversation's current reply. */
  'chat.stop': z.object({ type: z.literal('chat.stop'), conversationId: id }),
  'approval.answer': z.object({ type: z.literal('approval.answer'), id, digest: z.string().length(64), yes: z.boolean(), via: z.enum(['click', 'voice']).default('click') }),
  /** Stop all current work now. Jarvis stays on. */
  'stop.all': z.object({ type: z.literal('stop.all') }),
  /** Kill switch: stop everything and refuse new actions until the owner releases it. */
  'kill': z.object({ type: z.literal('kill') }),
  'kill.release': z.object({ type: z.literal('kill.release') }),
  'mode.set': z.object({ type: z.literal('mode.set'), mode: z.enum(['ask', 'auto', 'locked']), minutes: z.number().int().min(5).max(480).optional() }),
  'voice.control': z.object({ type: z.literal('voice.control'), action: z.enum(['start', 'stop', 'mute', 'unmute', 'hush', 'speech-start', 'speech-end', 'played']), utteranceId: id.optional(), speechId: id.optional(), n: z.number().int().optional() }),
  'screen.control': z.object({ type: z.literal('screen.control'), action: z.enum(['start', 'stop', 'resume', 'pause']) }),
  'mission.start': z.object({ type: z.literal('mission.start'), goal: z.string().min(3).max(8000), finishTest: z.string().max(2000).optional(), conversationId: id.optional() }),
  'mission.stop': z.object({ type: z.literal('mission.stop'), missionId: id, agentId: id.optional() }),
} as const;
export type ClientMessageType = keyof typeof ClientMessages;
export type ClientMessage<T extends ClientMessageType = ClientMessageType> = { [K in T]: z.input<(typeof ClientMessages)[K]> }[T];
export type ParsedClientMessage<T extends ClientMessageType> = z.output<(typeof ClientMessages)[T]>;

/* ---------- binary frames, both ways: byte 0 = channel, bytes 1..4 = tag (uint32 LE), rest = payload ---------- */
export const Channel = {
  /** browser -> server. 16 kHz mono float32 LE. tag = running frame number. */
  mic: 1,
  /** server -> browser. Mono float32 LE at SpeechItem.sampleRate. tag = SpeechItem.n */
  speech: 2,
  /** server -> browser. JPEG of what screen control sees. */
  screen: 3,
} as const;
export const packBinary = (channel: number, tag: number, data: Uint8Array): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(5 + data.byteLength);
  out[0] = channel; new DataView(out.buffer).setUint32(1, tag >>> 0, true); out.set(data, 5); return out;
};
export const unpackBinary = (buf: Uint8Array): { channel: number; tag: number; data: Uint8Array } | null =>
  buf.byteLength < 5 ? null : { channel: buf[0]!, tag: new DataView(buf.buffer, buf.byteOffset, 5).getUint32(1, true), data: buf.subarray(5) };

/** hands: the owner's hand signs are read from it. desk: the display on top of Windows shows its red sign, so it may stay on while the Jarvis window is behind another program. */
export type CameraState = { on: boolean; since?: number; hands?: boolean; desk?: boolean };
/* ---------- server -> browser. Also the server's own typed event bus. ---------- */
export type TurnStatus = 'thinking' | 'working' | 'waiting-for-ok' | 'writing';
export type ServerEvent =
  | { type: 'hello'; version: string; seq: number; safety: SafetyState; settings: Settings; health: Health[]; approvals: Approval[]; /** true when events were missed: refetch over HTTP */ stale: boolean }
  | { type: 'error'; message: string; replyTo?: string }
  | { type: 'notice'; level: 'info' | 'warn' | 'error'; text: string }
  // conversation
  | { type: 'chat.message'; message: StoredMessage; clientId?: string }
  | { type: 'turn.start'; conversationId: string; turnId: string; runId: string; source: 'typed' | 'voice' | 'schedule' }
  | { type: 'turn.status'; turnId: string; status: TurnStatus; note?: string }
  | { type: 'turn.text'; turnId: string; delta: string }
  | { type: 'turn.reasoning'; turnId: string; delta: string }
  | { type: 'turn.switched'; turnId: string; from: string; to: string; because: BrainError }
  | { type: 'turn.end'; turnId: string; conversationId: string; reason: 'done' | 'length' | 'refused' | 'aborted' | 'error' | 'max-steps' | 'budget'; error?: BrainError; messageId?: string; text?: string; usage?: Usage; providerId?: string; model?: string; firstTextMs?: number; totalMs?: number }
  /** The owner's words were answered without a model. */
  | { type: 'lane'; conversationId: string; text: string; result: FastResult }
  | { type: 'card'; conversationId?: string; card: Card }
  // actions
  | { type: 'tool.start'; runId: string; callId: string; name: string; title: string; preview: string; kind: ActionKind; risk: Risk; conversationId?: string; missionId?: string; agentId?: string }
  | { type: 'tool.progress'; callId: string; note: string }
  | { type: 'tool.end'; callId: string; runId: string; ok: boolean; ms: number; summary: string; undoable: boolean; refused?: string }
  | { type: 'approval.request'; approval: Approval }
  | { type: 'approval.resolved'; id: string; status: ApprovalStatus }
  | { type: 'safety'; state: SafetyState }
  | { type: 'stopped'; why: string }
  // parts
  | { type: 'memory.changed'; action: 'saved' | 'updated' | 'forgotten'; id: string; text?: string; /** 'corrections' = a lesson */ area?: MemoryArea; /** freshly learned: show "Saved" with Undo (POST /api/memory/:id/undo) */ fresh?: boolean }
  | { type: 'contacts.changed' }
  | { type: 'schedule.changed' }
  | { type: 'reminder'; jobId: string; slot: number; title: string; text: string; late: boolean }
  | { type: 'nudge'; id: string; level: 'badge' | 'card' | 'spoken'; text: string; topic: string }
  | { type: 'mission'; mission: Mission }
  | { type: 'agent'; agent: Agent }
  | { type: 'skill.changed'; name: string }
  /** Ideas, updates or versions of Jarvis's own code changed: read GET /api/improve again. */
  | { type: 'improve.changed' }
  /** Something was written into the journal: read GET /api/journal again. */
  | { type: 'journal.changed'; /** the owner deleted something: these sentences are in no line any more */ deleted?: 'all' | string[] }
  /** The list or a draft changed: read GET /api/protocols again. */
  | { type: 'protocols.changed' }
  /** One protocol at work: sent again with every step that starts or ends. */
  | { type: 'protocol.run'; run: ProtocolRun }
  /** A project of the workshop changed: read GET /api/workshop again. */
  | { type: 'workshop.changed'; id: string }
  | { type: 'voice.status'; status: VoiceStatus }
  | { type: 'voice.transcript'; transcript: Transcript }
  | { type: 'voice.speech'; item: SpeechItem }
  | { type: 'voice.hush' }
  /** Only to the page that is listening. */
  | ({ type: 'voice.turn' } & VoiceTurn)
  | { type: 'screen.status'; status: ScreenStatus }
  | { type: 'camera'; state: CameraState }
  /** A hand sign was understood, and what it did. */
  | { type: 'camera.sign'; text: string; ok: boolean; at: number }
  /** To the page that holds the camera. 'look': one picture to POST /api/camera/picture under this id. */
  | { type: 'camera.do'; do: 'on' | 'off' | 'look' | 'hands' | 'no-hands'; id: string; /** the page forgets an older one: events are told again after a lost line */ until: number }
  /** Where the next press or typing lands, in pixels of the whole desktop, for the glass display. */
  | { type: 'screen.target'; rect: [number, number, number, number]; what: string }
  /** To the program with the command bar. */
  | { type: 'overlay'; do: 'bar' | 'close' | /** the big window away or here */ 'small' | 'big' }
  /** Only to the glass display: its own Ctrl+Alt+Y and N may answer this question (empty: none), and: a yes came too early, scroll on. */
  | { type: 'overlay.keys'; id: string; digest: string }
  | { type: 'overlay.read'; id: string; digest: string }
  | { type: 'screen.action'; runId: string; text: string; ms: number; ok: boolean }
  | { type: 'auth'; signedIn: boolean; account?: string; plan?: string; note?: string; /** the sign-in ran out by itself, nobody signed out */ ended?: boolean }
  | { type: 'providers'; providers: ProviderInfo[] }
  | { type: 'brain.mode'; mode: BrainMode }
  | { type: 'usage'; providerId: string; model: string; usage: Usage; today: Usage }
  | { type: 'settings'; settings: Settings }
  | { type: 'health'; health: Health }
  | { type: 'telemetry'; t: Telemetry }
  /** Jarvis moves the UI: open a view, change theme, focus the composer. */
  | { type: 'ui'; do: 'open-view' | 'theme' | 'focus-composer' | /** value: conversation id */ 'open-conversation' | /** the microphone key of the command bar; value: conversation id, space, time */ 'talk'; value?: string };
export type ServerEventType = ServerEvent['type'];
export type EventOf<T extends ServerEventType> = Extract<ServerEvent, { type: T }>;
/** On the wire every event also carries a running number. */
export type Wire<T extends ServerEvent = ServerEvent> = T & { seq: number };

