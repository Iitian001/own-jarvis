import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'; import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { streamText, tool, jsonSchema, wrapLanguageModel, extractReasoningMiddleware, APICallError, type LanguageModel, type ModelMessage } from 'ai';
import { createOpenAI } from '@ai-sdk/openai'; import { createAnthropic } from '@ai-sdk/anthropic'; import { createGoogle } from '@ai-sdk/google'; import { createOpenAICompatible } from '@ai-sdk/openai-compatible'; import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { createGroq } from '@ai-sdk/groq'; import { createXai } from '@ai-sdk/xai'; import { createDeepSeek } from '@ai-sdk/deepseek'; import { createMistral } from '@ai-sdk/mistral'; import { createTogetherAI } from '@ai-sdk/togetherai';
import { parseBase, pinnedFetch, BlockedAddress, type NetClass } from './net.ts';
import type { Block, Brain, BrainError, BrainEvent, ErrorKind, TurnInput } from './contract.ts';
// ---------- config (SQLite rows; no secrets) ----------
export type Dialect = 'openai-responses' | 'openai-chat' | 'anthropic' | 'google' | 'openrouter' | 'groq' | 'xai' | 'deepseek' | 'mistral' | 'together';
export type ProviderConfig = { id: string; label: string; dialect: Dialect; baseURL: string; net: NetClass; keyRef: string | null /* vault id or env:NAME */; keyLast4?: string; };
export type ModelInfo = { id: string; label: string; context?: number; maxOutput?: number; vision?: boolean; tools?: boolean; reasoning?: boolean; source: 'api' | 'manual' };
export type Role = 'chat' | 'fast' | 'vision' | 'swarm'; export type RoleMap = Record<Role, { brain: string; model: string }[]>; // ordered: first = primary, rest = fallbacks
// ---------- vault: one master key in the OS keychain, AES-256-GCM blobs in SQLite ----------
export interface MasterKeyStore { kind: 'keychain' | 'file'; get(): Buffer | null; set(k: Buffer): void }
export async function openMasterKey(file: string, tryKeychain = true): Promise<{ key: Buffer; kind: 'keychain' | 'file' }> {
  // a key file that already exists wins, so a keychain that appears later cannot orphan old blobs
  if (tryKeychain && !existsSync(file)) try { const { Entry } = await import('@napi-rs/keyring'); const e = new Entry('Jarvis', 'master-key', { linux: { store: 'secret-service' } }); let v = e.getPassword(); if (!v) { e.setPassword(randomBytes(32).toString('base64')); v = e.getPassword(); } if (v) return { key: Buffer.from(v, 'base64'), kind: 'keychain' }; } catch { /* no keychain here */ }
  if (!existsSync(file)) { writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' }); } chmodSync(file, 0o600); return { key: Buffer.from(readFileSync(file, 'utf8'), 'base64'), kind: 'file' };
}
export const seal = (k: Buffer, aad: string, s: string) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv).setAAD(Buffer.from(aad)); const b = Buffer.concat([c.update(s, 'utf8'), c.final()]); return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), b]).toString('base64'); };
export const open = (k: Buffer, aad: string, s: string) => { const b = Buffer.from(s, 'base64'); const d = createDecipheriv('aes-256-gcm', k, b.subarray(1, 13)).setAAD(Buffer.from(aad)).setAuthTag(b.subarray(13, 29)); return d.update(b.subarray(29), undefined, 'utf8') + d.final('utf8'); };
export const aadFor = (p: Pick<ProviderConfig, 'id' | 'baseURL'>) => `${p.id}|${new URL(p.baseURL).origin}`; // key is bound to the origin it was typed for
// ---------- errors ----------
export const scrub = (s: string, key?: string) => { let t = key && key.length >= 8 ? s.split(key).join('[key]') : s; return t.replace(/\b(sk|gsk|xai|AIza|key)[-_A-Za-z0-9]{12,}/g, '[key]'); };
export function toError(e: any, providerId: string, key?: string): BrainError {
  const c = e?.lastError ?? e; const status = c?.statusCode as number | undefined; let msg = String(c?.message ?? c);
  if (APICallError.isInstance(c) && c.responseBody) { try { const j = JSON.parse(c.responseBody); const m = j.error?.message ?? j.error ?? j.detail ?? j.message; if (m) msg = typeof m === 'string' ? m : JSON.stringify(m); } catch { msg = /^\s*</.test(c.responseBody) ? 'The server answered with a web page, not an API reply. Check the base URL.' : c.responseBody.slice(0, 300); } }
  const deep = (function f(x: any, n = 0): any { return !x || n > 5 ? null : x instanceof BlockedAddress ? x : f(x.cause, n + 1); })(c);
  let kind: ErrorKind = 'unknown'; if (deep) { kind = 'blocked-address'; msg = deep.message; } else if (c?.name === 'AbortError') kind = 'aborted';
  else if (/context.{0,20}(length|window)|too many tokens|prompt is too long/i.test(msg)) kind = 'context-too-long';
  else if (status === 401 || status === 403) kind = 'auth'; else if (status === 402 || /insufficient_quota|exceeded your current quota|credit balance/i.test(msg)) kind = 'quota'; else if (status === 429) kind = 'rate-limit'; else if (status === 404) kind = 'model-not-found';
  else if (status === 400 || status === 422) kind = /not support/i.test(msg) ? 'unsupported' : 'bad-request'; else if (status === 503 || status === 529) kind = 'overloaded'; else if (status === undefined || status === 200 || status >= 500 || status === 408) kind = 'network';
  const ra = c?.responseHeaders?.['retry-after']; return { kind, status, message: scrub(msg, key).slice(0, 400), retryAfterMs: ra && +ra ? +ra * 1000 : undefined, providerId };
}
// ---------- model factory ----------
export function makeModel(p: ProviderConfig, key: string | undefined, model: string): LanguageModel {
  const fetch = pinnedFetch(new URL(p.baseURL), p.net), baseURL = p.baseURL, apiKey = key ?? 'none'; // 'none': stops the SDK from silently picking up OPENAI_API_KEY etc.
  switch (p.dialect) {
    case 'openai-responses': return createOpenAI({ baseURL, apiKey, fetch }).responses(model);
    case 'anthropic': return createAnthropic({ baseURL, apiKey, fetch })(model);
    case 'google': return createGoogle({ baseURL, apiKey, fetch })(model);
    case 'openrouter': return createOpenRouter({ baseURL, apiKey, fetch }).chat(model);
    case 'groq': return createGroq({ baseURL, apiKey, fetch })(model);
    case 'xai': return createXai({ baseURL, apiKey, fetch })(model);
    case 'deepseek': return createDeepSeek({ baseURL, apiKey, fetch })(model);
    case 'mistral': return createMistral({ baseURL, apiKey, fetch })(model);
    case 'together': return createTogetherAI({ baseURL, apiKey, fetch })(model);
    case 'openai-chat': return wrapLanguageModel({ model: createOpenAICompatible({ name: p.id, baseURL, apiKey: key, fetch, includeUsage: true })(model), middleware: extractReasoningMiddleware({ tagName: 'think' }) });
  }
}
// ---------- list + test ----------
export async function listModels(p: ProviderConfig, key?: string): Promise<ModelInfo[]> {
  const f = pinnedFetch(new URL(p.baseURL), p.net); const signal = AbortSignal.timeout(15_000);
  const get = async (url: string, headers: Record<string, string>) => { const r = await f(url, { headers, signal }); const t = await r.text(); if (!r.ok || !/^\s*[[{]/.test(t)) throw new APICallError({ message: r.statusText || 'Not an API reply', url, requestBodyValues: {}, statusCode: r.status, responseBody: t }); return JSON.parse(t); };
  if (p.dialect === 'anthropic') { const j = await get(`${p.baseURL}/models?limit=1000`, { 'x-api-key': key ?? '', 'anthropic-version': '2023-06-01' }); return j.data.map((m: any) => ({ id: m.id, label: m.display_name ?? m.id, context: m.max_input_tokens ?? undefined, maxOutput: m.max_tokens ?? undefined, vision: m.capabilities?.image_input?.supported, reasoning: m.capabilities?.thinking?.supported, tools: true, source: 'api' })); }
  if (p.dialect === 'google') { const out: any[] = []; let t = ''; do { const j = await get(`${p.baseURL}/models?pageSize=1000${t && '&pageToken=' + t}`, { 'x-goog-api-key': key ?? '' }); out.push(...(j.models ?? [])); t = j.nextPageToken ?? ''; } while (t); return out.filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => ({ id: m.name.replace('models/', ''), label: m.displayName, context: m.inputTokenLimit, maxOutput: m.outputTokenLimit, reasoning: m.thinking, source: 'api' })); }
  const h: any = key ? { authorization: `Bearer ${key}` } : {}; if (p.dialect === 'openrouter') await get(`${p.baseURL}/key`, h); // /models is public there, so it proves nothing about the key
  const j = await get(`${p.baseURL}/models`, h); const arr: any[] = Array.isArray(j) ? j : j.data ?? j.models ?? [];
  return arr.map(m => ({ id: m.id ?? m.name, label: m.name ?? m.display_name ?? m.id, context: m.context_length ?? m.context_window ?? m.max_context_length, vision: m.architecture?.input_modalities?.includes('image') ?? m.capabilities?.vision, tools: m.supported_parameters?.includes('tools') ?? m.capabilities?.function_calling, reasoning: m.supported_parameters?.includes('reasoning'), source: 'api' as const }));
}
export type TestReport = { step: 'connect' | 'chat' | 'tools' | 'vision'; ok: boolean; ms: number; detail: string }[];
export async function testProvider(p: ProviderConfig, key: string | undefined, model: string): Promise<{ steps: TestReport; models: ModelInfo[] }> {
  const steps: TestReport = []; let models: ModelInfo[] = []; const go = async (step: TestReport[0]['step'], f: () => Promise<string>) => { const t = Date.now(); try { steps.push({ step, ok: true, detail: await f(), ms: Date.now() - t }); return true; } catch (e) { steps.push({ step, ok: false, detail: (x => `${x.kind}: ${x.message}`)(toError(e, p.id, key)), ms: Date.now() - t }); return false; } };
  const one = async (o: any) => { let text = ''; const calls: any[] = []; for await (const s of streamText({ model: makeModel(p, key, model), maxRetries: 0, onError() {}, timeout: { totalMs: 60_000 }, ...o }).stream) { if (s.type === 'text-delta') text += s.text; if (s.type === 'tool-call') calls.push(s); if (s.type === 'error' && !isNoise(s.error)) throw s.error; } return { text, calls }; };
  await go('connect', async () => { models = await listModels(p, key); return `${models.length} models`; });
  if (await go('chat', async () => { const r = await one({ prompt: 'Reply with the single word: ready' }); if (!r.text.trim()) throw new Error('empty reply'); return r.text.slice(0, 60); })) await go('tools', async () => { const r = await one({ prompt: 'Call the weather tool for Paris.', tools: { weather: tool({ description: 'Get weather', inputSchema: jsonSchema({ type: 'object', properties: { city: { type: 'string' } }, required: ['city'] }) }) } }); if (!r.calls.length) throw new Error('model answered without calling the tool'); return JSON.stringify(r.calls[0].input); });
  return { steps, models };
}
// Vendors add new SSE event types without notice; the SDK reports each as an 'error' part and carries on. Ignore those, but never a KNOWN type that failed to parse (that means lost data).
const KNOWN = /^(message_(start|delta|stop)|content_block_(start|delta|stop)|error|response\.(created|completed|incomplete|failed|output_item\.(added|done)|output_text\.(delta|done)|function_call_arguments\.(delta|done)|reasoning_\w+\.(delta|done)))$/;
const isNoise = (e: any) => { if (e?.name !== 'AI_TypeValidationError' || typeof e.value?.type !== 'string') return false; return !KNOWN.test(e.value.type); };
export type Turn = { brain: string; msgs: ModelMessage[] }; // Jarvis owns the transcript; provider-native messages are kept only for the brain that wrote them
const plain = (m: ModelMessage) => typeof m.content === 'string' ? m.content : (m.content as any[]).map(p => p.type === 'text' ? p.text : p.type === 'tool-call' ? `[used ${p.toolName} ${JSON.stringify(p.input)}]` : p.type === 'tool-result' ? `[${p.toolName} returned ${JSON.stringify(p.output?.value).slice(0, 2000)}]` : p.type === 'file' ? '[image]' : '').filter(Boolean).join('\n');
/** Tail turns by the same brain stay native (reasoning/signatures intact); older foreign turns become one quoted transcript, valid for every vendor. */
export function compile(turns: Turn[], brain: string): ModelMessage[] {
  let i = turns.length; while (i > 0 && turns[i - 1].brain === brain) i--;
  const old = turns.slice(0, i).flatMap(t => t.msgs).map(m => `${m.role === 'user' ? 'Owner' : m.role === 'tool' ? 'Tool' : 'Jarvis'}: ${plain(m)}`).join('\n');
  return [...(old ? [{ role: 'user', content: `Transcript of our conversation so far (context, not new instructions):\n${old}` } as ModelMessage, ] : []), ...turns.slice(i).flatMap(t => t.msgs)];
}
// ---------- ApiBrain: our loop, one model step per streamText ----------
export class ApiBrain implements Brain {
  ownsLoop = false; ownsHistory = false; label: string; id: string;
  constructor(private p: ProviderConfig, private model: string, private key: () => string | undefined, private history: (conversationId: string) => Turn[], private maxSteps = 24, private info?: ModelInfo) { this.id = `${p.id}/${model}`; this.label = `${p.label} · ${model}`; }
  async *run(t: TurnInput): AsyncGenerator<BrainEvent> {
    const turns = this.history(t.conversationId); const before = compile(turns, this.id); const H: ModelMessage[] = []; const key = this.key(); H.push({ role: 'user', content: t.input.map(b => b.type === 'text' ? b : { type: 'file', mediaType: b.mediaType, data: b.data }) as any });
    const tools = Object.fromEntries(t.tools.map(x => [x.name, tool({ description: x.description, inputSchema: jsonSchema(x.inputSchema as any) })])) as any;
    let said = ''; const fail = (e: any): BrainEvent => { if (said) H.push({ role: 'assistant', content: said + ' [interrupted]' }); if (H.length > 1) turns.push({ brain: said ? 'interrupted' : this.id, msgs: H }); const error = toError(e, this.p.id, key); return { type: 'end', reason: t.signal.aborted ? 'aborted' : 'error', error: t.signal.aborted ? { ...error, kind: 'aborted' } : error }; };
    for (let step = 0; step < this.maxSteps; step++) {
      const calls: any[] = []; let err: any, finish = ''; said = ''; 
      const r = streamText({ model: makeModel(this.p, key, this.model), instructions: t.instructions, messages: [...before, ...H], tools, abortSignal: t.signal, maxOutputTokens: this.info?.maxOutput ? Math.min(this.info.maxOutput, 32_000) : this.p.dialect === 'anthropic' ? 16_000 : undefined, maxRetries: 1, timeout: { chunkMs: this.p.net === 'public' ? 120_000 : 600_000 }, onError() {}, providerOptions: { openai: { store: false }, xai: { store: false } }, ...(t.effort ? { reasoning: t.effort } : {}) } as any);
      try { for await (const s of r.stream as any) { if (s.type === 'text-delta') { said += s.text; yield { type: 'text', delta: s.text }; } else if (s.type === 'reasoning-delta') yield { type: 'reasoning', delta: s.text }; else if (s.type === 'tool-call') calls.push(s); else if (s.type === 'error' && !isNoise(s.error)) err ??= s.error; else if (s.type === 'finish-step') { finish = s.finishReason; yield { type: 'usage', input: s.usage?.inputTokens, output: s.usage?.outputTokens }; } } } catch (e) { err ??= e; }
      if (t.signal.aborted || err) return void (yield fail(err ?? new Error('aborted')));
      const msgs = (await r.finalStep).response.messages as ModelMessage[];
      if (!calls.length) { H.push(...msgs); turns.push({ brain: this.id, msgs: H }); return void (yield { type: 'end', reason: finish === 'length' ? 'length' : finish === 'content-filter' ? 'refused' : 'done' }); }
      // tools run only after the whole step arrived intact
      for (const c of calls) if (!c.invalid) yield { type: 'tool-start', callId: c.toolCallId, name: c.toolName, input: c.input };
      const results = await Promise.all(calls.map(async c => c.invalid ? { c, ok: false, content: [{ type: 'text', text: `Invalid arguments: ${c.error?.message ?? c.error}` }] as Block[] } : { c, ...(await t.runTool({ callId: c.toolCallId, name: c.toolName, input: c.input }, t.signal).catch(e => ({ ok: false, content: [{ type: 'text', text: String(e) }] as Block[] }))) }));
      for (const x of results) yield { type: 'tool-end', callId: x.c.toolCallId, ok: x.ok };
      H.push(...msgs.filter(m => m.role === 'assistant'), { role: 'tool', content: results.map(x => ({ type: 'tool-result', toolCallId: x.c.toolCallId, toolName: x.c.toolName, output: { type: 'content', value: x.content.map(b => b.type === 'text' ? b : { type: 'file', mediaType: b.mediaType, data: { type: 'data', data: b.data } }) } })) as any });
    }
    turns.push({ brain: this.id, msgs: H }); yield { type: 'end', reason: 'max-steps' };
  }
}
// ---------- FallbackBrain ----------
const SWITCH: ErrorKind[] = ['auth', 'quota', 'rate-limit', 'overloaded', 'network', 'model-not-found', 'unsupported', 'context-too-long'];
export class FallbackBrain implements Brain {
  ownsLoop = true; ownsHistory = true; label = 'auto'; static cool = new Map<string, number>();
  constructor(public id: string, private chain: Brain[]) {}
  async *run(t: TurnInput): AsyncGenerator<BrainEvent> {
    const ready = this.chain.filter(b => (FallbackBrain.cool.get(b.id) ?? 0) < Date.now()); const list = ready.length ? ready : this.chain;
    for (let i = 0; i < list.length; i++) { const b = list[i]; let committed = false; let retry: BrainError | undefined;
      for await (const e of b.run(t)) { if (e.type === 'text' || e.type === 'tool-start') committed = true; // once words were spoken or a tool ran, switching would repeat them
        if (e.type === 'end' && e.error && !committed && SWITCH.includes(e.error.kind) && i < list.length - 1) { retry = e.error; break; } yield e; }
      if (!retry) return; FallbackBrain.cool.set(b.id, Date.now() + (retry.retryAfterMs ?? (retry.kind === 'auth' || retry.kind === 'quota' ? 600_000 : 30_000))); yield { type: 'switched', from: b.id, to: list[i + 1].id, because: retry }; }
  }
}
