/** MCP tools + approvals, hosted web search request shape, command-backed token refresh without restart, resume after restart. */
import { writeFileSync, existsSync, rmSync } from "node:fs";
import { CodexAppServer, type CodexOptions } from "./codex-app-server.js";
import { FakeResponses, toolNames } from "./fake-responses.js";
import { assistantOnly, responsesProvider } from "./provider.js";
import { CLIENT, LAB, home, labEnv } from "./lab.js";
const fake = await new FakeResponses().start(); const msg = (t: string) => [{ type: "text", text: t, text_elements: [] }];
const boot = async (h: string, config: NonNullable<CodexOptions["config"]>, env = {}) => { const s = new CodexAppServer({ codexHome: home(h), client: CLIENT, cwd: `${LAB}/workspace`, env: { ...labEnv(), ACCESS_TOKEN: "t1", ...env }, config, transcript: `${LAB}/transcripts/04-${h}.jsonl` }); await s.start(); return s; };
const run = async (s: CodexAppServer, id: string, t: string, extra = {}) => { let text = ""; const off = s.onNotification((n: any) => { if (n.method === "item/agentMessage/delta" && n.params.threadId === id) text += n.params.delta; }); const { turn } = await s.request("turn/start", { threadId: id, input: msg(t), ...extra }); const e = await s.waitFor("turn/completed", (p) => p.turn.id === turn.id); off(); return `${e.turn.status} ${e.turn.error?.message ?? ""} ${JSON.stringify(text)}`; };
const base = { model: "gpt-6.2-sol", cwd: `${LAB}/workspace`, sandbox: "read-only", baseInstructions: "You are Jarvis.", developerInstructions: "Brief." };
const prov = responsesProvider("p", "P", fake.url, "ACCESS_TOKEN")!;

console.log("## MCP stdio server");
{
  const s = await boot("mcp", { ...prov, ...assistantOnly, "features.code_mode.direct_only_tool_namespaces": ["mcp__jarvis"], "mcp_servers.jarvis.command": process.execPath, "mcp_servers.jarvis.args": [`${LAB}/client/mcp-server.mjs`], "mcp_servers.jarvis.required": true });
  let answer: any = { action: "decline", content: null };
  s.handle("mcpServer/elicitation/request", (p) => { console.log("  <- elicitation", JSON.stringify({ mode: p.mode, message: p.message, _meta: p._meta }).slice(0, 420), "->", answer.action); return answer; });
  const { thread } = await s.request("thread/start", { ...base, approvalPolicy: "on-request", environments: [] });
  console.log("  read-only:", await run(s, thread.id, "[tool:clock_in {}]")); console.log("  tools:", toolNames(fake.requests.find((r) => r.method === "POST")!.body).join(", "));
  console.log("  destructive, declined:", await run(s, thread.id, '[tool:delete_thing {"id":"7"}]'));
  answer = { action: "accept", content: {} };
  console.log("  destructive, accepted:", await run(s, thread.id, '[tool:delete_thing {"id":"7"}]'));
  await s.stop();
}
console.log("## hosted web search request shape");
for (const model of ["gpt-6.2-sol", "gpt-5.5"]) {
  fake.requests = []; const s = await boot("web", { ...prov, ...assistantOnly, web_search: "live" });
  const { thread } = await s.request("thread/start", { ...base, model, approvalPolicy: "never", ephemeral: true, environments: [] });
  await run(s, thread.id, "hi"); const b = fake.requests.find((r) => r.method === "POST")!.body;
  const flat = [...(b.tools ?? []), ...b.input.filter((i: any) => i.type === "additional_tools").flatMap((i: any) => i.tools)];
  console.log(`  ${model}:`, toolNames(b).join(", "), "|", JSON.stringify(flat.filter((t: any) => /web/.test(t.type + t.name))).slice(0, 300)); await s.stop();
}
console.log("## command-backed token: rotate without restarting app-server");
{
  const tok = `${LAB}/tmp/token.txt`; writeFileSync(tok, "token-A"); fake.requests = [];
  const { "model_providers.p.env_key": _, ...p } = prov;
  const s = await boot("cmdauth", { ...p, "model_providers.p.auth.command": process.execPath, "model_providers.p.auth.args": ["-e", "process.stdout.write(require('fs').readFileSync(process.argv[1],'utf8'))", tok], "model_providers.p.auth.refresh_interval_ms": 1000 });
  const { thread } = await s.request("thread/start", { ...base, approvalPolicy: "never", ephemeral: true, isolatedDynamicTools: true, environments: [], dynamicTools: [] });
  await run(s, thread.id, "one"); writeFileSync(tok, "token-B"); await new Promise((r) => setTimeout(r, 1300)); await run(s, thread.id, "two");
  console.log("  auth headers seen:", fake.requests.filter((r) => r.method === "POST").map((r) => r.auth)); await s.stop(); rmSync(tok);
}
console.log("## resume a stored thread in a new process with a new env token");
{
  let s = await boot("resume", { ...prov, ...assistantOnly });
  const dynamicTools = [{ type: "namespace", name: "jarvis", description: "J", tools: [{ type: "function", name: "ping", description: "Ping", inputSchema: { type: "object", properties: {}, additionalProperties: false } }] }];
  const { thread } = await s.request("thread/start", { ...base, approvalPolicy: "never", environments: [], dynamicTools }); await run(s, thread.id, "remember the number 42"); await s.stop();
  s = await boot("resume", { ...prov, ...assistantOnly }, { ACCESS_TOKEN: "t2" }); s.handle("item/tool/call", () => ({ success: true, contentItems: [{ type: "inputText", text: "pong" }] }));
  await s.request("thread/resume", { threadId: thread.id, excludeTurns: true }); console.log("  after resume:", await run(s, thread.id, "[tool:ping {}]"));
  const last = fake.requests.at(-1)!; console.log("  auth", last.auth, "| history kept:", JSON.stringify(last.body.input).includes("number 42")); await s.stop();
}
console.log("## sandbox really blocks writes outside the workspace");
{
  const s = await boot("sandbox", prov); const bad = `/root/jarvis-sandbox-test`;
  const { thread } = await s.request("thread/start", { ...base, sandbox: "workspace-write", approvalPolicy: "never" });
  console.log("  ", (await run(s, thread.id, `[js text(await tools.exec_command({cmd: 'touch ${bad}; echo exit=$?; touch inside.txt && echo inside-ok; curl -sm3 https://example.com -o /dev/null; echo curl=$?'}))]`)).slice(0, 700)); console.log("   outside file exists:", existsSync(bad)); await s.stop();
}
await fake.stop();
