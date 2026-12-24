/**
 * Jarvis: shared contracts, version 1. Copy to `shared/contracts.ts` and freeze.
 * Used by the server (Node 22.18+ runs this file directly) and by the web page.
 * Rules: no imports; erasable TypeScript only (no enum, namespace or parameter properties).
 * Times are epoch milliseconds. Ids are `crypto.randomUUID()` strings unless stated.
 * Nothing here may ever carry a secret. Keys and tokens live only in the Vault.
 */
export const CONTRACT_VERSION = 1;

export type Id = string;
export type Ms = number;
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
/** JSON Schema (draft 2020-12), the form sent to a model. */
export type JsonSchema = { [k: string]: unknown };

// ───────────────────────── 1. Safety: consequences, modes, policy ─────────────────────────

/** What happens in the world if this runs. Written by the tool author, never by the model. */
export type Consequence =
  | 'look'       // reads only
  | 'arrange'    // windows, volume, media, timers, drafts, opening apps or plain addresses
  | 'change'     // changes something on this computer; `undo` must work
  | 'send'       // leaves this computer towards a person or a site
  | 'pay'
  | 'destroy'    // cannot be undone, or touches more than 20 items
  | 'run'        // shell command, install, starting an unknown program
  | 'security'   // locks, security settings, permissions
  | 'forbidden'; // never, in any mode

/** Shown in the UI and the log. Derived from the consequence, never set by hand. */
export type Risk = 0 | 1 | 2 | 3 | 4;
export type Mode = 'ask' | 'auto';
/** 'unless-named': go only if the owner named this exact recipient in the current request. */
export type Rule = 'go' | 'ask' | 'unless-named' | 'never';

export interface PolicyRow { risk: Risk; ask: Rule; auto: Rule; /** may a spoken yes approve it (owner setting, off by default) */ voiceYes: boolean; /** may the owner say "always allow here" */ grant: boolean }
export const POLICY: Readonly<Record<Consequence, PolicyRow>> = {
  look:      { risk: 0, ask: 'go',    auto: 'go',           voiceYes: false, grant: false },
  arrange:   { risk: 1, ask: 'go',    auto: 'go',           voiceYes: false, grant: false },
  change:    { risk: 2, ask: 'ask',   auto: 'go',           voiceYes: true,  grant: true  },
  send:      { risk: 2, ask: 'ask',   auto: 'unless-named', voiceYes: false, grant: false },
  pay:       { risk: 3, ask: 'ask',   auto: 'ask',          voiceYes: false, grant: false },
  destroy:   { risk: 3, ask: 'ask',   auto: 'ask',          voiceYes: false, grant: false },
  run:       { risk: 3, ask: 'ask',   auto: 'ask',          voiceYes: false, grant: false },
  security:  { risk: 3, ask: 'ask',   auto: 'ask',          voiceYes: false, grant: false },
  forbidden: { risk: 4, ask: 'never', auto: 'never',        voiceYes: false, grant: false },
};

/** How data moves through a tool. Labels are set BEFORE the tool runs, so an error cannot skip them. */
export interface Flow {
  readsPrivate?: boolean;     // files, memory search, clipboard, screen
  returnsUntrusted?: boolean; // web pages, search results, downloads, screen text, calendars
  egress?: boolean;           // its arguments leave this computer
  persists?: boolean;         // it saves something that is used later (memory, schedules, protocols)
}
/** Belong to the chat, are saved in `chats`, and are never removed while the chat lives. */
export interface Labels { untrusted: boolean; private: boolean; /** addresses seen word for word */ urls: string[] }

/** Counted only while a run is working: the clock stops while an approval is open. */
export const LIMITS = {
  chat:    { steps: 25, tokens: 200_000, ms: 300_000 },
  worker:  { steps: 40, tokens: 60_000, ms: 600_000 },
  mission: { tokens: 200_000, toolCalls: 60, ms: 1_200_000, workersDefault: 4, workersMax: 6, hardCap: 8, depth: 1 },
  approvalMs: 600_000, approvalScreenMs: 120_000, approvalUnattendedMs: 43_200_000,
  grantDays: 30, undoDays: 30, ticketMs: 60_000, modelSilenceMs: 45_000,
  toolResultChars: 32_000, wsMessageBytes: 1_048_576, uploadBytes: 10_485_760, bulkItems: 20,
} as const;

export type Decision = { verdict: 'go' | 'ask' | 'deny'; consequence: Consequence; risk: Risk; reason: string };

// ───────────────────────── 2. Messages and model steps ─────────────────────────

export type TextBlock = { type: 'text'; text: string };
export type ImageBlock = { type: 'image'; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; /** base64 */ data: string };
export type Block = TextBlock | ImageBlock;

/** Only 'owner' text is the owner's words. 'pasted' and 'outside' are data. */
export type Origin = 'owner' | 'pasted' | 'assistant' | 'tool' | 'outside' | 'system';
export type Effort = 'none' | 'low' | 'medium' | 'high';

export interface ToolCall { id: string; name: string; args: Json }
/** One entry of history in Jarvis's own form. `native` is replayed only to the brain that wrote it. */
export type Turn =
  | { role: 'owner'; blocks: Block[]; /** text pasted by the owner: data, not instructions */ pasted?: string[] }
  | { role: 'assistant'; text: string; calls: ToolCall[]; brainId: string; native?: Json; interrupted?: boolean }
  | { role: 'tool'; callId: string; name: string; result: ToolResult }
  | { role: 'note'; /** facts added by our code: time, memories, active window */ text: string };

export interface ToolSpec { name: string; description: string; parameters: JsonSchema }
export type Role = 'chat' | 'fast' | 'vision' | 'worker';
export type Purpose = 'interactive' | 'background';

export interface StepRequest {
  role: Role; purpose: Purpose; runId: Id;
  instructions: string; history: Turn[]; tools: ToolSpec[];
  effort?: Effort; signal: AbortSignal;
}
export type BrainErrorKind =
  | 'sign-in-needed' | 'no-consent' | 'no-brain' | 'auth' | 'quota' | 'rate-limit' | 'plan-limit' | 'plan-unavailable'
  | 'overloaded' | 'context-too-long' | 'model-not-found' | 'unsupported' | 'no-streaming' | 'network'
  | 'blocked-address' | 'bad-request' | 'aborted' | 'unknown';
export interface BrainError { kind: BrainErrorKind; /** plain sentence for the owner, scrubbed of keys */ message: string; status?: number; retryAfterMs?: number; brainId: string }
export type StepEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'switched'; from: string; to: string; because: BrainError }
  | { type: 'end'; reason: 'done' | 'calls' | 'length' | 'refused' | 'error' | 'aborted'; brainId: string; model: string;
      calls: ToolCall[]; native?: Json; usage: { input: number; output: number; estimated: boolean }; error?: BrainError };

// ───────────────────────── 3. Brain service (providers, sign-in) ─────────────────────────

export type Dialect = 'chatgpt-plan' | 'openai-responses' | 'openai-chat' | 'anthropic' | 'google' | 'openrouter' | 'xai' | 'deepseek';
export type NetClass = 'public' | 'loopback' | 'lan';
export interface ProviderInfo {
  id: string; label: string; dialect: Dialect; baseURL: string; net: NetClass;
  hasKey: boolean; keyLast4?: string; enabled: boolean;
  state: 'ready' | 'signed-out' | 'limit' | 'unreachable' | 'untested' | 'error'; stateText: string;
}
export interface ProviderDraft { id?: string; label: string; dialect: Exclude<Dialect, 'chatgpt-plan'>; baseURL: string; /** sent once, never returned */ key?: string; /** owner ticked "this is a device on my network" */ lanOk?: boolean }
export interface ModelInfo { id: string; label: string; context?: number; maxOutput?: number; vision?: boolean; tools?: boolean; efforts?: Effort[]; source: 'api' | 'manual' }
export type RoleMap = Record<Role, { provider: string; model: string; effort?: Effort }[]>; // first is primary, rest are fallbacks
export type TestStep = { step: 'connect' | 'chat' | 'tools' | 'vision'; ok: boolean; ms: number; detail: string };
export interface PlanStatus {
  state: 'signed-out' | 'waiting' | 'signed-in' | 'not-eligible' | 'limit' | 'unavailable';
  email?: string; backgroundConsent: boolean; usageUrl: 'https://chatgpt.com/settings/usage';
}
export interface BrainService extends Lifecycle {
  /** One model step. Never runs tools, never retries after text or calls were shown. The iterator never throws: errors arrive as `end`. */
  step(r: StepRequest): AsyncIterable<StepEvent>;
  caps(role: Role): { vision: boolean; tools: boolean; context: number; brainId: string; model: string } | null;
  /** Parallel requests allowed now: plan 4, paid key 4, local 1; halved after a rate limit. */
  slots(role: Role): number;
  /** Hosted search in a separate request holding only `words`. Null when the plan is not usable. */
  planSearch(words: string, signal: AbortSignal): Promise<SearchHit[] | null>;
  plan: { status(): PlanStatus; signIn(): Promise<{ url: string }>; signOut(): Promise<void>; useAnotherAccount(): Promise<{ url: string }> };
  providers: { list(): ProviderInfo[]; save(d: ProviderDraft): Promise<ProviderInfo>; remove(id: string): Promise<void>; models(id: string): Promise<ModelInfo[]>; test(id: string, model: string, vision: boolean): AsyncIterable<TestStep> };
}

// ───────────────────────── 4. Tools ─────────────────────────

/** Satisfied by any zod 4 schema. */
export interface Schema<T> { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } } }
/** What the approval card shows. Built by code from the arguments, never by the model. */
export interface Preview { title: string; /** complete command, path, recipient or address; never shortened */ what: string; effect: string; content?: string; undoable: boolean }
export interface ToolCtx {
  signal: AbortSignal; runId: Id; chatId: Id; ownerWords: string;
  /** short live status for the HUD line, such as "Reading 3 of 8" */ progress(text: string): void;
  /** register every child process so Stop can kill its whole tree */ track(pid: number): void;
}
export type ToolResult =
  | { ok: true; data: Json; images?: ImageBlock[]; /** set by the kernel when the result was cut */ artifactId?: Id; untrusted?: boolean; undoId?: Id }
  | { ok: false; error: string; code: 'bad-args' | 'refused' | 'denied' | 'stopped' | 'timeout' | 'unavailable' | 'failed'; untrusted?: boolean };
export interface ToolOutput { data: Json; images?: ImageBlock[]; /** what `undo` needs; required when the consequence is 'change' */ undo?: Json; /** labels the tool learned while running, for example "this file was downloaded" */ flow?: Flow }

export interface Tool<A = never> {
  name: string;                                   // [a-z][a-z0-9_]{1,40}
  description: string; input: Schema<A>; parameters: JsonSchema;
  consequence: Consequence | ((a: A) => Consequence);
  flow: Flow;
  /** always sent to the model; others are found with `find_tools` */ core?: boolean;
  /** reads that may run together */ parallel?: boolean;
  timeoutMs?: number;                             // default 60 000
  /** folder, site or contact an "always allow here" covers, such as "folder:C:\\Users\\me\\Notes" */ scope?(a: A): string | null;
  /** exact recipients or hosts, checked against the owner's words */ recipients?(a: A): string[];
  /** text that would leave this computer, checked for private data */ outgoing?(a: A): string;
  available?(): Promise<true | string>;           // a string is the reason shown in Diagnostics
  preview(a: A): Preview;
  run(a: A, ctx: ToolCtx): Promise<ToolOutput>;
  undo?(data: Json): Promise<void>;
}
/** Keeps argument types inside one tool and hides them outside. */
export type AnyTool = Tool<never>;
export function defineTool<A>(t: Tool<A>): AnyTool { return t as unknown as AnyTool; }
export interface ToolInfo { name: string; description: string; core: boolean; risk: Risk | 'depends'; available: true | string }

/** Tools of version 1 and the module that owns each. Names are final. */
export const TOOLS = {
  core: ['find_tools', 'ask_owner', 'read_artifact', 'undo_last'],
  mind: ['remember', 'forget', 'memory_search', 'history_search', 'schedule', 'list_schedules', 'update_schedule', 'cancel_schedule', 'create_watcher', 'start_mission', 'mission_status', 'stop_mission', 'save_protocol', 'run_protocol', 'briefing'],
  abilities: ['web_search', 'read_page', 'weather', 'news', 'calendar_read', 'calculate', 'encyclopedia', 'system_status', 'find_files', 'read_file', 'write_file', 'edit_file', 'move_file', 'trash_files', 'read_clipboard', 'write_clipboard', 'run_command', 'show_panel'],
  screen: ['open_app', 'open_url', 'set_volume', 'media_control', 'list_windows', 'screen_task', 'look_at_screen'],
} as const;

// ───────────────────────── 5. Kernel: runs, approvals, stop, log ─────────────────────────

export type RunKind = 'chat' | 'worker' | 'job' | 'protocol' | 'learn' | 'screen';
export type RunState = 'running' | 'waiting' | 'done' | 'stopped' | 'budget' | 'loop' | 'error' | 'interrupted';
export interface RunRequest {
  kind: RunKind; chatId: Id; input: Turn[];
  /** the owner's own words for this request; for a job, the words that created it */ ownerWords: string;
  role?: Role; instructions?: string; effort?: Effort;
  /** names, or absent for all. A worker never gets more than its parent. */ tools?: string[];
  limits?: Partial<{ steps: number; tokens: number; ms: number }>;
  parentRunId?: Id; missionId?: Id; agentId?: Id; unattended?: boolean; signal?: AbortSignal;
  /** asked before every model call; throws when the budget is gone */ meter?: Meter;
}
export interface Meter { reserve(tokens: number): number; settle(reserved: number, used: number): void; toolCall(): void }
export interface RunInfo { id: Id; kind: RunKind; chatId: Id; missionId?: Id; state: RunState; why?: string; startedAt: Ms; endedAt?: Ms; tokens: number; steps: number; model?: string }
export interface RunResult extends RunInfo { text: string; labels: Labels }
export interface RunHandle { id: Id; /** answer text as it is written */ text: AsyncIterable<string>; done: Promise<RunResult>; stop(why: string): void; /** owner spoke while it ran */ say(t: Turn): void }

export interface Approval {
  id: Id; digest: string; tool: string; consequence: Consequence; risk: Risk;
  title: string; what: string; effect: string; content?: string; undoable: boolean;
  /** why it had to be asked */ why: string; askedBy: string; runId: Id; chatId: Id; missionId?: Id;
  createdAt: Ms; expiresAt: Ms; /** set when "always allow here" may be offered */ grantScope?: string;
  /** screen control only: picture of the control, base64 JPEG */ shot?: string;
}
export type ApprovalState = 'pending' | 'approved' | 'denied' | 'expired' | 'cancelled' | 'used';
export interface ApprovalAnswer { id: Id; digest: string; yes: boolean; via: 'click' | 'key' | 'voice'; /** told to the model after a no */ note?: string; /** "always allow here" */ remember?: boolean }

/** For the screen door only: it has already judged the real control and may only add caution. */
export interface GateRequest { tool: 'screen_task'; runId: Id; chatId: Id; args: Json; consequence: Consequence; mustAsk: boolean; reason: string; preview: Preview; scope?: string; shot?: string; signal: AbortSignal }
export type GateAnswer = { ok: true; approvalId?: Id; done(outcome: 'ok' | 'error', detail?: string): void } | { ok: false; code: 'refused' | 'denied' | 'stopped'; note?: string };

export interface AuditRow { id: number; at: Ms; runId: Id | null; tool: string; args: string; risk: Risk; decision: string; reason: string; outcome: string; ms?: number }
export interface KernelService extends Lifecycle {
  register(t: AnyTool): void;
  tools(): Promise<ToolInfo[]>;
  /** newest message from the owner: tries the fast lane first, then starts a run */ chat(m: { chatId: Id; blocks: Block[]; pasted?: string[]; via: 'text' | 'voice' }): Promise<RunHandle>;
  run(r: RunRequest): RunHandle;
  /** one tool, same policy, no model: UI buttons, protocols, fast lane */ call(name: string, args: Json, c: { chatId: Id; runId?: Id; ownerWords: string; signal?: AbortSignal; unattended?: boolean }): Promise<ToolResult>;
  gate(g: GateRequest): Promise<GateAnswer>;
  approvals(): Approval[];
  /** only the gateway and the voice module may call this; voice is limited by POLICY.voiceYes */ answer(a: ApprovalAnswer): 'ok' | 'gone' | 'not-allowed';
  /** Stop: ends everything that is running now. Work can start again at once. */ stopAll(why: string): number;
  /** Stand down: stopAll, then refuse all work until rearm(), also after a restart. */ halt(by: string): void; rearm(): void; halted(): boolean;
  setMode(m: Mode, until: Ms | null): void;
  runs(): RunInfo[]; labels(chatId: Id): Labels; addLabels(chatId: Id, l: Partial<Labels>): void;
  /** true when `text` repeats private data this chat has read (word runs, long numbers, addresses) */ carriesPrivate(chatId: Id, text: string): boolean;
  undo(undoId: Id): Promise<boolean>;
  grants(): Grant[]; revokeGrant(id: Id): void;
  audit(q: { before?: number; limit: number; runId?: Id }): { rows: AuditRow[]; intact: boolean };
}
export interface Grant { id: Id; tool: string; scope: string; createdAt: Ms; expiresAt: Ms }

// ───────────────────────── 6. Chats and memory ─────────────────────────

export interface Chat { id: Id; title: string; incognito: boolean; createdAt: Ms; updatedAt: Ms; labels: Labels }
export interface ToolLine { callId: string; name: string; target: string; state: 'running' | 'waiting' | 'ok' | 'failed' | 'refused'; ms?: number; undoId?: Id }
export interface ChatMessage { id: Id; chatId: Id; runId: Id | null; role: 'owner' | 'assistant' | 'notice'; origin: Origin; text: string; images?: ImageBlock[]; tools: ToolLine[]; sources?: Source[]; at: Ms; state: 'writing' | 'done' | 'interrupted' | 'error'; via?: 'text' | 'voice' }
export interface Source { title: string; url: string; quote?: string; checked?: boolean }

export type MemoryArea = 'about' | 'preferences' | 'people' | 'routines' | 'projects' | 'corrections';
export interface MemoryItem { id: Id; area: MemoryArea; text: string; quote: string; sourceMessageId: Id; /** 'proposed' waits for the owner's OK */ state: 'active' | 'proposed' | 'superseded' | 'archived'; importance: number; pinned: boolean; createdAt: Ms; lastUsedAt?: Ms }
export type SaveMemory = { area: MemoryArea; text: string; quote: string; sourceMessageId: Id; replaces?: Id; importance?: number; propose?: boolean };
export type SavedMemory = { ok: true; item: MemoryItem } | { ok: false; why: string };
export interface MemoryService extends Lifecycle {
  save(m: SaveMemory): SavedMemory; edit(id: Id, text: string): MemoryItem | null; confirm(id: Id): void; pin(id: Id, on: boolean): void;
  /** deletes the whole chain of versions and, if asked, the source message */ forget(id: Id, alsoSource: boolean): void;
  search(q: string, o?: { area?: MemoryArea; limit?: number; includeProposed?: boolean }): MemoryItem[];
  /** profile plus the best 8, ready to put in a prompt */ forPrompt(text: string): string;
  /** background pass over the owner's words of a finished run */ learn(runId: Id): Promise<void>;
  exportAll(): Json; wipe(): void;
}

// ───────────────────────── 7. Scheduler, watchers, notices, protocols ─────────────────────────

export type JobWhen =
  | { kind: 'once'; at: Ms }
  | { kind: 'cron'; expr: string; tz: string }
  | { kind: 'every'; minutes: number }                        // 5 or more
export type WatchSource =
  | { kind: 'page'; url: string; /** plain words to look for; absent = any change of the readable text */ contains?: string }
  | { kind: 'weather'; field: 'temperature' | 'rain' | 'wind'; above?: number; below?: number }
  | { kind: 'disk'; freeBelowPercent: number } | { kind: 'battery'; below: number }
  | { kind: 'folder'; path: string; glob?: string };
export type JobDo =
  | { kind: 'remind'; text: string }
  | { kind: 'task'; prompt: string; tools?: string[] }        // needs background consent
  | { kind: 'briefing' }                                       // works without a model; a model only polishes it
  | { kind: 'protocol'; protocolId: Id }
  | { kind: 'watch'; source: WatchSource; say: string };
export interface Job { id: Id; title: string; when: JobWhen; do: JobDo; enabled: boolean; /** say it aloud, or only show it */ level: NoticeLevel; graceMs: Ms; nextAt: Ms | null; last?: { at: Ms; state: FireState; ms?: number; text?: string }; fails: number; ownerWords: string }
export type FireState = 'started' | 'done' | 'failed' | 'missed' | 'interrupted';
export type NewJob = Pick<Job, 'title' | 'when' | 'do' | 'ownerWords'> & Partial<Pick<Job, 'level' | 'graceMs'>>;
export interface SchedulerService extends Lifecycle {
  add(j: NewJob): Job; update(id: Id, p: Partial<NewJob & { enabled: boolean }>): Job | null; remove(id: Id): void; list(): Job[]; runNow(id: Id): Promise<void>;
  /** "tomorrow at 8" to a time, checked with chrono-node; null when unclear */ parseWhen(text: string, tz: string, now?: Ms): { when: JobWhen; spoken: string } | null;
}
/** 0 log, 1 badge, 2 card and chime, 3 spoken once, 4 spoken and repeated until seen. */
export type NoticeLevel = 0 | 1 | 2 | 3 | 4;
export interface Notice { id: Id; topic: string; level: NoticeLevel; title: string; text: string; at: Ms; seen: boolean; from: { jobId?: Id; missionId?: Id } }
/** Named, owner-made list of ordinary tool calls. Each call still passes the policy. */
export interface Protocol { id: Id; name: string; phrases: string[]; steps: { tool: string; args: Json; say?: string }[]; readBack: boolean; createdAt: Ms }
export interface BriefingPart { heading: string; text: string; state: 'ok' | 'no-data'; source?: string }

// ───────────────────────── 8. Missions and swarm ─────────────────────────

export type MissionState = 'planning' | 'running' | 'needs-owner' | 'paused' | 'done' | 'partial' | 'failed' | 'stopped';
export type AgentState = 'queued' | 'thinking' | 'using-tool' | 'waiting' | 'done' | 'failed' | 'stopped';
export interface Budget { tokens: number; toolCalls: number; ms: Ms; workers: number }
export interface Mission { id: Id; chatId: Id; goal: string; doneWhen: string; state: MissionState; why?: string; budget: Budget; spent: { tokens: number; toolCalls: number }; startedAt: Ms; deadline: Ms; endedAt?: Ms; agents: AgentInfo[]; report?: MissionReport }
export interface AgentInfo { id: Id; missionId: Id; name: string; role: 'lead' | 'worker' | 'checker'; task: string; state: AgentState; /** one line, true at this moment */ doing: string; /** 0 to 1, from real events in the last 5 s */ activity: number; tokens: number; tools: number; startedAt?: Ms; endedAt?: Ms; labels: Pick<Labels, 'untrusted' | 'private'> }
export interface Claim { text: string; source: Source; confidence: 'high' | 'medium' | 'low' }
export interface MissionReport { text: string; claims: Claim[]; notConfirmed: string[]; problems: string[] }
export interface MissionService extends Lifecycle {
  start(m: { goal: string; doneWhen: string; chatId: Id; ownerWords: string; budget?: Partial<Budget> }): Mission;
  list(): Mission[]; get(id: Id): Mission | null; stop(id: Id): void; stopAgent(agentId: Id): void; resume(id: Id): void;
}

// ───────────────────────── 9. Screen control ─────────────────────────

export type LaneName = 'browser' | 'desktop';
export type Target = { ref: string } | { name: string; role?: string; nth?: number } | { x: number; y: number };
export type ScreenAction =
  | { do: 'press'; at: Target; button?: 'left' | 'right'; count?: 1 | 2 }
  | { do: 'type'; into: Target; text: string; replace?: boolean }
  | { do: 'keys'; chord: string[] }
  | { do: 'scroll'; at?: Target; dy: number }
  | { do: 'open'; url: string }
  | { do: 'app'; name: string }
  | { do: 'window'; what: 'focus' | 'minimize' | 'maximize' | 'close'; windowId: string }
  | { do: 'wait'; for: Target | { title: string } | { gone: Target }; ms: number };
/** Read from the real control at the moment of acting. Never written by the model. */
export interface Fact {
  lane: LaneName; app: string; url?: string; title: string; role: string; name: string; /** accessible and visible labels */ labels: string[];
  editable: boolean; multiline: boolean; secret: boolean; disabled: boolean; href?: string; expands?: boolean; inForm?: boolean; search?: boolean;
  submits?: 'get' | 'post' | 'search'; /** what would be sent */ content?: string; /** we cannot tell what is there */ opaque: boolean; id: string;
}
export type AskKind = 'pay' | 'delete' | 'system' | 'send' | 'recipient' | 'private' | 'form' | 'keyboard' | 'new-site' | 'unknown';
export type Verdict = { level: 'go' } | { level: 'ask'; kind: AskKind; why: string } | { level: 'handoff'; why: string } | { level: 'block'; why: string };
export const ASK_CONSEQUENCE: Readonly<Record<AskKind, Consequence>> = { pay: 'pay', delete: 'destroy', system: 'security', send: 'send', recipient: 'send', private: 'send', form: 'send', keyboard: 'send', 'new-site': 'send', unknown: 'change' };
/** Only these may pass without asking, and only in a named place. */
export const AUTO_KINDS: readonly AskKind[] = ['unknown', 'form', 'new-site'];
export interface AutoPlace { /** "app:notepad.exe" or "site:docs.google.com" */ place: string; until: Ms | null }
export interface Look { epoch: number; lane: LaneName; app: string; title: string; url?: string; /** one control per line: [ref] role "name" =value state */ text: string; ageMs: number; image?: ImageBlock }
export type StepOutcome = { ok: true; ms: number; how: string } | { ok: false; code: 'paused' | 'stopped' | 'stale' | 'not-found' | 'ambiguous' | 'covered' | 'refused' | 'handoff' | 'blocked' | 'changed' | 'admin-window' | 'unavailable' | 'failed'; why: string };
/** The model, workers and protocols never see this. Only the engine calls it, and only the door imports a lane. */
export interface Door { look(o?: { image?: boolean }): Promise<Look>; act(a: ScreenAction, epoch: number, c: { runId: Id; chatId: Id; ownerWords: string; signal: AbortSignal }): Promise<StepOutcome> }
export interface LaneDriver {
  name: LaneName; start(): Promise<void>; stop(): Promise<void>; capabilities(): Promise<LaneStatus>;
  look(o: { image: boolean }): Promise<Omit<Look, 'epoch'>>;
  fact(a: ScreenAction): Promise<Fact>;
  /** must fail with 'changed' if the control is no longer the one in `f` */ emit(a: ScreenAction, f: Fact, signal: AbortSignal): Promise<StepOutcome>;
}
export interface LaneStatus { lane: LaneName; state: 'ready' | 'off' | 'missing'; reason: string; ownerWatch: boolean }
export type TaskLane = 'instant' | 'recipe' | 'macro' | 'plan';
export interface ScreenTask { id: Id; runId: Id; goal: string; lane: TaskLane; state: 'running' | 'paused' | 'waiting' | 'done' | 'stopped' | 'unsure' | 'failed'; places: string[]; steps: { text: string; state: 'ok' | 'failed' | 'refused'; ms: number }[]; why?: string; startedAt: Ms; firstActionMs?: Ms; endedAt?: Ms }
export interface ScreenService extends Lifecycle {
  /** Whole-sentence rules, no model. Null means "not a simple command": use the brain. */ tryFast(text: string, c: { chatId: Id; runId: Id; signal: AbortSignal }): Promise<{ say: string; ok: boolean; lane: TaskLane } | null>;
  /** spoken text that may still change; may only prepare, stop, or do closed harmless commands */ partial(text: string, steadyMs: number): void;
  task(goal: string, c: { chatId: Id; runId: Id; ownerWords: string; signal: AbortSignal }): Promise<ScreenTask>;
  current(): ScreenTask | null; pause(): void; resume(): boolean; stop(): void; lanes(): Promise<LaneStatus[]>;
  shot(o?: { windowOnly?: boolean }): Promise<ImageBlock>;
}

/** JSON lines between Node and `jarvis-hands.exe`, as built in lab/win-hands. One object per line. */
export interface HandsQuery { id?: number; name?: string; role?: string; app?: string; nth?: number; exact?: boolean }
export interface HandsApproval { act: string; name?: string; role?: string; app?: string; win?: string; what?: string }
export type HandsStep = (
  | { do: 'click'; x?: number; y?: number; button?: 'left' | 'right'; count?: 1 | 2 } | { do: 'press' } | { do: 'set'; text: string } | { do: 'focus' } | { do: 'reveal' }
  | { do: 'type'; text: string } | { do: 'key'; keys: string } | { do: 'move'; x?: number; y?: number } | { do: 'wheel'; x?: number; y?: number; dy: number; dx?: number }
  | { do: 'front'; hwnd: number } | { do: 'wait'; title?: string; gone?: boolean } | { do: 'open'; target: string } | { do: 'nap'; ms: number }
) & HandsQuery & { q?: HandsQuery; ms?: number; /** must equal the `target` the helper reported with needs_approval */ approved?: HandsApproval };
export type HandsRequest = { id: number } & (
  | { op: 'do'; steps: HandsStep[]; dry?: boolean; quiet?: number; observe?: number; settle?: number }
  | { op: 'ping' | 'pause' | 'stop' | 'resume' | 'windows' | 'monitors' | 'status' } | { op: 'task' | 'watch'; on: boolean }
  | { op: 'list'; since?: number; max?: number } | { op: 'read'; hwnd: number } | { op: 'at'; x: number; y: number } | ({ op: 'text'; max?: number } & Omit<HandsQuery, 'id'>)
  | { op: 'shot'; half?: boolean; image?: boolean } | { op: 'settle'; quiet?: number; ms?: number }
  | { op: 'apps'; q?: string; refresh?: boolean } | { op: 'volume'; level?: number; mute?: boolean } | { op: 'media'; cmd?: string } | { op: 'box'; rect?: [number, number, number, number] }
);
export type HandsReply = { id: number; us?: number; err?: string } & { [k: string]: unknown };
export type HandsDone = { id: number; ok: boolean; done: number; err?: string; steps?: { ms: number; [k: string]: unknown }[]; fail?: { at: number; err: string; target?: HandsApproval; [k: string]: unknown }; see?: HandsList };
export interface HandsList { gen: number; full?: boolean; hwnd?: number; title?: string; app?: string; age?: number; stale?: boolean; total?: number; lines: string[]; gone?: number[]; err?: string }
export type HandsEvent = { ev: 'ready'; version: string; pid: number; dpi_v2: boolean; admin: boolean } | { ev: 'paused' | 'stopped'; why: string; t: Ms } | { ev: 'front'; hwnd: number; t: Ms } | { ev: 'talk'; down: boolean; t: Ms } | { ev: 'desktop_switch'; t: Ms } | { ev: 'error'; where: string; msg: string };

// ───────────────────────── 10. Voice ─────────────────────────

export type VoiceTier = 'light' | 'full';
export type VoiceState = 'off' | 'waiting' | 'awake' | 'hearing' | 'thinking' | 'speaking' | 'paused';
export type HeardAction = 'command' | 'awake' | 'stop' | 'echo' | 'backchannel' | 'no-wake' | 'empty';
/** Socket /voice, page to server. 'segment' is followed by one binary frame: PCM16 mono 16 kHz. */
export type VoiceClientMsg =
  | { type: 'auth'; token: string }                          // must be first
  | { type: 'segment'; samples: number; acoustic: boolean; playedMs: number }
  | { type: 'endTurn'; p: number }
  | { type: 'paused'; turn: number; playedMs: number }
  | { type: 'played'; turn: number }
  | { type: 'stop'; playedMs: number }
  | { type: 'openMic'; echoCancelled: boolean }
  | { type: 'listen' };
/** Socket /voice, server to page. 'say' is followed by one binary frame: PCM16 mono at `rate`. */
export type VoiceServerMsg =
  | { type: 'ready'; stt: string; tts: string; voice: string }
  | { type: 'heard'; text: string; action: HeardAction; sttMs: number; cmd?: string }
  | { type: 'token'; turn: number; text: string }
  | { type: 'say'; turn: number; text: string; rate: number; samples: number; synthMs: number; sinceEndMs?: number }
  | { type: 'done'; turn: number; text: string }
  | { type: 'resume'; turn: number }
  | { type: 'cancelled'; turn: number; why: string; heardText: string }
  | { type: 'error'; message: string };
export interface VoiceStatus { state: 'off' | 'downloading' | 'loading' | 'ready' | 'failed'; tier: VoiceTier; voice: string; stt: string; reason?: string; download?: { file: string; done: number; total: number } }
export interface VoiceService extends Lifecycle {
  status(): VoiceStatus; /** owner pressed "Turn on voice": download light models, then start */ enable(): Promise<void>; setVoice(id: string): Promise<void>; voices(): { id: string; label: string; tier: VoiceTier; ready: boolean }[];
  /** speak without being asked; waits for a gap; false when no page is listening */ announce(text: string): Promise<boolean>;
  silence(): void;
}

// ───────────────────────── 11. Settings ─────────────────────────

export type ThemeId = 'halcyon' | 'vigil' | 'crimson' | 'daylight';
/** Tone of the same assistant. Changes words and default theme, never permissions. */
export type Posture = 'butler' | 'ops' | 'sentinel' | 'coach';
export interface Settings {
  owner: { name: string; callMe: string; place: { label: string; lat: number; lon: number } | null; timeZone: string; units: 'metric' | 'imperial'; about: string };
  look: { theme: ThemeId; posture: Posture; quality: 'low' | 'medium' | 'high'; reducedMotion: boolean | null; sounds: number };
  mode: { mode: Mode; until: Ms | null };
  consent: { /** plan used for schedules, missions, helpers */ background: boolean; at: Ms | null };
  brain: { roles: RoleMap; paidFallback: boolean };
  files: { folders: { path: string; write: boolean }[] };
  voice: { enabled: boolean; tier: VoiceTier; voice: string; wakeWord: boolean; wakeThreshold: number; followUpSec: number; spokenYes: boolean; talkKey: string | null; speakReplies: boolean };
  screen: { enabled: boolean; browser: 'chrome' | 'msedge' | null; autoPlaces: AutoPlace[]; excludedApps: string[] };
  notices: { quietFrom: string; quietTo: string; spokenPerDay: number };
  calendars: { id: Id; label: string }[];                    // the secret link itself is in the vault
  learnFromChats: boolean; onboarded: boolean;
}
export type SettingsPatch = { [K in keyof Settings]?: Settings[K] extends unknown[] | boolean ? Settings[K] : Partial<Settings[K]> };
export const DEFAULT_SETTINGS: Settings = {
  owner: { name: '', callMe: '', place: null, timeZone: 'UTC', units: 'metric', about: '' },
  look: { theme: 'halcyon', posture: 'butler', quality: 'medium', reducedMotion: null, sounds: 0.5 },
  mode: { mode: 'ask', until: null },
  consent: { background: false, at: null },
  brain: { roles: { chat: [], fast: [], vision: [], worker: [] }, paidFallback: false },
  files: { folders: [] },
  voice: { enabled: false, tier: 'light', voice: 'cori', wakeWord: true, wakeThreshold: 0.4, followUpSec: 8, spokenYes: false, talkKey: null, speakReplies: true },
  screen: { enabled: false, browser: null, autoPlaces: [], excludedApps: [] },
  notices: { quietFrom: '22:30', quietTo: '07:00', spokenPerDay: 3 },
  calendars: [], learnFromChats: true, onboarded: false,
};

// ───────────────────────── 12. Small shared shapes ─────────────────────────

export interface SearchHit { title: string; url: string; snippet: string; date?: string }
export interface Telemetry { at: Ms; cpu: number | null; memUsed: number; memTotal: number; diskFree: number | null; diskTotal: number | null; netDown: number | null; netUp: number | null; battery: { percent: number; charging: boolean } | null; uptimeSec: number }
export interface Check { id: 'database' | 'brain' | 'search' | 'voice' | 'browser' | 'hands' | 'files' | 'clock' | 'keys'; label: string; state: 'ok' | 'off' | 'problem'; detail: string; fix?: string }
export type PanelView = 'talk' | 'swarm' | 'briefing' | 'missions' | 'memory' | 'activity' | 'settings';

// ───────────────────────── 13. Events and the /ws socket ─────────────────────────

/** Everything that happens. Modules emit; the gateway forwards all of them to the page as they are. */
export type JarvisEvent =
  | { t: 'chat'; chat: Chat } | { t: 'chat.removed'; id: Id }
  | { t: 'message'; message: ChatMessage }                                   // created, or replaced as a whole
  | { t: 'message.delta'; id: Id; delta: string }
  | { t: 'run'; run: RunInfo }
  | { t: 'tool'; messageId: Id | null; runId: Id; line: ToolLine; direction: 'out' | 'in' }
  | { t: 'approval'; approval: Approval } | { t: 'approval.closed'; id: Id; state: ApprovalState }
  | { t: 'memory'; item: MemoryItem; why: 'saved' | 'proposed' | 'changed' } | { t: 'memory.removed'; id: Id }
  | { t: 'job'; job: Job } | { t: 'job.removed'; id: Id }
  | { t: 'notice'; notice: Notice }
  | { t: 'mission'; mission: Mission } | { t: 'agent'; agent: AgentInfo }
  | { t: 'briefing'; parts: BriefingPart[]; at: Ms }
  | { t: 'screen'; task: ScreenTask | null } | { t: 'lanes'; lanes: LaneStatus[] }
  | { t: 'voice'; status: VoiceStatus }
  | { t: 'brain'; plan: PlanStatus; providers: ProviderInfo[] }
  | { t: 'settings'; settings: Settings }
  | { t: 'halt'; halted: boolean }
  | { t: 'panel'; view: PanelView }                                          // the model asked to show a view
  | { t: 'checks'; checks: Check[] }
  | { t: 'telemetry'; now: Telemetry };

export interface Snapshot {
  version: string; bootId: Id; halted: boolean; settings: Settings; plan: PlanStatus; providers: ProviderInfo[]; checks: Check[];
  chats: Chat[]; messages: ChatMessage[]; /** chat the messages belong to */ chatId: Id | null; runs: RunInfo[]; approvals: Approval[];
  jobs: Job[]; missions: Mission[]; notices: Notice[]; screen: ScreenTask | null; lanes: LaneStatus[]; voice: VoiceStatus; briefing: { parts: BriefingPart[]; at: Ms } | null;
}
/** Page to server. `rid` comes back in 'ack'. */
export type WsClientMsg =
  | { t: 'auth'; token: string; chatId?: Id }                                // must be first, within 5 s
  | { t: 'say'; rid: Id; chatId: Id; text: string; pasted?: string[]; images?: ImageBlock[] }
  | { t: 'answer'; rid: Id; answer: Omit<ApprovalAnswer, 'via'> & { via: 'click' | 'key' } }
  | { t: 'stop'; rid: Id; runId?: Id; agentId?: Id; missionId?: Id }         // no id: everything
  | { t: 'halt'; rid: Id } | { t: 'rearm'; rid: Id }
  | { t: 'screen'; rid: Id; do: 'pause' | 'resume' | 'stop' }
  | { t: 'seen'; noticeId: Id } | { t: 'watching'; chatId: Id };
export type WsServerMsg =
  | { t: 'hello'; snapshot: Snapshot }
  | { t: 'ack'; rid: Id; ok: boolean; error?: string; runId?: Id }
  | JarvisEvent;

// ───────────────────────── 14. HTTP ─────────────────────────

/** Every route except /pair and static files needs the header `x-jarvis-token`. Bodies are JSON. State never changes on GET. */
export interface HttpApi {
  'POST /pair': { body: { ticket: string }; reply: { token: string } };
  'GET /api/snapshot': { query: { chatId?: Id }; reply: Snapshot };
  'POST /api/chats': { body: { incognito?: boolean }; reply: Chat };
  'DELETE /api/chats/:id': { reply: Ok };
  'GET /api/chats/:id/messages': { query: { before?: string; limit?: string }; reply: { messages: ChatMessage[] } };
  'PATCH /api/settings': { body: SettingsPatch; reply: Settings };
  'POST /api/mode': { body: { mode: Mode; until: Ms | null }; reply: Ok };
  'POST /api/plan/sign-in': { body: { another?: boolean }; reply: { url: string } };
  'POST /api/plan/sign-out': { reply: Ok };
  'POST /api/consent': { body: { background: boolean }; reply: Ok };
  'POST /api/providers': { body: ProviderDraft; reply: ProviderInfo };
  'DELETE /api/providers/:id': { reply: Ok };
  'GET /api/providers/:id/models': { reply: { models: ModelInfo[] } };
  'POST /api/providers/:id/test': { body: { model: string; vision: boolean }; reply: { steps: TestStep[] } };
  'GET /api/memory': { query: { q?: string; area?: MemoryArea }; reply: { items: MemoryItem[] } };
  'PATCH /api/memory/:id': { body: { text?: string; pinned?: boolean; confirm?: boolean }; reply: MemoryItem };
  'POST /api/memory/:id/forget': { body: { alsoSource: boolean }; reply: Ok };
  'POST /api/memory/export': { reply: Json };
  'POST /api/memory/wipe': { body: { confirm: 'WIPE' }; reply: Ok };
  'POST /api/jobs': { body: NewJob; reply: Job };
  'PATCH /api/jobs/:id': { body: Partial<NewJob & { enabled: boolean }>; reply: Job };
  'DELETE /api/jobs/:id': { reply: Ok };
  'POST /api/jobs/:id/run': { reply: Ok };
  'POST /api/missions': { body: { goal: string; doneWhen: string; chatId: Id; budget?: Partial<Budget> }; reply: Mission };
  'POST /api/missions/:id/resume': { reply: Ok };
  'GET /api/protocols': { reply: { protocols: Protocol[] } };
  'DELETE /api/protocols/:id': { reply: Ok };
  'POST /api/briefing': { reply: { parts: BriefingPart[]; at: Ms } };
  'GET /api/audit': { query: { before?: string; limit?: string; runId?: Id }; reply: { rows: AuditRow[]; intact: boolean } };
  'POST /api/undo/:id': { reply: Ok };
  'GET /api/grants': { reply: { grants: Grant[] } };
  'DELETE /api/grants/:id': { reply: Ok };
  'GET /api/tools': { reply: { tools: ToolInfo[] } };
  'POST /api/checks': { reply: { checks: Check[] } };
  'POST /api/calendars': { body: { label: string; /** secret ICS link, stored in the vault */ url: string }; reply: Ok };
  'DELETE /api/calendars/:id': { reply: Ok };
  'POST /api/voice/enable': { reply: VoiceStatus };
  'POST /api/voice/voice': { body: { id: string }; reply: VoiceStatus };
  'POST /api/screen/enable': { body: { enabled: boolean }; reply: { lanes: LaneStatus[] } };
}
export interface Ok { ok: true }
export type HttpError = { error: string; code: 'bad-request' | 'no-session' | 'bad-origin' | 'bad-host' | 'not-found' | 'halted' | 'too-large' | 'failed' };
export type Route = keyof HttpApi;
export type ReplyOf<R extends Route> = HttpApi[R]['reply'];
export type BodyOf<R extends Route> = HttpApi[R] extends { body: infer B } ? B : undefined;
export type RouteHandler<R extends Route> = (r: { params: Record<string, string>; query: Record<string, string | undefined>; body: BodyOf<R> }) => Promise<ReplyOf<R>> | ReplyOf<R>;
/** Each module returns the routes it owns; the gateway does all checks before calling them. */
export type Routes = { [R in Route]?: RouteHandler<R> };

// ───────────────────────── 15. How modules plug together ─────────────────────────

export interface Lifecycle { /** other services may be used from here on */ init(): Promise<void>; close(): Promise<void>; routes?: Routes; checks?(): Promise<Check[]> }
type SqlValue = null | number | bigint | string | Uint8Array;
/** Thin cover over node:sqlite, so better-sqlite3 can replace it in one file. */
export interface Db {
  exec(sql: string): void; run(sql: string, ...p: SqlValue[]): { changes: number }; get<T>(sql: string, ...p: SqlValue[]): T | undefined; all<T>(sql: string, ...p: SqlValue[]): T[];
  /** BEGIN IMMEDIATE; rolls back when `f` throws; must not be nested or async */ tx<T>(f: () => T): T; backup(file: string): Promise<void>; close(): void;
}
export interface Bus { emit(e: JarvisEvent): void; on<T extends JarvisEvent['t']>(t: T, f: (e: Extract<JarvisEvent, { t: T }>) => void): () => void; onAny(f: (e: JarvisEvent) => void): () => void }
/** DPAPI on Windows, 0600 key file elsewhere. `bound` ties a secret to one place (a provider's origin). */
export interface Vault { kind: 'windows' | 'key-file'; set(ref: string, secret: string, bound?: string): void; get(ref: string, bound?: string): string | null; remove(ref: string): void }
export interface SettingsStore { get(): Settings; patch(p: SettingsPatch): Settings }
export interface Paths { data: string; db: string; models: string; browserProfile: string; backups: string; artifacts: string; logs: string; app: string }
export interface Log { info(msg: string, d?: Json): void; warn(msg: string, d?: Json): void; error(msg: string, d?: Json): void }
export interface Services {
  db: Db; bus: Bus; vault: Vault; settings: SettingsStore; paths: Paths; log: Log; now(): Ms; port: number;
  kernel: KernelService; brain: BrainService; memory: MemoryService; scheduler: SchedulerService; missions: MissionService; screen: ScreenService; voice: VoiceService; abilities: Lifecycle;
  /** posts a card, badge or spoken line, after quiet hours and daily caps */ notify(n: Omit<Notice, 'id' | 'at' | 'seen'>): void;
}
/** `server/<module>/index.ts` exports `create`. Inside create() use only db, bus, vault, settings, paths, log, now and port; use other services from init() on. */
export type Factory<S> = (s: Services) => S;

// ───────────────────────── 16. Fake model server (tests) ─────────────────────────

export type FakeWire = 'plan' | 'responses' | 'chat' | 'anthropic';
/** First rule whose `when` matches the newest owner or tool text answers. Used once unless `always`. */
export interface FakeRule {
  when: string | { toolResult: string }; /** pieces are streamed one by one */ text?: string[]; calls?: { name: string; args: Json }[]; delayMs?: number; gapMs?: number; always?: boolean;
  fail?: 'plan-limit' | 'plan-limit-in-stream' | 'plan-unavailable' | 'rate-limit' | 'auth' | 'overloaded' | 'drop' | 'silence' | 'no-streaming';
}
export interface FakeModelServer { baseURL: string; port: number; rules: FakeRule[]; requests: { wire: FakeWire; body: Json; headers: Record<string, string>; at: Ms }[]; /** documented limits that a request broke */ violations: string[]; openStreams: number; close(): Promise<void> }
export type StartFakeModel = (o: { wire: FakeWire; rules: FakeRule[] }) => Promise<FakeModelServer>;
