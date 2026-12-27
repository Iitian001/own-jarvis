import type * as z from 'zod';
import type { Block, ToolCall, ToolResult, ToolDef } from './brain.ts';
import type { Json } from './util.ts';

/** 0 looks only. 1 small, local, easy to undo. 2 has consequences. 3 dangerous or hard to undo. 4 never allowed. */
export type Risk = 0 | 1 | 2 | 3 | 4;

/**
 * What sort of action it is. These six ALWAYS need the owner's OK for that exact action, in every mode:
 * send, buy, delete, secret, shell, unclear. ("unclear" = code could not show that it is harmless.)
 */
export type ActionKind = 'read' | 'local' | 'write' | 'send' | 'buy' | 'delete' | 'secret' | 'shell' | 'unclear' | 'external';
export const ALWAYS_ASK: ReadonlySet<ActionKind> = new Set(['send', 'buy', 'delete', 'secret', 'shell', 'unclear']);

export type Flow = {
  /** Result holds the owner's private data (files, mail, clipboard, screen, memory search). */
  readsPrivate?: boolean;
  /** Result holds text from outside (web, mail, screen, notifications, MCP, downloads). */
  returnsUntrusted?: boolean;
  /** Arguments leave the laptop. */
  egress?: boolean;
  /** Saves something that acts later: memory, skills, schedules, settings. */
  persists?: boolean;
  /** The answer can hold words the model wrote itself (an old reply, a small program's result). Addresses in it do not count as seen; run() marks the ones that are fine. */
  echoes?: boolean;
};

/** Where an action points. Written by code from the arguments, never by the model as a claim. */
export type Target = {
  /** Exact address that will be opened or fetched. */
  url?: string;
  /** Host that receives data. Defaults to the host of `url`. */
  site?: string;
};

/**
 * What has entered a run's context. Labels are only ever added, never removed.
 * `urls`: addresses seen word for word in the owner's message or a tool result.
 * `sites`: where PRIVATE data in the context came from: a host, or 'laptop' for files, clipboard and memory.
 */
export type Labels = { untrusted: boolean; private: boolean; urls: string[]; sites: string[] };

export type ToolContext = {
  signal: AbortSignal;
  runId: string;
  callId: string;
  conversationId?: string;
  /** Short progress line for the UI ("Reading bbc.com"). */
  report(note: string): void;
  /** Add labels that only became clear while running (a signed-in page, a downloaded file). */
  mark(l: Partial<Labels>): void;
  /** Store what `undo` needs. The UI then shows Undo on this call. */
  undoable(data: Json): void;
  /** Show something on the desk (weather, picture, table). */
  card(card: Card): void;
};

/** Return a string or any JSON value. To return pictures, return `output([...blocks])`. */
export class ToolOutput { readonly blocks: Block[]; readonly summary?: string; constructor(blocks: Block[], summary?: string) { this.blocks = blocks; this.summary = summary; } }
export const output = (blocks: Block[], summary?: string): ToolOutput => new ToolOutput(blocks, summary);

export interface Tool<S extends z.ZodType = z.ZodType> {
  /** snake_case, unique. MCP tools are mcp__server__tool. */
  name: string;
  /** Shown in the UI: "Read a page". */
  title: string;
  /** For the model. */
  description: string;
  input: S;
  /** Only for tools whose schema is already JSON Schema (MCP). `input` still checks the arguments. */
  jsonSchema?: object;
  risk: Risk | ((args: z.output<S>) => Risk);
  kind: ActionKind | ((args: z.output<S>) => ActionKind);
  /** Can the owner undo it? True needs either `undo` below or an obvious way back (volume). */
  reversible: boolean | ((args: z.output<S>) => boolean);
  /** Risk 3 only because it touches much at once, but Undo puts all of it back and nothing is replaced: with `asks.few` the owner's own order needs no question. */
  free?: true;
  flow?: Flow;
  target?(args: z.output<S>): Target;
  /** Full plain-English text of what will happen: complete recipient, path, command, body. Built by code. */
  preview(args: z.output<S>): string;
  /** Always sent to the model. Others are found through find_tools. Keep the core set near 16. */
  core?: boolean;
  /** Pure reads that may run side by side. Only honoured for risk 0. */
  parallel?: boolean;
  timeoutMs?: number;
  /** Extra binding for the approval hash: a fingerprint of the thing acted on. Read again after approval; a change refuses. */
  bind?(args: z.output<S>): Promise<string> | string;
  /** true, or the reason it cannot work here. Unavailable tools are hidden from the model. */
  available?(): Promise<true | string> | true | string;
  /** Does this sentence of the owner ask for exactly this call? Only for something small that can be undone. Then the sentence is the yes (see Said). Leave it out: nothing said counts as a yes. */
  said?(args: z.output<S>, ownerText: string): boolean;
  run(args: z.output<S>, ctx: ToolContext): Promise<unknown>;
  undo?(data: Json, ctx: { signal: AbortSignal }): Promise<void>;
}
/** Keeps argument types while registering. */
export const defineTool = <S extends z.ZodType>(t: Tool<S>): Tool<S> => t;

export type ToolInfo = { name: string; title: string; description: string; kind: ActionKind | 'depends'; risk: Risk | 'depends'; core: boolean; available: true | string; source: string };

export type RunOrigin = 'owner' | 'voice' | 'agent' | 'schedule' | 'watcher' | 'proactive';
/** Origins with nobody asking right now. They need the owner's background switch. */
export const BACKGROUND_ORIGINS: ReadonlySet<RunOrigin> = new Set(['schedule', 'watcher', 'proactive']);

export type RunOptions = {
  origin: RunOrigin;
  /** No model works in it, so the background switch, which is about the owner's plan, does not count. The caller gives such a run to no brain. */
  noModel?: boolean;
  title?: string;
  conversationId?: string;
  missionId?: string;
  agentId?: string;
  parent?: RunHandle;
  /** Tools this run may use. Leave out for all. A child can never have more than its parent. */
  tools?: string[];
  /** Addresses in the owner's own words count as allowed. */
  ownerText?: string;
  signal?: AbortSignal;
  maxToolCalls?: number;
  maxMs?: number;
};
/**
 * The owner's own sentence as the yes for ONE call about the page in front of him. Only the direct lane makes one, for a step it built from that sentence; a model hands over a ToolCall and nothing more.
 * It proves nothing by itself: Run checks the sentence, the page and the run again (runs.ts), and it is used up by the first call that shows it.
 */
export type Said = { /** the address the owner had in front when he said it */ page: string; /** the address in front now */ front(): Promise<string | undefined> };
/** One piece of work: a chat turn, an agent, a job. Every action it takes goes through exec(). */
export interface RunHandle {
  readonly id: string;
  readonly origin: RunOrigin;
  readonly signal: AbortSignal;
  /** A copy. Change labels with mark(). */
  readonly labels: Labels;
  readonly conversationId?: string;
  readonly missionId?: string;
  readonly agentId?: string;
  /** Time spent waiting for the owner's answers, helpers included. It does not count against maxMs or a tool's timeoutMs. */
  readonly waitedMs?: number;
  /** The owner's own words this run was started with. */
  readonly ownerText?: string;
  /** Part of a private chat: its words must not be saved without the owner's OK. */
  readonly quiet?: boolean;
  toolDefs(filter?: (name: string) => boolean): ToolDef[];
  exec(call: ToolCall, said?: Said): Promise<ToolResult>;
  mark(l: Partial<Labels>): void;
  stop(why?: string): void;
  /** Call once when the work ends. A child's labels flow up to its parent. */
  finish(status: 'done' | 'failed' | 'stopped', note?: string): void;
}

/** Things Jarvis puts on the desk. The UI renders known kinds and falls back to title + text. */
export type Card = {
  id?: string;
  kind: 'text' | 'weather' | 'news' | 'markets' | 'table' | 'image' | 'link' | 'mission' | 'reminder' | 'page';
  title: string;
  text?: string;
  data?: unknown;
  /** Where it came from, shown to the owner. */
  source?: string;
};
