/**
 * The model contract. The HUD, voice, swarm and approvals only see these types, never a vendor's.
 * server/brain + server/providers implement it; tests/fake-model stands in for the network.
 */
export type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; mediaType: string; /** base64, no data: prefix */ data: string };

export type Effort = 'none' | 'low' | 'medium' | 'high';
/** fast = first word matters most; smart = hard work. Each provider maps tiers to its own models. */
/** build: the best model there is, for 3D, pictures and code */
export type Tier = 'fast' | 'smart' | 'build';

/** What a model sees about a tool. */
export type ToolDef = { name: string; description: string; inputSchema: object };
export type ToolCall = { callId: string; name: string; input: unknown };
export type ToolResult = {
  ok: boolean;
  content: Block[];
  /** True when the content came from outside (web, mail, screen, MCP). Already wrapped as data by the executor. */
  untrusted?: boolean;
  /** Set when nothing ran: the owner refused, a rule refused, bad arguments, or work was stopped. */
  refused?: 'owner' | 'rule' | 'arguments' | 'stopped' | 'expired';
};
/** The ONLY way a model's tool call becomes an action. Made by RunHandle.exec, which goes through the gate. */
export type ToolRunner = (call: ToolCall) => Promise<ToolResult>;

export type ErrorKind =
  /** plan-limit = the ChatGPT plan is used up for now, and nobody knows until when. private-data = only models that may not see private things are left. */
  | 'plan-limit' | 'private-data'
  | 'signed-out' | 'auth' | 'quota' | 'rate-limit' | 'overloaded' | 'context-too-long' | 'model-not-found'
  | 'unsupported' | 'network' | 'blocked-address' | 'bad-request' | 'aborted' | 'budget' | 'unknown';
export type BrainError = { kind: ErrorKind; /** plain English, safe to show */ message: string; status?: number; retryAfterMs?: number; /** nothing came until the limit, or the network itself answers: trying often would only make the owner wait longer */ silent?: boolean; providerId: string; /** a page of the provider that helps, for a button */ link?: { label: string; url: string } };
export type Usage = { input: number; output: number; cached?: number; reasoning?: number };

export type BrainEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  /** The model finished writing this call. It has not run yet. */
  | { type: 'tool-call'; call: ToolCall }
  | { type: 'tool-result'; callId: string; result: ToolResult }
  | { type: 'usage'; usage: Usage }
  /** Which model does the next steps. Sent at the start and after every switch. */
  | { type: 'model'; providerId: string; label: string; model: string }
  | { type: 'switched'; from: string; to: string; because: BrainError }
  | { type: 'end'; reason: 'done' | 'length' | 'refused' | 'aborted' | 'error' | 'max-steps' | 'budget'; error?: BrainError };

export type ChatMessage = { role: 'user' | 'assistant'; content: Block[] };

export type TurnInput = {
  conversationId: string;
  /** Earlier turns, oldest first. The brain keeps its own native copy too; this is the portable one. */
  history: ChatMessage[];
  input: Block[];
  /** Stable for the whole conversation, so provider caching works. Put changing facts in `context`. */
  instructions: string;
  /** Changing facts (time, memories, active window), placed next to the newest message. */
  context?: string;
  tools: ToolDef[];
  runTool: ToolRunner;
  /** Read-only tools that may run at the same time. */
  parallel?: (toolName: string) => boolean;
  signal: AbortSignal;
  tier: Tier;
  effort?: Effort;
  maxSteps?: number;
  /** JSON Schema for the final answer. */
  outputSchema?: object;
};

/** One conversation turn, however many model steps it takes. */
export interface Brain {
  id: string;
  label: string;
  run(t: TurnInput): AsyncIterable<BrainEvent>;
  dispose?(): Promise<void>;
}

/** What the settings page shows for each way of thinking Jarvis has. Never contains a key. */
export type ProviderKind = 'chatgpt-plan' | 'openai-responses' | 'openai-chat' | 'anthropic' | 'google';
/** fast: voice and quick work. smart: typed chat. vision and swarm are optional; they fall back to smart and fast. */
export type ProviderModels = { fast?: string; smart?: string; /** everyday typed chat */ quick?: string; /** Blender and other 3D work */ build?: string; vision?: string; swarm?: string };
/** How Jarvis talks and what it pays attention to. It never changes what is allowed. `red` = working alone, and is on exactly while the safety mode is `auto`. */
export type BrainMode = 'calm' | 'live' | 'watch' | 'coach' | 'red';
export type ProviderInfo = {
  id: string;
  label: string;
  kind: ProviderKind;
  baseUrl?: string;
  hasKey: boolean;
  enabled: boolean;
  /** Lower comes first. The first working one answers; the next is the fallback. */
  order: number;
  models: ProviderModels;
  /** Names from the provider's own list, when it gives one. */
  available?: { id: string; label: string }[];
  state: 'ready' | 'signed-out' | 'untested' | 'error';
  note?: string;
  /** The plan or the credit is used up. Helpers and background work wait; it ends when an answer comes again. Never a guess when. */
  limit?: { kind: 'plan-limit' | 'quota'; since: number; link?: { label: string; url: string } };
  /** May see private things (files, mail, screen, memory): the first one always, others when the owner added them in settings.brain.privateProviders. */
  seesPrivate?: boolean;
};
