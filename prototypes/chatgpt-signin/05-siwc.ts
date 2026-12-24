/** `probe`: build a real sign-in URL and check, signed out, that OpenAI accepts it. Default: whole flow against a local fake issuer. */
import { createSign, generateKeyPairSync, createHash } from "node:crypto";
import { createServer } from "node:http"; import type { AddressInfo } from "node:net"; import { readFileSync, rmSync, statSync } from "node:fs";
import { ChatGPTPlan, PLAN_SCOPE } from "./siwc.js"; import { runTurn } from "./responses.js"; import { FakeResponses, toolNames } from "./fake-responses.js"; import { LAB } from "./lab.js";
if (process.argv[2] === "probe") {
  const c = new ChatGPTPlan({ dir: `${LAB}/homes/siwc-probe`, appName: "Jarvis" }); const a = await c.beginSignIn(60_000);
  const u = new URL(a.url); console.log(u.origin + u.pathname); for (const [k, v] of u.searchParams) console.log("  ", k, "=", /state|nonce|challenge$|host_id/.test(k) ? "<random>" : v);
  let next: string | null = a.url;
  for (let i = 0; i < 6 && next; i++) { const r: Response = await fetch(next, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0" } }); const l: string | null = r.headers.get("location"); console.log("HTTP", r.status, new URL(next).origin + new URL(next).pathname, l ? "-> " + new URL(l, next).origin + new URL(l, next).pathname + (/[?&]error=/.test(l) ? " ERROR " + new URL(l, next).searchParams.get("error") : "") : ""); next = l ? new URL(l, next).href : null; if (next?.startsWith("http://127")) break; }
  a.cancel(); await a.done.catch((e) => console.log("stopped:", e.code)); process.exit(0);
}
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const seen: any[] = []; let challenge = "", nonce = "", n = 0, valid = "", failRefresh = false;
const jwt = (c: object) => { const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: "k1" })).toString("base64url"), p = Buffer.from(JSON.stringify(c)).toString("base64url"); return `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url")}`; };
const idp = createServer((req, res) => { let b = ""; req.on("data", (d) => b += d); req.on("end", () => {
  const u = new URL(req.url!, base); const json = (s: number, o: any) => res.writeHead(s, { "content-type": "application/json" }).end(JSON.stringify(o));
  if (u.pathname === "/jwks") return json(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256" }] });
  if (u.pathname === "/authorize") { const q = u.searchParams; seen.push({ step: "authorize", client_id: q.get("client_id"), hint: q.get("agent_name_hint"), id_token_hint: !!q.get("id_token_hint") }); challenge = q.get("code_challenge")!; nonce = q.get("nonce")!; const cb = new URL(q.get("redirect_uri")!); cb.searchParams.set("code", "c0de"); cb.searchParams.set("state", q.get("state")!); cb.searchParams.set("client_id", "oaiapp_test"); return res.writeHead(302, { location: cb.href }).end(); }
  const f = new URLSearchParams(b); seen.push({ step: u.pathname, grant: f.get("grant_type"), client_id: f.get("client_id") });
  if (u.pathname === "/revoke") return res.writeHead(200).end();
  if (f.get("grant_type") === "authorization_code" && createHash("sha256").update(f.get("code_verifier")!).digest("base64url") !== challenge) return json(400, { error: "invalid_grant" });
  if (f.get("grant_type") === "refresh_token" && (failRefresh || f.get("refresh_token") !== valid)) return json(400, { error: "refresh_token_reused" });
  n++; valid = `refresh-${n}`; json(200, { access_token: `access-${n}`, refresh_token: valid, expires_in: 3600, token_type: "Bearer", scope: `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`, id_token: jwt({ iss: base, aud: "oaiapp_test", sub: "user-1", email: "owner@example.com", name: "Owner", nonce, exp: Date.now() / 1000 + 3600 }) });
}); });
await new Promise<void>((r) => idp.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${(idp.address() as AddressInfo).port}`;
const fake = await new FakeResponses().start(); const dir = `${LAB}/homes/siwc-fake`; rmSync(dir, { recursive: true, force: true });
const make = () => new ChatGPTPlan({ dir, appName: "Jarvis", endpoints: { issuer: base, authorize: `${base}/authorize`, token: `${base}/token`, revoke: `${base}/revoke`, jwks: `${base}/jwks` } });
let me = make(); console.log("before", me.status());
let a = await me.beginSignIn();
const wrong = await fetch(new URL(a.url).searchParams.get("redirect_uri") + "?state=evil&code=x"); console.log("forged callback ->", wrong.status);
const page = await fetch(a.url); await a.done; console.log("browser page:", (await page.text()).match(/<p[^>]*>(.*?)</)![1]); console.log("after", me.status());
if (process.platform !== "win32") console.log("file mode", (statSync(`${dir}/chatgpt.json`).mode & 0o777).toString(8));
me = make(); console.log("restart keeps session", me.status().planUsage);
const turn = (text: string, input: any[] = [], extra = {}) => { input.push({ role: "user", content: [{ type: "input_text", text }] }); const ev: string[] = []; return runTurn({ baseUrl: fake.url, token: (f) => me.accessToken(f), model: "gpt-6.2-sol", instructions: "You are Jarvis.", input, effort: "low", webSearch: true, tools: [{ name: "weather", description: "Weather", parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"], additionalProperties: false }, run: async ({ city }) => ({ city, temp_c: 21 }) }], onEvent: (e) => ev.push(e.type === "text" ? "text" : e.type), ...extra }).then((t) => ({ t, ev, input })); };
const one = await turn('[tool:weather {"city":"London"}]'); console.log("turn:", one.t, "|", one.ev.join(" > ")); const rq = fake.requests.at(-1)!; console.log("  sent tools:", toolNames(rq.body).join(", "), "| auth", rq.auth, "| store", rq.body.store, "| history items", one.input.map((i) => i.type ?? i.role).join(","));
const toks = await Promise.all(Array.from({ length: 10 }, () => me.accessToken(true))); console.log("10 concurrent forced refreshes ->", new Set(toks).size, "token,", seen.filter((s) => s.grant === "refresh_token").length, "refresh call");
const many = await Promise.all(Array.from({ length: 100 }, (_, i) => turn(`[tool:weather {"city":"${i}"}]`))); console.log("100 parallel turns ok:", many.every((m, i) => m.t.includes(`"city":"${i}"`)), "| peak", fake.peak);
const ac = new AbortController(); setTimeout(() => ac.abort(), 400); console.log("abort:", await turn("[slow 100]", [], { signal: ac.signal }).catch((e) => e.name));
console.log("limit:", await turn("[limit]").catch((e) => ({ status: e.status, code: e.code, usageLimit: e.usageLimit })));
failRefresh = true; console.log("dead refresh token:", await me.accessToken(true).catch((e) => ({ code: e.code, needsSignIn: e.needsSignIn })), me.status().signedIn); failRefresh = false;
a = await me.beginSignIn(); await fetch(a.url); await a.done; console.log("re-sign-in reuses client:", JSON.stringify(seen.findLast((s) => s.step === "authorize")));
console.log("sign out revoked:", await me.signOut(), me.status(), "| tokens on disk:", /access-|refresh-/.test(readFileSync(`${dir}/chatgpt.json`, "utf8")));
idp.closeAllConnections(); idp.close(); await fake.stop();
