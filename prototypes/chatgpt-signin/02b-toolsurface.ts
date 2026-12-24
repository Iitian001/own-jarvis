/** What tools and instructions does the model really see under each setup? Also checks which dynamic-tool route works. */
import { CodexAppServer } from "./codex-app-server.js";
import { FakeResponses, toolNames } from "./fake-responses.js";
import { assistantOnly, responsesProvider } from "./provider.js";
import { CLIENT, LAB, home, labEnv } from "./lab.js";
const fake = await new FakeResponses().start();
const weather = { type: "function", name: "weather", description: "Current weather", inputSchema: { type: "object", properties: { city: { type: "string" } }, required: ["city"], additionalProperties: false } };
const ns = [{ type: "namespace", name: "jarvis", description: "Jarvis local tools", tools: [weather] }];
const persona = { baseInstructions: "You are Jarvis.", developerInstructions: "Address the owner as sir." };
const cases: [string, object, object][] = [
  ["Codex defaults, gpt-6.2-sol", {}, { model: "gpt-6.2-sol", dynamicTools: ns, ...persona }],
  ["stripped, direct namespace", assistantOnly, { model: "gpt-6.2-sol", dynamicTools: ns, environments: [], ...persona }],
  ["stripped, gpt-5.5", assistantOnly, { model: "gpt-5.5", dynamicTools: ns, environments: [], ...persona }],
  ["stripped, unknown model id", assistantOnly, { model: "some-other-model", dynamicTools: ns, environments: [], ...persona }],
  ["isolatedDynamicTools", {}, { model: "gpt-6.2-sol", dynamicTools: [weather], ephemeral: true, environments: [], isolatedDynamicTools: true, ...persona }],
];
for (const [name, config, params] of cases) {
  const s = new CodexAppServer({ codexHome: home("surface"), client: CLIENT, cwd: `${LAB}/workspace`, env: { ...labEnv(), ACCESS_TOKEN: "t" },
    config: { ...responsesProvider("openai_chatgpt_plan", "ChatGPT plan", fake.url, "ACCESS_TOKEN"), ...config } });
  let called = 0;
  s.handle("item/tool/call", (p) => { called++; return { success: true, contentItems: [{ type: "inputText", text: `21C in ${p.arguments.city}` }] }; });
  await s.start(); fake.requests = [];
  console.log(`\n## ${name}`);
  try {
    const { thread, isolatedDynamicTools } = await s.request("thread/start", { cwd: `${LAB}/workspace`, approvalPolicy: "never", sandbox: "read-only", ...params });
    let text = ""; s.onNotification((n: any) => { if (n.method === "item/agentMessage/delta") text += n.params.delta; if (/warn|error/i.test(n.method)) console.log("  !", n.method, JSON.stringify(n.params).slice(0, 260)); });
    const { turn } = await s.request("turn/start", { threadId: thread.id, input: [{ type: "text", text: '[tool:weather {"city":"London"}]', text_elements: [] }] });
    const end = await s.waitFor("turn/completed", (p) => p.turn.id === turn.id, 30000);
    const b = fake.requests.find((r) => r.method === "POST")!.body;
    console.log("  tools:", toolNames(b).join(", ") || "(none)");
    const exec = (b.input ?? []).filter((i: any) => i.type === "additional_tools").flatMap((i: any) => i.tools).flatMap((t: any) => t.tools ?? [t]).find((t: any) => t.name === "exec");
    if (exec) console.log("  nested in exec:", [...exec.description.matchAll(/^### `([\w-]+)`/gm)].map((m: any) => m[1]).join(", "));
    console.log("  instructions:", JSON.stringify(b.instructions ?? null)?.slice(0, 90), "| dev/user preamble:", b.input.filter((i: any) => i.role && i.content).slice(0, -1).map((i: any) => `${i.role}:${JSON.stringify(i.content).length}`).join(" "), "| bytes", JSON.stringify(b).length);
    console.log("  isolated:", isolatedDynamicTools, "| tool callback fired:", called, "|", end.turn.status, end.turn.error?.message ?? "", "|", JSON.stringify(text));
  } catch (e: any) { console.log("  ERR", e.message); }
  await s.stop();
}
await fake.stop();
