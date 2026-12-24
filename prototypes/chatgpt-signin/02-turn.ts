/**
 * End-to-end turns against the fake Responses API.
 *   npx tsx client/02-turn.ts isolated   our persona + our tools only (recommended app-server setup)
 *   npx tsx client/02-turn.ts coding     Codex's own agent with shell, sandbox and approvals (DECISION=accept|decline)
 */
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { CodexAppServer } from "./codex-app-server.js";
import { FakeResponses, toolNames } from "./fake-responses.js";
import { responsesProvider } from "./provider.js";
import { CLIENT, LAB, home, labEnv } from "./lab.js";

const mode = process.argv[2] ?? "isolated"; const isolated = mode === "isolated";
const DECISION = process.env.DECISION ?? "decline";
const fake = await new FakeResponses().start();
const s = new CodexAppServer({
  codexHome: home(`turn-${mode}`), client: CLIENT, cwd: `${LAB}/workspace`, env: { ...labEnv(), ACCESS_TOKEN: "fake-siwc-token" },
  transcript: `${LAB}/transcripts/02-turn-${mode}.jsonl`,
  config: responsesProvider("openai_chatgpt_plan", "ChatGPT plan", fake.url, "ACCESS_TOKEN"),
});
s.handle("item/tool/call", (p) => {
  console.log("  <- item/tool/call", JSON.stringify({ tool: p.tool, namespace: p.namespace, arguments: p.arguments }));
  return { success: true, contentItems: [{ type: "inputText", text: JSON.stringify({ temp_c: 21, city: p.arguments.city }) }] };
});
s.handle("item/commandExecution/requestApproval", (p) => { console.log("  <- approval request:", p.command, "| reason:", p.reason, "| available:", JSON.stringify(p.availableDecisions), "->", DECISION); return { decision: DECISION }; });
await s.start();
const trace: string[] = [];
s.onNotification((n: any) => { const i = n.params?.item; trace.push(n.method + (i ? `(${i.type}${i.status ? ":" + i.status : ""})` : "")); });
const weather = { type: "function", name: "weather", description: "Current weather", inputSchema: { type: "object", properties: { city: { type: "string" } }, required: ["city"], additionalProperties: false } };
const { thread, model, sandbox } = await s.request("thread/start", {
  model: "gpt-6.2-sol", cwd: `${LAB}/workspace`, approvalPolicy: "on-request", sandbox: isolated ? "read-only" : "workspace-write",
  baseInstructions: "You are Jarvis, a dry-witted personal assistant. Never claim to be a coding agent.",
  developerInstructions: "Address the owner as 'sir'. Keep answers short.",
  ...(isolated ? { isolatedDynamicTools: true, ephemeral: true, environments: [], dynamicTools: [weather] }
    : { dynamicTools: [{ type: "namespace", name: "jarvis", description: "Jarvis tools", tools: [weather] }] }),
});
console.log("thread", { model, sandbox });
async function turn(input: any[], extra: object = {}, during?: (turnId: string) => void) {
  const from = trace.length; let text = "", deltas = 0;
  const off = s.onNotification((n: any) => { if (n.method === "item/agentMessage/delta" && n.params.threadId === thread.id) { text += n.params.delta; deltas++; } });
  const { turn } = await s.request("turn/start", { threadId: thread.id, input, ...extra });
  const done = s.waitFor("turn/completed", (p) => p.turn.id === turn.id);
  during?.(turn.id);
  const end = await done; off();
  console.log(` => ${end.turn.status}${end.turn.error ? " " + JSON.stringify(end.turn.error) : ""} | ${deltas} deltas | ${JSON.stringify(text.slice(0, 200))}`);
  console.log("    " + trace.slice(from).join(" > ").replace(/(item\/agentMessage\/delta > ){2,}/g, "item/agentMessage/delta xN > "));
  return end.turn;
}
const text = (t: string) => ({ type: "text", text: t, text_elements: [] });
const last = () => fake.requests.at(-1)!.body;
console.log("\n1. plain, effort=high"); await turn([text("hello")], { effort: "high", summary: "concise" });
const r0 = fake.requests.find((r) => r.method === "POST")!;
writeFileSync(`${LAB}/transcripts/02-first-request-${mode}.json`, JSON.stringify({ headers: r0.headers, body: r0.body }, null, 2));
console.log("   store", r0.body.store, "stream", r0.body.stream, "auth", r0.auth, "reasoning", JSON.stringify(r0.body.reasoning), "| tools:", toolNames(r0.body).join(", "));
if (isolated) {
  console.log("\n2. dynamic tool"); await turn([text('[tool:weather {"city":"London"}]')]);
  console.log("   sent back:", JSON.stringify(last().input.filter((i: any) => /call/.test(i.type))));
  console.log("\n3. image"); await turn([text("what is this"), { type: "image", url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" }]);
  console.log("   ", JSON.stringify(last().input.findLast((i: any) => i.role === "user").content).slice(0, 150));
  console.log("\n4. seed history with thread/inject_items");
  await s.request("thread/inject_items", { threadId: thread.id, items: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Earlier: your meeting is at 3." }] }] });
  await turn([text("and then?")]); console.log("   injected item reaches model:", JSON.stringify(last().input).includes("your meeting is at 3"));
  console.log("\n5. structured output"); await turn([text("json please")], { outputSchema: { type: "object", properties: { a: { type: "string" } }, required: ["a"], additionalProperties: false } });
  console.log("   text.format:", JSON.stringify(last().text?.format));
} else {
  const f = `${LAB}/workspace/made.txt`; rmSync(f, { force: true });
  console.log("\n2. dynamic tool from code mode"); await turn([text("[js text(await tools.jarvis__weather({city: 'London'}))]")]);
  console.log("\n3. sandboxed command"); await turn([text("[js const r = await tools.exec_command({cmd: 'echo hi; id -u'}); text(r)]")]);
  console.log("\n4. escalated command, decision =", DECISION);
  await turn([text(`[js text(await tools.exec_command({cmd: 'touch ${f}', sandbox_permissions: 'require_escalated', justification: 'Jarvis wants to create a file'}))]`)]);
  console.log("   file exists:", existsSync(f));
}
console.log("\n6. interrupt"); await turn([text("[slow 200]")], {}, (id) => setTimeout(() => { const t = Date.now(); void s.request("turn/interrupt", { threadId: thread.id, turnId: id }).then(() => console.log("  interrupt ack", Date.now() - t, "ms")); }, 600));
console.log("   upstream request aborted:", fake.aborted);
console.log("\n7. usage limit"); await turn([text("[limit]")]);
console.log("shutdown", await s.stop()); await fake.stop();
