/**
 * Sign in with ChatGPT for a locally hosted app, written from the public protocol docs (no DevKit code):
 * https://developers.openai.com/siwc/token-sharing-open-source/sign-in  Zero dependencies, Node 22+.
 */
import { createHash, createPublicKey, randomBytes, randomUUID, verify as verifySig } from "node:crypto";
import { createServer } from "node:http";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";

export const RESOURCE = "https://api.openai.com/v1";
export const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
const PRODUCTION = {
  issuer: "https://auth.openai.com",
  authorize: "https://auth.openai.com/api/accounts/authorize",
  token: "https://auth.openai.com/api/accounts/oauth/token",
  revoke: "https://auth.openai.com/api/accounts/oauth/revoke",
  jwks: "https://auth.openai.com/.well-known/jwks.json",
};
export type Endpoints = typeof PRODUCTION;
interface Saved {
  hostId: string; clientId?: string; subject?: string; email?: string; name?: string;
  idToken?: string; accessToken?: string; refreshToken?: string; expiresAt?: number; scopes?: string[];
}
export class SiwcError extends Error { constructor(readonly code: string, message: string, readonly needsSignIn = false) { super(message); } }
const b64 = (b: Buffer) => b.toString("base64url");
const TERMINAL = new Set(["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused"]);

export class ChatGPTPlan {
  private data: Saved; private refreshing?: Promise<string>; private readonly file: string;
  constructor(private readonly o: { dir: string; appName: string; endpoints?: Endpoints }) {
    mkdirSync(o.dir, { recursive: true, mode: 0o700 });
    this.file = path.join(o.dir, "chatgpt.json");
    this.data = existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : { hostId: `urn:uuid:${randomUUID()}` };
    this.save();
  }
  private get ep() { return this.o.endpoints ?? PRODUCTION; }
  private save() { const t = `${this.file}.tmp`; writeFileSync(t, JSON.stringify(this.data, null, 2), { mode: 0o600 }); chmodSync(t, 0o600); renameSync(t, this.file); }
  /** Safe to send to the browser: never includes tokens. */
  status() { const d = this.data; return { signedIn: !!d.refreshToken, planUsage: !!d.refreshToken && !!d.scopes?.includes(PLAN_SCOPE), email: d.email, name: d.name, expiresAt: d.expiresAt }; }

  /** Returns the URL to open plus a promise that settles when the browser comes back. Call cancel() to abandon. */
  async beginSignIn(timeoutMs = 10 * 60_000): Promise<{ url: string; done: Promise<void>; cancel: () => void }> {
    const state = b64(randomBytes(32)), nonce = b64(randomBytes(32)), verifier = b64(randomBytes(48));
    const known = this.data.clientId;
    let settle!: { ok: (c: { code: string; clientId: string }) => void; fail: (e: Error) => void };
    const callback = new Promise<{ code: string; clientId: string }>((ok, fail) => { settle = { ok, fail }; });
    const server = createServer((req, res) => {
      const port = (server.address() as AddressInfo).port;
      const u = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
      // Exact Host check stops DNS rebinding; a wrong state is ignored so another page cannot cancel the attempt.
      if (req.method !== "GET" || req.headers.host !== `127.0.0.1:${port}` || u.pathname !== "/auth/callback") { res.writeHead(404).end(); return; }
      if (u.searchParams.get("state") !== state) { res.writeHead(400).end("Unknown sign-in attempt."); return; }
      const page = (t: string) => res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", connection: "close" }).end(`<!doctype html><title>Jarvis</title><p style="font:18px system-ui;margin:3em">${t}</p>`);
      const err = u.searchParams.get("error"), code = u.searchParams.get("code"), issued = u.searchParams.get("client_id") ?? known;
      if (err) { page("Sign-in was not completed. You can close this tab."); return settle.fail(new SiwcError(err, "Sign-in was declined")); }
      if (!code || !issued || issued === "dynamic_agent_client" || (known && issued !== known)) { page("Sign-in failed."); return settle.fail(new SiwcError("invalid_callback", "Callback did not match this registration")); }
      page("Connected. You can close this tab and return to Jarvis."); settle.ok({ code, clientId: issued });
    });
    await new Promise<void>((r, j) => { server.once("error", j); server.listen(0, "127.0.0.1", r); });
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth/callback`;
    const url = new URL(this.ep.authorize);
    const q: Record<string, string | undefined> = {
      client_id: known ?? "dynamic_agent_client", agent_name_hint: known ? undefined : this.o.appName, ext_agent_host_id: this.data.hostId,
      response_type: "code", redirect_uri: redirect, scope: SCOPES, resource: RESOURCE, state, nonce,
      code_challenge_method: "S256", code_challenge: b64(createHash("sha256").update(verifier).digest()),
      id_token_hint: known ? this.data.idToken : undefined, login_hint: known ? this.data.email : undefined,
    };
    for (const [k, v] of Object.entries(q)) if (v) url.searchParams.set(k, v);
    const timer = setTimeout(() => settle.fail(new SiwcError("timeout", "Sign-in timed out")), timeoutMs);
    const done = callback.then(async ({ code, clientId }) => {
      this.data.clientId = clientId; this.save(); // keep the registration even if the one-time code fails
      const t = await this.tokenCall({ grant_type: "authorization_code", client_id: clientId, code, code_verifier: verifier, redirect_uri: redirect, resource: RESOURCE });
      const id = await this.verifyIdToken(t.id_token, clientId, nonce);
      if (this.data.subject && this.data.subject !== id.sub) throw new SiwcError("account_mismatch", "A different ChatGPT account signed in");
      Object.assign(this.data, { subject: id.sub, email: id.email, name: id.name, idToken: t.id_token }); this.adopt(t);
    }).finally(() => { clearTimeout(timer); server.close(); });
    done.catch(() => {});
    return { url: url.href, done, cancel: () => settle.fail(new SiwcError("cancelled", "Sign-in cancelled")) };
  }

  /** A valid access token, refreshing shortly before expiry. Concurrent callers share one refresh (refresh tokens rotate). */
  async accessToken(force = false): Promise<string> {
    const d = this.data;
    if (!d.refreshToken || !d.clientId) throw new SiwcError("signed_out", "Sign in with ChatGPT first", true);
    if (!d.scopes?.includes(PLAN_SCOPE)) throw new SiwcError("plan_usage_not_granted", "ChatGPT plan usage was not allowed", true);
    if (!force && d.accessToken && (d.expiresAt ?? 0) - Date.now() > 120_000) return d.accessToken;
    return this.refreshing ??= (async () => {
      try {
        const t = await this.tokenCall({ grant_type: "refresh_token", client_id: d.clientId!, refresh_token: d.refreshToken!, resource: RESOURCE });
        if (t.id_token) { const id = await this.verifyIdToken(t.id_token, d.clientId!); if (id.sub !== d.subject) throw new SiwcError("account_mismatch", "Refreshed identity changed", true); d.idToken = t.id_token; }
        this.adopt(t); return this.data.accessToken!;
      } catch (e) {
        if (e instanceof SiwcError && TERMINAL.has(e.code)) { this.clearTokens(); throw new SiwcError(e.code, "Your ChatGPT session ended. Sign in again.", true); }
        throw e;
      } finally { this.refreshing = undefined; }
    })();
  }

  /** Returns false when remote revocation could not be confirmed (then tell the owner to disconnect in ChatGPT settings). */
  async signOut(): Promise<boolean> {
    const { refreshToken, clientId } = this.data; let ok = true;
    if (refreshToken && clientId) ok = await fetch(this.ep.revoke, { method: "POST", body: new URLSearchParams({ token: refreshToken, token_type_hint: "refresh_token", client_id: clientId }), signal: AbortSignal.timeout(15_000) }).then((r) => r.ok, () => false);
    this.data.idToken = undefined; this.clearTokens(); return ok;
  }
  private clearTokens() { Object.assign(this.data, { accessToken: undefined, refreshToken: undefined, expiresAt: undefined, scopes: undefined }); this.save(); }
  private adopt(t: any) {
    if (typeof t.access_token !== "string") throw new SiwcError("invalid_token_response", "No access token returned");
    this.data.accessToken = t.access_token; this.data.refreshToken = t.refresh_token ?? this.data.refreshToken;
    this.data.expiresAt = Date.now() + (t.expires_in ?? 3600) * 1000; if (typeof t.scope === "string") this.data.scopes = t.scope.split(" "); this.save();
  }
  private async tokenCall(form: Record<string, string>): Promise<any> {
    const r = await fetch(this.ep.token, { method: "POST", headers: { accept: "application/json" }, body: new URLSearchParams(form), redirect: "error", signal: AbortSignal.timeout(30_000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new SiwcError(typeof j.error === "string" ? j.error : j.error?.code ?? `http_${r.status}`, `Token request failed (${r.status})`);
    return j;
  }
  private async verifyIdToken(jwt: unknown, audience: string, nonce?: string): Promise<{ sub: string; email?: string; name?: string }> {
    const bad = (why: string) => new SiwcError("invalid_id_token", `ID token rejected: ${why}`);
    if (typeof jwt !== "string") throw bad("missing");
    const [h, p, s] = jwt.split("."); const head = JSON.parse(Buffer.from(h, "base64url").toString()), c = JSON.parse(Buffer.from(p, "base64url").toString());
    if (head.alg !== "RS256") throw bad("algorithm");
    const { keys } = await (await fetch(this.ep.jwks, { signal: AbortSignal.timeout(15_000) })).json() as any;
    const jwk = keys.find((k: any) => k.kid === head.kid); if (!jwk) throw bad("unknown key");
    if (!verifySig("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(s, "base64url"))) throw bad("signature");
    if (c.iss !== this.ep.issuer) throw bad("issuer");
    if (![c.aud].flat().includes(audience)) throw bad("audience");
    if (typeof c.exp !== "number" || c.exp * 1000 < Date.now() - 60_000) throw bad("expired");
    if (nonce !== undefined && c.nonce !== nonce) throw bad("nonce");
    if (typeof c.sub !== "string") throw bad("subject");
    return c;
  }
}
