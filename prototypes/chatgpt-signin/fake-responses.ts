/**
 * Local stand-in for POST /v1/responses (SSE). Scripted by markers in the latest user message:
 *   [tool:NAME {json}]   call a function tool once (namespace looked up from the request), then answer with its output
 *   [js CODE]            call the code-mode `exec` custom tool with JavaScript
 *   [shell CMD]          call exec_command      [slow N]  stream N deltas 50 ms apart      [limit] 429
 * Every request body is kept in `requests` so tests can see exactly what a client sends.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { zstdDecompressSync } from "node:zlib";

export interface Captured { method: string; path: string; auth?: string; headers: Record<string, any>; body: any }
export class FakeResponses {
  requests: Captured[] = []; active = 0; peak = 0; aborted = 0; private seq = 0; private server!: Server; url = "";
  async start() {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        let raw = Buffer.concat(chunks);
        if (req.headers["content-encoding"] === "zstd") raw = Buffer.from(zstdDecompressSync(raw));
        const body = raw.length ? JSON.parse(raw.toString()) : null;
        this.requests.push({ method: req.method!, path: req.url!, auth: req.headers.authorization, headers: req.headers, body });
        if (req.method === "POST" && req.url!.startsWith("/v1/responses")) return void this.respond(body, res);
        if (req.url!.startsWith("/v1/models")) { res.setHeader("content-type", "application/json"); return void res.end(JSON.stringify({ models: [{ slug: "fake-1", display_name: "Fake 1", visibility: "list" }], object: "list", data: [{ id: "fake-1", object: "model" }] })); }
        res.statusCode = 404; res.end("{}");
      });
    });
    await new Promise<void>((r) => this.server.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
    return this;
  }
  stop() { this.server.closeAllConnections(); return new Promise((r) => this.server.close(r)); }

  private async respond(body: any, res: import("node:http").ServerResponse) {
    const input: any[] = body.input ?? [];
    const lastUser = input.findLastIndex((i) => i.role === "user");
    const text = JSON.stringify(input[lastUser]?.content ?? "").replace(/\\"/g, '"');
    const outputs = input.slice(lastUser + 1).filter((i) => /_call_output$/.test(i.type));
    if (text.includes("[limit]")) {
      res.writeHead(429, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: { type: "usage_limit_reached", code: "subscription_sharing_usage_limit_exceeded", message: "limit", param: null } }));
    }
    this.active++; this.peak = Math.max(this.peak, this.active);
    let gone = false;
    res.on("close", () => { this.active--; if (!res.writableFinished) { gone = true; this.aborted++; } });
    res.writeHead(200, { "content-type": "text/event-stream" });
    const id = `resp_${++this.seq}`; let sn = 0;
    const ev = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: sn++, ...data })}\n\n`);
    const base = { id, object: "response", model: body.model, status: "in_progress", output: [] as any[] };
    ev("response.created", { response: base });
    const output: any[] = [];
    const rid = `rs_${this.seq}`;
    ev("response.output_item.added", { output_index: 0, item: { id: rid, type: "reasoning", summary: [] } });
    ev("response.reasoning_summary_part.added", { item_id: rid, output_index: 0, summary_index: 0, part: { type: "summary_text", text: "" } });
    ev("response.reasoning_summary_text.delta", { item_id: rid, output_index: 0, summary_index: 0, delta: "**Thinking** about it" });
    const reasoning = { id: rid, type: "reasoning", summary: [{ type: "summary_text", text: "**Thinking** about it" }], encrypted_content: "ZmFrZQ==" };
    ev("response.output_item.done", { output_index: 0, item: reasoning }); output.push(reasoning);

    const tool = text.match(/\[tool:([\w-]+) (\{.*?\})\]/), shell = text.match(/\[shell ([^\]]+)\]/);
    const js = text.match(/\[js (.*)\]"/);
    if (js && !outputs.length) {
      const ns = this.namespaceOf(body, "exec");
      const item = { id: `ctc_${this.seq}`, type: "custom_tool_call", status: "completed", call_id: `call_${this.seq}`, name: "exec", input: js[1], ...(ns ? { namespace: ns } : {}) };
      ev("response.output_item.added", { output_index: 1, item: { ...item, input: "", status: "in_progress" } });
      ev("response.custom_tool_call_input.delta", { item_id: item.id, output_index: 1, delta: js[1] });
      ev("response.output_item.done", { output_index: 1, item }); output.push(item);
    } else if ((tool || shell) && !outputs.length) {
      const name = tool ? tool[1] : "exec_command";
      const ns = this.namespaceOf(body, name);
      const args = tool ? tool[2] : JSON.stringify({ cmd: shell![1].replace(/\\\\/g, "\\"), ...(text.includes("[escalate]") ? { sandbox_permissions: "require_escalated", justification: "Jarvis needs this" } : {}) });
      const item = { id: `fc_${this.seq}`, type: "function_call", status: "completed", call_id: `call_${this.seq}`, name, arguments: args, ...(ns ? { namespace: ns } : {}) };
      ev("response.output_item.added", { output_index: 1, item: { ...item, arguments: "", status: "in_progress" } });
      ev("response.function_call_arguments.delta", { item_id: item.id, output_index: 1, delta: args });
      ev("response.function_call_arguments.done", { item_id: item.id, output_index: 1, arguments: args });
      ev("response.output_item.done", { output_index: 1, item }); output.push(item);
    } else {
      const slow = text.match(/\[slow (\d+)\]/);
      const last = outputs.at(-1)?.output;
      const words = slow ? Array.from({ length: +slow[1] }, (_, i) => `tick${i} `)
        : outputs.length ? ["The tool said: ", typeof last === "string" ? last : JSON.stringify(last)] : ["Good ", "evening, ", "sir."];
      const mid = `msg_${this.seq}`;
      ev("response.output_item.added", { output_index: 1, item: { id: mid, type: "message", role: "assistant", status: "in_progress", content: [] } });
      ev("response.content_part.added", { item_id: mid, output_index: 1, content_index: 0, part: { type: "output_text", text: "", annotations: [] } });
      for (const w of words) {
        if (gone) return;
        ev("response.output_text.delta", { item_id: mid, output_index: 1, content_index: 0, delta: w });
        if (slow) await new Promise((r) => setTimeout(r, 50));
      }
      const item = { id: mid, type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: words.join(""), annotations: [] }] };
      ev("response.output_text.done", { item_id: mid, output_index: 1, content_index: 0, text: words.join("") });
      ev("response.output_item.done", { output_index: 1, item }); output.push(item);
    }
    ev("response.completed", { response: { ...base, status: "completed", output, usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 0 }, output_tokens: 20, output_tokens_details: { reasoning_tokens: 5 }, total_tokens: 120 } } });
    res.end();
  }
  /** Tools may be top level, inside a namespace, or inside an `additional_tools` input item. */
  private namespaceOf(body: any, name: string): string | undefined {
    const all = [...(body.tools ?? []), ...(body.input ?? []).filter((i: any) => i.type === "additional_tools").flatMap((i: any) => i.tools ?? [])];
    return all.find((t) => t.type === "namespace" && t.tools?.some((x: any) => x.name === name))?.name;
  }
}
/** Compact listing of the tools in a request, wherever they sit. */
export const toolNames = (body: any): string[] => {
  const flat = (ts: any[], pre = ""): string[] => ts.flatMap((t) => t.type === "namespace" ? flat(t.tools, `${pre}${t.name}.`) : [`${pre}${t.name ?? t.type}`]);
  return [...flat(body.tools ?? []), ...(body.input ?? []).filter((i: any) => i.type === "additional_tools").flatMap((i: any) => flat(i.tools ?? [], "additional:"))];
};
