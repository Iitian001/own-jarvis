/** Fake Responses server (HTTP+SSE and WebSocket). Replays PUBLISHED first-token times and speeds; every latency it produces is SIMULATED. */
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { getEncoding } from "js-tiktoken";
const enc = getEncoding("o200k_base"); export const tokens = (s: string) => enc.encode(s);
/** First answer token seconds and tokens/s. artificialanalysis.ai: Luna re-read 24 Dec 2026; Terra from the screen-brain track; fastkey = gpt-oss-120b low on Cerebras. */
export const MODELS: Record<string, { ttft: number; tps: number }> = { "luna-none": { ttft: 1090, tps: 119 }, "luna-low": { ttft: 1900, tps: 116 }, "terra-low": { ttft: 3710, tps: 59 }, "fastkey": { ttft: 1520, tps: 1700 }, zero: { ttft: 0, tps: 1e6 } };
export type Script = (model: string, text: string) => string;
export async function serve(script: Script, jitter = 0) {
  const stats = { calls: 0, cancelled: 0, done: 0, tokens: 0, warm: 0 };
  async function reply(req: any, send: (e: any) => void, gone: () => boolean) {
    const id = "resp_" + Math.random().toString(36).slice(2); if (req.generate === false) { stats.warm++; send({ type: "response.completed", response: { id } }); return; }
    stats.calls++; const m = MODELS[req.model], text = req.input.map((i: any) => typeof i.content === "string" ? i.content : i.content?.[0]?.text ?? "").at(-1) as string;
    const out = script(req.model, text), tk = tokens(out), t0 = performance.now(), first = m.ttft * (1 + jitter * (Math.random() * 2 - 1)); send({ type: "response.created", response: { id } });
    let sent = 0; await new Promise(r => setTimeout(r, first));
    while (sent < tk.length) { if (gone()) { stats.cancelled++; stats.tokens += sent; return; } const due = Math.min(tk.length, 1 + Math.floor((performance.now() - t0 - first) / 1000 * m.tps)); if (due > sent) { send({ type: "response.output_text.delta", delta: enc.decode(tk.slice(sent, due)) }); sent = due; } if (sent < tk.length) await new Promise(r => setTimeout(r, Math.max(1, 1000 / m.tps))); }
    if (gone()) { stats.cancelled++; return; } stats.done++; stats.tokens += sent; send({ type: "response.completed", response: { id } });
  }
  const http = createServer((q, r) => { let b = ""; q.on("data", d => b += d).on("end", () => { r.writeHead(200, { "content-type": "text/event-stream" }); let g = false; r.on("close", () => g = !r.writableFinished); reply(JSON.parse(b), e => r.write(`data: ${JSON.stringify(e)}\n\n`), () => g).then(() => r.end()); }); });
  const wss = new WebSocketServer({ server: http });
  wss.on("connection", ws => ws.on("message", m => { const q = JSON.parse(m.toString()); reply(q, e => ws.readyState === 1 && ws.send(JSON.stringify(e)), () => ws.readyState !== 1); }));
  await new Promise<void>(r => http.listen(0, "127.0.0.1", r)); const port = (http.address() as any).port;
  return { port, stats, close: () => { wss.clients.forEach(c => c.terminate()); http.close(); http.closeAllConnections(); } };
}
