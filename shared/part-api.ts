/**
 * HTTP routes the PAGE calls on each part (UI wrote this list; the owning part implements it with ctx.http.route).
 * If a route is missing, the page hides that feature or says that the part is not there, so nothing breaks.
 * If you already made a route with another shape, keep yours and change the line here: the page follows this file.
 * `body` and `reply` are types only. All routes need the owner's session, like every /api route.
 */
import type { BrainMode, ProviderInfo, ProviderKind, ProviderModels, Usage } from './brain.ts';
import type { ImproveQuestion, ImproveStatus } from './improve.ts';
import type { JournalFilter, JournalNumbers, JournalReport, JournalRow } from './journal.ts';
import type { MailAccountInfo, NewMailAccount } from './mail.ts';
import type { Contact, ContactDraft, ContactSave } from './contacts.ts';
import type { Conversation, Memory, MemoryArea, StoredMessage } from './memory.ts';
import type { Job, JobRun, NewJob } from './schedule.ts';
import type { OverlayStatus } from './overlay.ts';
import type { Protocol, ProtocolDraft, ProtocolRun, ProtocolTry } from './protocols.ts';
import type { ScreenStatus } from './screen.ts';
import type { Mission, Skill, SkillPack, SkillState } from './swarm.ts';
import type { VoiceStatus } from './voice.ts';
import type { Project, ProjectChange, ProjectDetail } from './workshop.ts';

export type AuthStatus = { signedIn: boolean; account?: string; plan?: string; note?: string; /** a sign-in window is open and we wait for it */ pending?: boolean };
/** `key` only ever goes from the page to the server. */
export type ProviderDraft = { label: string; kind: ProviderKind; baseUrl?: string; key?: string; models?: ProviderModels; enabled?: boolean; order?: number };
export type ProviderTest = { ok: boolean; /** plain English */ message: string; ms?: number; models?: string[]; /** one line per check */ steps?: { step: 'list' | 'chat' | 'tools' | 'vision'; ok: boolean; ms: number; detail: string }[] };
export type VoiceChoice = { id: string; label: string; ready: boolean; /** download size of its files */ mb?: number; licence?: string };
/** An OpenAI-compatible audio address the owner set. The key itself never comes back. */
export type VoiceRemote = { baseURL: string; model: string; voice?: string; hasKey: boolean };
export type VoiceInfo = { status: VoiceStatus; voices: VoiceChoice[]; /** speech-to-text choices for settings.voice.sttModel; '' = automatic */ hearing: VoiceChoice[]; using: { stt: string; tts: string } | null; /** still to download before voice works, and later for the better voice */ needMb: number; laterMb: number; micId: string; wakeWord: boolean; remote: { stt: VoiceRemote | null; tts: VoiceRemote | null } };
export type McpServerInfo = { id: string; name: string; url?: string; command?: string; enabled: boolean; state: 'ready' | 'off' | 'error' | 'connecting'; note?: string; tools: number };

export type PartApi = {
  // BRAIN
  'GET /api/auth': { reply: AuthStatus };
  /** Starts the official sign-in. The page opens `url` in a new tab; the `auth` event says when it is done. */
  'POST /api/auth/login': { /** another = connect a different account */ body?: { another?: boolean }; reply: { url: string } };
  'POST /api/auth/cancel': { reply: { ok: boolean } };
  'POST /api/auth/logout': { reply: { ok: boolean } };
  'GET /api/providers': { reply: ProviderInfo[] };
  'POST /api/providers': { body: ProviderDraft; reply: ProviderInfo };
  'PATCH /api/providers/:id': { body: Partial<ProviderDraft>; reply: ProviderInfo };
  'DELETE /api/providers/:id': { reply: { ok: boolean } };
  /** One small real request to a saved provider: is it reachable, is the key good, which models are there. */
  'POST /api/providers/:id/test': { reply: ProviderTest };
  /** How Jarvis talks. `red` cannot be chosen here: it follows the safety mode `auto`. Changes arrive as `brain.mode` events. */
  'GET /api/brain/mode': { reply: { mode: BrainMode; modes: { id: BrainMode; label: string; about: string }[] } };
  'POST /api/brain/mode': { body: { mode: Exclude<BrainMode, 'red'> }; reply: { mode: BrainMode } };
  'GET /api/usage': { reply: { providerId: string; model: string; today: Usage }[] };
  'GET /api/conversations': { /** ?q= full-text search */ reply: Conversation[] };
  'GET /api/conversations/:id/messages': { /** oldest first */ reply: StoredMessage[] };
  'PATCH /api/conversations/:id': { body: { title: string }; reply: { ok: boolean } };
  'DELETE /api/conversations/:id': { reply: { ok: boolean } };
  // TOOLS
  'GET /api/files/find': { /** ?name= words in the file name; ?folder= one allowed folder */ reply: { files: { path: string; size: string; changed: string }[]; found: number; how: 'windows' | 'index' | 'walk'; ms: number; note?: string } };
  'GET /api/files/tidy': { /** look only: what a Downloads tidy would move. Nothing is moved. */ reply: { folder: string; moves: { from: string; to: string; group: string }[]; left: string[]; note: string } };
  'GET /api/contacts': { /** ?q= people who fit this name */ reply: Contact[] };
  'POST /api/contacts': { body: ContactDraft; reply: ContactSave };
  'PATCH /api/contacts/:id': { body: ContactDraft; reply: ContactSave };
  'DELETE /api/contacts/:id': { reply: { ok: boolean } };
  'GET /api/memory': { /** ?q= */ reply: Memory[] };
  'POST /api/memory': { body: { text: string; area: MemoryArea; pinned?: boolean }; reply: { ok: boolean; id?: string; why?: string } };
  'PATCH /api/memory/:id': { body: { text?: string; area?: MemoryArea; pinned?: boolean }; reply: { ok: boolean; why?: string } };
  'DELETE /api/memory/:id': { reply: { ok: boolean } };
  'GET /api/jobs': { reply: { jobs: Job[]; /** newest first */ runs: JobRun[] } };
  'POST /api/jobs': { body: NewJob; reply: Job };
  /** Plain words: "tomorrow at 9", "every weekday 8:30". Nothing is saved. */
  'POST /api/jobs/when': { body: { text: string }; reply: { ok: boolean; when?: Job['when']; nextAt?: number; why?: string } };
  'PATCH /api/jobs/:id': { body: Partial<Pick<Job, 'title' | 'text' | 'when' | 'enabled'>>; reply: { ok: boolean } };
  'DELETE /api/jobs/:id': { reply: { ok: boolean } };
  'GET /api/protocols': { reply: { protocols: Protocol[]; drafts: ProtocolDraft[]; /** newest first */ runs: ProtocolRun[] } };
  /** A whole sentence ("when I say work mode, open Chrome and Spotify"), or `of` and the changed lines of one. Makes a draft. Nothing is saved. */
  'POST /api/protocols/draft': { body: { words: string } | { of?: string; name: string; phrases: string[]; steps: string[]; starts: string[] }; reply: { draft?: ProtocolDraft; why?: string } };
  'POST /api/protocols/draft/:id': { body: { save: boolean }; reply: { ok: boolean; id?: string } };
  'PATCH /api/protocols/:id': { body: { on: boolean }; reply: { ok: boolean; notes: string[] } };
  'DELETE /api/protocols/:id': { reply: { ok: boolean } };
  'POST /api/protocols/:id/run': { reply: { ok: boolean; why?: string } };
  /** Looks what would happen. Does nothing. */
  'POST /api/protocols/:id/try': { reply: ProtocolTry };
  'POST /api/protocols/stop': { reply: { ok: boolean } };
  'GET /api/mcp': { reply: McpServerInfo[] };
  /** One server, or the usual {"mcpServers": {...}} text in `json`. Nothing starts yet. */
  'POST /api/mcp': { body: { json: string } | { name: string; command?: string; args?: string[]; cwd?: string; env?: Record<string, string>; url?: string; headers?: Record<string, string> }; reply: { ids: string[] } };
  /** Shows an approval card with the full command or address, then starts it. */
  'POST /api/mcp/:id/start': { reply: { ok: boolean } };
  'POST /api/mcp/:id/stop': { reply: { ok: boolean } };
  'DELETE /api/mcp/:id': { reply: { ok: boolean } };
  'GET /api/mcp/:id/tools': { reply: { name: string; risk: number; enabled: boolean; /** what the tool says about itself now, when that is not what the owner accepted */ changed?: { description: string; hash: string } }[] };
  /** accept: the owner looked at a changed tool; it comes back as a new one that asks. Send the `hash` that was shown: then a tool that changed once more stays off. */
  'PATCH /api/mcp/:id/tools/:name': { body: { risk?: 0 | 1 | 2 | 3; enabled?: boolean; accept?: boolean | string }; reply: { ok: boolean } };
  /** Brings back what was just deleted. Works for ten minutes. */
  'POST /api/memory/:id/restore': { reply: { ok: boolean } };
  /** Undo of a fresh save: takes it away again and brings back what it replaced. */
  'POST /api/memory/:id/undo': { reply: { ok: boolean } };
  'GET /api/memory/:id/why': { reply: { ok: boolean; quote?: string; byHand?: boolean; said?: number; message?: string; older?: { text: string; t: number }[] } };
  'GET /api/memory-state': { reply: { paused: boolean } };
  'PUT /api/memory-state': { body: { paused: boolean }; reply: { paused: boolean } };
  'POST /api/memory-wipe': { body: { sure: true }; reply: { ok: boolean; n: number } };
  'GET /api/notes': { /** ?q= */ reply: { id: string; title: string; text: string; created: number; updated: number }[] };
  'POST /api/notes': { body: { title: string; text: string }; reply: { id: string; title: string; text: string; created: number; updated: number } };
  'PATCH /api/notes/:id': { body: { title?: string; text?: string }; reply: { id: string; title: string; text: string; created: number; updated: number } };
  'DELETE /api/notes/:id': { reply: { ok: boolean } };
  'POST /api/notes/:id/restore': { reply: { ok: boolean } };
  /** Read-only calendars by their private ICS link. The link is stored like a key and never comes back. */
  'GET /api/calendars': { reply: { id: string; name: string; host: string }[] };
  'POST /api/calendars': { body: { name: string; url: string }; reply: { id: string; name: string; host: string } };
  'DELETE /api/calendars/:id': { reply: { ok: boolean } };
  // MAIL: the password only ever goes from the page to the server.
  'GET /api/mail/accounts': { reply: MailAccountInfo[] };
  /** Signs in to both servers first; nothing is saved when that fails. */
  'POST /api/mail/accounts': { body: NewMailAccount; reply: MailAccountInfo };
  'POST /api/mail/accounts/:id/test': { reply: { ok: boolean; message: string } };
  'DELETE /api/mail/accounts/:id': { reply: { ok: boolean } };
  'GET /api/home': { reply: { connected: boolean; url?: string } };
  'POST /api/home': { body: { url: string; token: string }; reply: { ok: boolean } };
  'DELETE /api/home': { reply: { ok: boolean } };
  /** Optional Brave Search key. An empty key removes it. */
  'GET /api/search-key': { reply: { saved: boolean } };
  'PUT /api/search-key': { body: { key: string }; reply: { ok: boolean } };
  'GET /api/nudges': { reply: { id: string; topic: string; level: string; text: string; status: string; created: number }[] };
  'POST /api/nudges/:id': { body: { answer: 'seen' | 'less' | 'never' }; reply: { ok: boolean } };
  // SWARM
  'GET /api/missions': { /** newest first */ reply: Mission[] };
  'DELETE /api/missions/:id': { reply: { ok: boolean } };
  /** One mission with its agents and report (`answer`, Markdown without raw HTML or outside pictures). */
  'GET /api/missions/:id': { reply: Mission };
  /** For state 'needs-owner' (closed while running, usage limit). When `mission.unsure` is set, ask the owner and send skip or again. */
  'POST /api/missions/:id/resume': { body: { unsure?: 'skip' | 'again' }; reply: Mission };
  /** Per name the newest version, plus the active one when that is older: use name + version as key. */
  'GET /api/skills': { reply: Skill[] };
  /** Guides that ship with Jarvis, by pack. */
  'GET /api/skill-packs': { reply: SkillPack[] };
  /** The whole text of one, with its parts. */
  'GET /api/skill-packs/:name': { reply: { body: string; parts: { name: string; about: string; text: string }[] } };
  /** name: a pack or one guide */
  'PATCH /api/skill-packs/:name': { body: { on: boolean }; reply: { ok: boolean } };
  /** All versions of one skill, newest first. */
  'GET /api/skills/:name': { reply: Skill[] };
  /** Jarvis writes and tests a skill (can take a minute). ok: false = saved as a draft that failed its tests. Not switched on. */
  'POST /api/skills/make': { body: { request: string }; reply: { skill: Skill; ok: boolean; problems: string[] } };
  /** The owner's own text, a new version of a skill, or a pasted one. Tested, not switched on. */
  'POST /api/skills': { body: Pick<Skill, 'name' | 'kind' | 'description' | 'tests'> & { body: string; tools?: string[]; params?: Record<string, string> }; reply: { skill: Skill; ok: boolean; problems: string[] } };
  'PATCH /api/skills/:name': { body: { state: Extract<SkillState, 'active' | 'off'>; /** the version the owner looked at */ sha: string }; reply: { ok: boolean; why?: string } };
  'DELETE /api/skills/:name': { reply: { ok: boolean } };
  // IMPROVE
  'GET /api/improve': { reply: ImproveStatus };
  /** The change itself: what the question shows, with old and new text of every file. */
  'GET /api/improve/updates/:id': { reply: ImproveQuestion };
  /** Start an update from an idea, or from the owner's own words. */
  'POST /api/improve/updates': { body: { idea: string } | { words: string }; reply: { id: string } };
  /** ask = show the question. go = continue. again = start over on the version in use. */
  'POST /api/improve/updates/:id': { body: { do: 'ask' | 'go' | 'stop' | 'drop' | 'again' | 'restart' }; reply: { ok: boolean; why?: string } };
  'POST /api/improve/ideas/:id': { body: { do: 'drop' | 'skill' }; reply: { ok: boolean; /** the owner's own sentence, for the skill */ words?: string } };
  'POST /api/improve/review': { reply: { found: number } };
  /** 0 = the original: the owner's own download. */
  'POST /api/improve/version': { body: { n: number }; reply: { ok: boolean; say: string } };
  'POST /api/improve/seen': { reply: { ok: boolean } };
  // JOURNAL
  /** Newest first. query: q, only, before (time of the last row shown), last (its id), limit. */
  'GET /api/journal': { reply: JournalRow[] };
  'GET /api/journal/numbers': { reply: JournalNumbers };
  'POST /api/journal/delete': { body: { id: string } | { day: string } | { all: true }; reply: { deleted: number; /** report files that went with them, because they were written later */ reports: number } };
  /** Writes a report into the data folder and gives its text back. Nothing is sent. */
  'POST /api/journal/report': { body: { plain?: boolean }; reply: JournalReport };
  'GET /api/journal/reports': { reply: Omit<JournalReport, 'text'>[] };
  'DELETE /api/journal/reports/:name': { reply: { ok: boolean } };
  // VOICE
  'GET /api/voice': { reply: VoiceInfo };
  /** Replies with a WAV file. Only for voices whose engine is loaded. */
  'POST /api/voice/sample': { body: { voice: string }; reply: Blob };
  /** null removes one; a missing key keeps the saved one when the address stays the same. */
  'PUT /api/voice/remote': { body: { stt?: { baseURL: string; model: string; key?: string } | null; tts?: { baseURL: string; model: string; voice?: string; key?: string } | null }; reply: { ok: boolean } };
  /** Fetches the voice files. Progress comes as voice.status events. */
  'POST /api/voice/download': { reply: { ok: boolean; why?: string } };
  // SCREEN
  /** The command bar and the glass display on top of Windows. */
  'GET /api/overlay': { reply: OverlayStatus };
  /** Shows the command bar now. */
  'POST /api/overlay/show': { reply: { ok: boolean; why?: string } };
  'GET /api/screen': { reply: ScreenStatus };
  /** Buttons the owner chose to trust, buttons Jarvis asked about lately (only those can be trusted), and real step times of the last 7 days. */
  'GET /api/screen/controls': { reply: { trusted: { key: string; label: string; created: number; last_used: number | null }[]; trustable: { key: string; label: string }[]; timings: { command: string; lane: string; n: number; p50: number; p95: number }[] } };
  'POST /api/screen/trust': { body: { key: string }; reply: { ok: boolean } };
  'POST /api/screen/distrust': { body: { key: string }; reply: { ok: boolean } };
  /** Services with a web version, and whether the owner wants the program or the web version. auto: the program when it is installed. */
  'GET /api/pick': { reply: { way: 'off' | 'words' | 'jev' | 'local'; port: number; answers: boolean; resting: boolean; asked: number; picked: number; slow: number; lastMs?: number; medianMs?: number } };
  'GET /api/web-versions': { reply: { sites: { id: string; name: string; how: 'auto' | 'app' | 'web'; installed: boolean }[] } };
  'GET /api/own-names': { reply: { names: { key: string; name: string; what: string }[] } };
  'PUT /api/own-names': { body: { name: string; what: string }; reply: { ok: boolean; why?: string } };
  'DELETE /api/own-names/:key': { reply: { ok: boolean } };
  'PUT /api/web-versions': { body: { id: string; how: 'auto' | 'app' | 'web' }; reply: { ok: boolean } };
  /** Shortcuts learned from finished screen jobs. */
  'GET /api/macros': { reply: { macros: { name: string; phrase: string; lines: string[]; uses: number; paused: boolean }[] } };
  'DELETE /api/macros/:name': { params: { name: string }; reply: { ok: boolean } };
  // SWARM: the council, as a mission
  'POST /api/council': { body: { question: string }; reply: Mission };
  // WORKSHOP
  'GET /api/workshop': { reply: Project[] };
  'GET /api/workshop/:id': { reply: ProjectDetail };
  'POST /api/workshop': { body: { words: string } | { /** full path of a folder that is there already */ folder: string }; reply: { id: string } };
  /** Go on with a project: the owner's words. */
  'POST /api/workshop/:id/change': { body: { words: string }; reply: { ok: boolean } };
  /** open: the page in the browser, or the folder. show: its folder. stop: the work, or a program that runs. go: go on where it stopped. */
  'POST /api/workshop/:id': { body: { do: 'open' | 'show' | 'stop' | 'go' | 'forget' }; reply: { ok: boolean; why?: string; url?: string } };
  /** Starts a program for real. `folder`: the folder of the owner it may work in. */
  'POST /api/workshop/:id/start': { body: { args: string; folder?: string }; reply: { ok: boolean } };
  'POST /api/workshop/:id/back': { body: { version: number }; reply: { ok: boolean; say: string } };
  /** What one round changed. */
  'GET /api/workshop/:id/changes/:version': { reply: { changes: ProjectChange[] } };
  'GET /api/workshop/:id/file': { /** ?path= */ reply: { text: string } };
};
