/**
 * How parts call each other on the server. Provide with ctx.services.provide('memory', impl);
 * use with ctx.services.get('memory') (throws a clear error) or tryGet (undefined when that part is absent).
 */
import type { Block, BrainEvent, Effort, ProviderInfo, Tier, TurnInput, Usage } from './brain.ts';
import type { RunHandle } from './tools.ts';
import type { Memory, NewMemory, SaveResult, StoredMessage } from './memory.ts';
import type { MailService } from './mail.ts';
import type { Protocol } from './protocols.ts';
import type { Contact } from './contacts.ts';
import type { Job, NewJob } from './schedule.ts';
import type { GuidePlace, Mission, Skill, StartMission } from './swarm.ts';
import type { VoiceStatus } from './voice.ts';
import type { FastResult, ScreenStatus } from './screen.ts';

export type CompleteOptions = {
  system: string; input: string | Block[]; tier?: Tier; effort?: Effort;
  /** JSON Schema for the answer; `json` in the result is then parsed (not yet zod-checked). */
  schema?: object; maxTokens?: number; signal: AbortSignal; onText?(delta: string): void;
  /** Nobody asked for this right now. Refused until the owner turns background use on. */
  background?: boolean;
  /** Part of a mission: waits for a free place, and does not even try while the plan is used up. */
  helper?: boolean;
  /** false = nothing private in it, so any connected provider may see it. Left out = private. */
  private?: boolean;
  /** exactly the model of this tier, also when there are pictures to look at (otherwise the one for pictures takes them) */
  own?: boolean;
};
export type CompleteResult = { text: string; json?: unknown; usage: Usage; providerId: string; model: string };

/** BRAIN: server/brain */
export interface BrainService {
  /** The same path as typing a message. */
  send(o: { conversationId: string; text: string; source: 'typed' | 'voice' | 'schedule'; incognito?: boolean; images?: { mediaType: string; data: string }[] }): Promise<{ turnId: string }>;
  /** One model call, no tools. */
  complete(o: CompleteOptions): Promise<CompleteResult>;
  /** Full tool loop on a run made by the caller (agents, jobs, screen tasks). The caller calls run.finish(). */
  agent(o: Pick<TurnInput, 'instructions' | 'input' | 'context'> & { run: RunHandle; tier?: Tier; effort?: Effort; maxSteps?: number; maxTokens?: number; outputSchema?: object; tools?: (name: string) => boolean; /** it will read private things, so start on a provider that may see them */ private?: boolean; onEvent?(e: BrainEvent): void }): Promise<{ status: 'done' | 'failed' | 'stopped' | 'budget'; text: string; usage: Usage; error?: string }>;
  /** Raw stream of one step, for screen control that acts on each line as it arrives. */
  stream(o: Omit<CompleteOptions, 'onText'>): AsyncIterable<BrainEvent>;
  stop(conversationId: string): void;
  /** Web search by the model provider, in a separate call that holds ONLY the search words. null = no provider here can do it. The result is outside text. */
  webSearch(query: string, signal: AbortSignal): Promise<{ text: string; sources: { title: string; url: string }[] } | null>;
  /** Open the connection early (called when the owner starts speaking). */
  warm(): void;
}
/** BRAIN: server/auth */
export interface AuthService {
  status(): { signedIn: boolean; account?: string; plan?: string; note?: string };
  /** Server only. Never send it to the browser, a log or a tool. */
  accessToken(signal?: AbortSignal, /** the last one was refused */ force?: boolean): Promise<string>;
  /** The plan was refused or its limit is reached (plain English), or undefined when it works again. */
  trouble(text: string | undefined): void;
}
/** BRAIN: server/providers */
export interface ProvidersService {
  list(): ProviderInfo[];
  /** Is there any model that could answer now? */
  ready(): boolean;
  /** How many helpers can really work at the same time: settings.limits.agentsAtOnce, less when only local models are there. */
  together(): number;
  /** The owner pressed Continue: the next helper may knock again although the plan was used up. */
  tryAgain(): void;
}
/** TOOLS: server/contacts. The owner edits the list. A name is used only when exactly one person fits. */
export interface ContactsService {
  list(): Contact[];
  /** Everyone who fits this name. Empty when nobody does. */
  fit(said: string): Contact[];
  /** The one person who fits, or undefined when none or several do. */
  one(said: string): Contact | undefined;
  emails(): string[];
}
/** TOOLS: server/memory */
export interface MemoryService {
  /** Short text about the owner, always in the prompt. */
  profile(): string;
  recall(text: string, max?: number): Memory[];
  /** What the owner corrected earlier, newest first. Always in the prompt. */
  lessons?(): Memory[];
  save(m: NewMemory): SaveResult;
  forget(id: string): boolean;
  /** After a reply: look for facts in the owner's own message. Never throws. */
  learn(message: StoredMessage): void;
}
/** TOOLS: server/schedule */
export interface ScheduleService { list(): Job[]; create(j: NewJob): Job; cancel(id: string): boolean; }
/** SWARM: server/swarm */
export interface SwarmService { start(o: StartMission): Promise<Mission>; stop(id: string, agentId?: string): boolean; list(): Mission[]; get(id: string): Mission | undefined; }
/** SWARM: server/skills */
export interface SkillsService {
  /** Names and one-line descriptions of active skills, for the prompt. */
  summary(): { name: string; description: string }[];
  get(name: string): Skill | undefined; list(): Skill[];
  /** Ready-made packs with something switched on, one line each, for the prompt. */
  groups(): { id: string; about: string }[];
  /** Ready-made guides that fit these words of the owner, for the facts next to the message. Empty when none does. */
  hint(text: string): string;
  /** The one fitting guide as text for agents that cannot load one themselves. Empty when none fits. */
  guide(text: string, place: GuidePlace): string;
  /** "Which skills do you have", "turn off the security skills", understood without a model. Undefined = something else. */
  heard(text: string): { ok: boolean; say: string } | undefined;
  /** The owner named a skill ("use the code review skill on this folder"): the thinking part does that, not the quick screen planner. */
  near(text: string): boolean;
}
/** VOICE: server/voice */
export interface VoiceService { say(text: string, o?: { turnId?: string; interrupt?: boolean }): void; hush(): void; status(): VoiceStatus; }
/** SCREEN: server/screen */
export interface ScreenService { status(): ScreenStatus; stop(why: string): void; /** App in front, if known. For the prompt context. */ front(): { app: string; title: string } | undefined; }
/** SCREEN: server/fastlane. Tried before the model for every message. */
export interface FastLaneService {
  /** Must answer { handled:false } within a few ms when it does not recognise the words. Uses its own RunHandle for actions. */
  tryHandle(o: { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal }): Promise<FastResult>;
  /** Words so far while the owner is still speaking: prepare, never act. */
  preview?(partial: string): void;
  /** Is this a complete order that a rule knows? 'now': it only brings something to the front, so the voice may begin at the first short quiet. 'soon': the voice waits for a full second of quiet, and no longer than that when the melody sounds as if more were coming. */
  whole?(text: string): 'now' | 'soon' | undefined;
  /** An order that comes while another one of this chat is still at work on the screen. 'now': it needs neither mouse nor window and runs beside it. 'after': it is done when the other one is through. Undefined: it takes the place of the other one, as "stop", "no" and a question do. */
  goesOn?(text: string, conversationId: string): 'now' | 'after' | undefined;
  /** Is an order of this chat at work on the screen now? */
  atWork?(conversationId: string): boolean;
}
/** server/improve: Jarvis's own code and its versions */
export interface ImproveService {
  /** "Go back to yesterday's version", understood without a model. Undefined = these words are about something else. */
  heard(text: string): { ok: boolean; say: string } | undefined;
}
/** server/protocols: one sentence starts many things. Asked before the fast lane, and only with the owner's own typed or spoken words. */
export interface ProtocolsService { tryHandle(o: { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal }): Promise<FastResult>; list(): Protocol[]; }
/** server/workshop: projects Jarvis builds */
export interface WorkshopService {
  /** "Build me a website for my shop", "ask the council whether ...": started without a model. Undefined = about something else, or not clear enough. */
  heard(o: { text: string; conversationId: string }): Promise<{ ok: boolean; say: string } | undefined>;
  /** Words about building something, or about the project of this chat: the thinking part answers them, not the quick screen planner. */
  near(text: string, conversationId: string): boolean;
}
/** server/poster: posters painted in the real Microsoft Paint */
export interface PosterService {
  /** "Make a doomsday poster in Paint", understood without a model, and done before it answers. Undefined = about something else. */
  heard(o: { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal }): Promise<{ ok: boolean; say: string; /** why not, for the journal */ why?: 'refused' | 'stopped' | 'no' } | undefined>;
}
/** server/overlay: the command bar and the glass display on top of Windows */
export interface OverlayService {
  /** "Open the command bar", "turn off the glass display", understood without a model. Undefined = something else. */
  heard(text: string): { ok: boolean; say: string } | undefined;
  /** The owner is typing into the command bar right now, so keys of ours would land there. */
  readonly typing: boolean;
  /** Shows "Camera on" on top of every program, as long as it is on. */ readonly eyes: boolean;
  /** Called when that begins or ends. */ onEyes(fn: () => void): void;
}
/** server/journal: what was asked and how it went */
export interface JournalService {
  /** "Show me the journal", "what went wrong today", understood without a model. Undefined = something else. */
  heard(text: string): { ok: boolean; say: string } | undefined;
  /** Words the microphone understood that were meant for Jarvis, just before they are sent. */
  spoken(s: { text: string; ms: number; engine: string }): void;
  /** The owner deletes this chat: its lines, the ideas from them and later reports go too. */
  forget(conversationId: string): void;
}
/** server/media: pictures and videos from the internet */
export interface MediaService {
  /** "Download 3 pictures of a burning sky", "open them" right after it: done without a model. Undefined = about something else. */
  heard(o: { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal }): Promise<{ ok: boolean; say: string; /** why not, for the journal */ why?: 'refused' | 'stopped' } | undefined>;
}
/** One picture from the camera, base64: for the model, and without loss for tracing. */
export type Sight = { jpeg: string; png: string; w: number; h: number };
/** server/camera: what stands in front of the laptop */
export interface CameraService {
  readonly on: boolean; /** The last picture, for ten minutes, in memory only. */ readonly last: Sight | undefined;
  /** "Camera on", "camera off". Undefined = about something else. */
  heard(o: { text: string; signal: AbortSignal }): Promise<{ ok: boolean; say: string } | undefined>;
  /** A picture when the owner's words cannot be answered without one, or why there is none. Undefined = the words need no camera. */
  glance(text: string, signal: AbortSignal): Promise<Sight | { why: string } | undefined>;
}
/** server/video: editing and making videos */
export interface VideoService {
  /** Would these words be an order for a video? "Make my latest video square" may go on with "and take the pauses out", so the voice waits for the normal end of the sentence. */
  knows(text: string): boolean;
  /** "Cut the first 5 seconds of my latest video", understood without a model, and done before it answers. Undefined = about something else, or not clear enough. */
  heard(o: { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal }): Promise<{ ok: boolean; say: string; /** why not, for the journal */ why?: 'refused' | 'stopped' | 'no' } | undefined>;
}
export interface Services {
  brain: BrainService; auth: AuthService; providers: ProvidersService; memory: MemoryService; schedule: ScheduleService;
  swarm: SwarmService; skills: SkillsService; voice: VoiceService; screen: ScreenService; fastlane: FastLaneService; improve: ImproveService; mail: MailService; protocols: ProtocolsService; workshop: WorkshopService; overlay: OverlayService; camera: CameraService; contacts: ContactsService; journal: JournalService; media: MediaService; poster: PosterService; video: VideoService;
}
