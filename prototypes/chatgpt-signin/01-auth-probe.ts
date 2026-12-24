/** Start, handshake, read account state, begin both ChatGPT logins, stop at the URL/code, cancel, logout, shut down. */
import { CodexAppServer } from "./codex-app-server.js";
import { CLIENT, LAB, home, labEnv } from "./lab.js";
const s = new CodexAppServer({ codexHome: home("auth"), client: CLIENT, env: labEnv(), transcript: `${LAB}/transcripts/01-auth.jsonl` });
const attempt = async (name: string, f: () => Promise<any>, show = (x: any) => JSON.stringify(x).slice(0, 700)) => {
  try { console.log(`OK   ${name}: ${show(await f())}`); } catch (e: any) { console.log(`ERR  ${name}: [${e.code}] ${e.message}`); }
};
console.log("init", await s.start());
await attempt("account/read", () => s.request("account/read", { refreshToken: false }));
await attempt("account/rateLimits/read", () => s.request("account/rateLimits/read"));
await attempt("account/usage/read", () => s.request("account/usage/read"));
await attempt("model/list", () => s.request("model/list", { includeHidden: false }), (r) => r.data.map((m: any) =>
  `\n   ${m.model}${m.isDefault ? "*" : ""} in=${m.inputModalities} efforts=${m.supportedReasoningEfforts.map((e: any) => e.reasoningEffort)} default=${m.defaultReasoningEffort} tiers=${m.serviceTiers.map((t: any) => t.id)}`).join(""));
await attempt("modelProvider/list", () => s.request("modelProvider/list", {}));
await attempt("modelProvider/capabilities/read", () => s.request("modelProvider/capabilities/read", {}));
await attempt("browser login", async () => {
  const r = await s.request("account/login/start", { type: "chatgpt" });
  const u = new URL(r.authUrl);
  console.log("   authUrl host/path:", u.origin + u.pathname);
  for (const [k, v] of u.searchParams) console.log(`     ${k} = ${/state|challenge$/.test(k) ? "<random>" : v}`);
  const done = s.waitFor("account/login/completed", (p) => p.loginId === r.loginId, 15000);
  console.log("   cancel:", await s.request("account/login/cancel", { loginId: r.loginId }));
  return done;
});
await attempt("device-code login", async () => {
  const r = await s.request("account/login/start", { type: "chatgptDeviceCode" });
  console.log("   verificationUrl:", r.verificationUrl, "| userCode shape:", r.userCode.replace(/[A-Z0-9]/g, "X"));
  const done = s.waitFor("account/login/completed", (p) => p.loginId === r.loginId, 15000);
  console.log("   cancel:", await s.request("account/login/cancel", { loginId: r.loginId }));
  return done;
});
await attempt("account/logout", () => s.request("account/logout"));
console.log("shutdown", await s.stop());
