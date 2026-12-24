/**
 * Direct streaming client for any Responses API endpoint, with a local tool loop.
 * Works for: ChatGPT plan via SIWC token, a normal OpenAI API key, and other servers that implement /v1/responses.
 */
export interface Tool { name: string; description: string; parameters: object; run: (args: any, signal: AbortSignal) => Promise<unknown> }
export type Event =
  | { type: "text"; delta: string } | { type: "thinking"; delta: string }
  | { type: "tool_start"; id: string; name: string; args: any } | { type: "tool_end"; id: string; name: string; ok: boolean; output: string }
  | { type: "web_search"; id: string } | { type: "usage"; input: number; output: number; cached: number };
export class ResponsesError extends Error { constructor(readonly status: number, readonly code: string, message: string, readonly requestId?: string) { super(message); }
  get usageLimit() { return this.code === "subscription_sharing_usage_limit_exceeded"; } }

export interface TurnOptions {
  baseUrl: string; token: (force?: boolean) => Promise<string>; model: string; instructions: string;
  /** Full history. Appended to in place: persist it yourself, the server stores nothing (store:false). */
  input: any[]; tools?: Tool[]; effort?: string; webSearch?: boolean; onEvent?: (e: Event) => void; signal?: AbortSignal; maxSteps?: number; cacheKey?: string;
}
async function* sse(body: ReadableStream<Uint8Array>) {
  const dec = new TextDecoder(); let buf = "";
  for await (const chunk of body as any) {
    buf += dec.decode(chunk, { stream: true }).replace(/\r/g, "");
    for (let i; (i = buf.indexOf("\n\n")) >= 0;) {
      const data = buf.slice(0, i).split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
      buf = buf.slice(i + 2);
      if (data && data !== "[DONE]") yield JSON.parse(data);
    }
  }
}
export async function runTurn(o: TurnOptions): Promise<string> {
  const signal = o.signal ?? new AbortController().signal; const emit = o.onEvent ?? (() => {});
  const tools: any[] = o.tools?.length ? [{ type: "namespace", name: "jarvis", description: "Tools on the owner's computer", tools: o.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters, strict: false })) }] : [];
  if (o.webSearch) tools.push({ type: "web_search" });
  let answer = "";
  for (let step = 0; step < (o.maxSteps ?? 24); step++) {
    const post = async (force: boolean) => fetch(`${o.baseUrl}/responses`, {
      method: "POST", signal, redirect: "error", headers: { authorization: `Bearer ${await o.token(force)}`, "content-type": "application/json", accept: "text/event-stream" },
      body: JSON.stringify({ model: o.model, instructions: o.instructions, input: o.input, tools, store: false, stream: true, include: ["reasoning.encrypted_content"], ...(o.effort ? { reasoning: { effort: o.effort, summary: "auto" } } : {}), ...(o.cacheKey ? { prompt_cache_key: o.cacheKey } : {}) }),
    });
    let r = await post(false); if (r.status === 401) { await r.body?.cancel(); r = await post(true); }
    if (!r.ok) { const j: any = await r.json().catch(() => ({})); throw new ResponsesError(r.status, j.error?.code ?? "http_error", j.error?.message ?? j.detail ?? `HTTP ${r.status}`, r.headers.get("x-request-id") ?? undefined); }
    const items: any[] = []; let completed = false;
    for await (const e of sse(r.body!)) {
      if (e.type === "response.output_text.delta") { answer += e.delta; emit({ type: "text", delta: e.delta }); }
      else if (e.type === "response.reasoning_summary_text.delta") emit({ type: "thinking", delta: e.delta });
      else if (e.type === "response.output_item.added" && e.item.type === "web_search_call") emit({ type: "web_search", id: e.item.id });
      else if (e.type === "response.output_item.done") items.push(e.item);
      else if (e.type === "response.failed" || e.type === "error") { const x = e.response?.error ?? e.error ?? e; throw new ResponsesError(r.status, x.code ?? "failed", x.message ?? "Response failed"); }
      else if (e.type === "response.incomplete") throw new ResponsesError(200, "incomplete", e.response?.incomplete_details?.reason ?? "incomplete");
      else if (e.type === "response.completed") { completed = true; const u = e.response.usage; if (u) emit({ type: "usage", input: u.input_tokens, output: u.output_tokens, cached: u.input_tokens_details?.cached_tokens ?? 0 }); }
    }
    if (!completed) throw new ResponsesError(200, "stream_interrupted", "The stream ended early");
    const calls = items.filter((i) => i.type === "function_call");
    const outputs = await Promise.all(calls.map(async (c) => {
      const tool = o.tools?.find((t) => t.name === c.name); let ok = true, output: string, args: any = {};
      try { args = JSON.parse(c.arguments || "{}"); emit({ type: "tool_start", id: c.call_id, name: c.name, args }); if (!tool) throw new Error(`Unknown tool ${c.name}`); const v = await tool.run(args, signal); output = typeof v === "string" ? v : JSON.stringify(v); }
      catch (e) { signal.throwIfAborted(); ok = false; output = `Error: ${e instanceof Error ? e.message : e}`; }
      emit({ type: "tool_end", id: c.call_id, name: c.name, ok, output }); return { type: "function_call_output", call_id: c.call_id, output };
    }));
    o.input.push(...items, ...outputs); // commit only after every tool finished, so an abort never leaves a dangling call
    if (!calls.length) return answer;
  }
  throw new ResponsesError(200, "too_many_steps", "Stopped after too many tool steps");
}
