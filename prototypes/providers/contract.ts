// Shared contract. The rest of Jarvis (HUD, voice, swarm, approvals) only sees this file.
export type Block = { type: 'text'; text: string } | { type: 'image'; mediaType: string; data: string /* base64 */ };
export type ToolDef = { name: string; description: string; inputSchema: object; risk: 'safe' | 'ask' };
export type ToolResult = { ok: boolean; content: Block[] };
export type ToolRunner = (call: { callId: string; name: string; input: unknown }, signal: AbortSignal) => Promise<ToolResult>; // approvals live inside this
export type ErrorKind = 'auth' | 'quota' | 'rate-limit' | 'overloaded' | 'context-too-long' | 'model-not-found' | 'unsupported' | 'network' | 'blocked-address' | 'bad-request' | 'aborted' | 'unknown';
export type BrainError = { kind: ErrorKind; message: string; status?: number; retryAfterMs?: number; providerId: string };
export type BrainEvent =
  | { type: 'text'; delta: string } | { type: 'reasoning'; delta: string }
  | { type: 'tool-start'; callId: string; name: string; input: unknown } | { type: 'tool-end'; callId: string; ok: boolean }
  | { type: 'approval'; id: string; title: string; detail: unknown }
  | { type: 'usage'; input?: number; output?: number }
  | { type: 'switched'; from: string; to: string; because: BrainError }
  | { type: 'end'; reason: 'done' | 'length' | 'refused' | 'aborted' | 'error' | 'max-steps'; error?: BrainError };
export type TurnInput = { conversationId: string; input: Block[]; instructions: string; tools: ToolDef[]; runTool: ToolRunner; approve: (req: { title: string; detail: unknown }) => Promise<boolean>; signal: AbortSignal; effort?: 'low' | 'medium' | 'high' };
/** One conversation turn, however many model steps it takes. */
export interface Brain { id: string; label: string; ownsLoop: boolean; ownsHistory: boolean; run(t: TurnInput): AsyncIterable<BrainEvent>; dispose?(): Promise<void>; }
