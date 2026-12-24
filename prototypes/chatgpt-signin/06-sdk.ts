/** What @openai/codex-sdk really does: one `codex exec` process per turn, no approvals or custom tools. */
import { Codex } from "@openai/codex-sdk"; import { FakeResponses, toolNames } from "./fake-responses.js"; import { LAB, home, labEnv } from "./lab.js";
const fake = await new FakeResponses().start();
const c = new Codex({ env: { ...process.env, ...labEnv(), CODEX_HOME: home("sdk"), ACCESS_TOKEN: "t" } as any, config: { model_provider: "p", model_providers: { p: { name: "P", base_url: fake.url, env_key: "ACCESS_TOKEN", wire_api: "responses" } } } as any });
const th = c.startThread({ model: "gpt-6.2-sol", skipGitRepoCheck: true, workingDirectory: `${LAB}/workspace`, sandboxMode: "read-only" });
for (const t of ["hi", "again"]) { const t0 = Date.now(); const { events } = await th.runStreamed(t); const k: string[] = []; for await (const e of events) k.push(e.type + ("item" in e ? `(${e.item.type})` : "")); console.log(Date.now() - t0, "ms", k.join(" > ")); }
console.log(toolNames(fake.requests.find((r) => r.method === "POST")!.body).join(", ")); await fake.stop();
