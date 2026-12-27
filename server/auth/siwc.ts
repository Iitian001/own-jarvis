/**
 * "Sign in with ChatGPT" for an app that runs on the owner's own computer, written from OpenAI's public pages:
 * https://developers.openai.com/siwc/token-sharing-open-source/sign-in
 * Tokens are kept by `keep` (encrypted storage). They never go to the page, a log or a model.
 */
import { createHash, createPublicKey, randomBytes, randomUUID, verify, type JsonWebKey } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { netWords } from '../../scripts/way.mjs';

const RESOURCE = 'https://api.openai.com/v1';
export const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
export const OPENAI = {
  issuer: 'https://auth.openai.com', authorize: 'https://auth.openai.com/api/accounts/authorize', token: 'https://auth.openai.com/api/accounts/oauth/token',
  revoke: 'https://auth.openai.com/api/accounts/oauth/revoke', jwks: 'https://auth.openai.com/.well-known/jwks.json',
};
export type Endpoints = typeof OPENAI;
/** Not secret: who is signed in. */
export type Profile = { hostId: string; clientId?: string; subject?: string; email?: string; name?: string; scopes?: string[]; expiresAt?: number };
export type Tokens = { idToken?: string; accessToken?: string; refreshToken?: string };
export type Keep = { load(): { profile?: Profile; tokens?: Tokens }; /** both or neither */ save(p: Profile, t: Tokens): void };
export class SignInError extends Error { override name = 'SignInError'; readonly code: string; readonly again: boolean; constructor(code: string, message: string, again = false) { super(message); this.code = code; this.again = again; } }

const b64 = (b: Buffer) => b.toString('base64url');
/** The refresh token is dead; only a new sign-in helps. */
const DEAD = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);
type TokenReply = { access_token?: unknown; refresh_token?: string; id_token?: string; expires_in?: number; scope?: string; error?: unknown };
type Claims = { sub: string; email?: string; name?: string };

export class ChatGptAccount {
  private keep: Keep; private ep: Endpoints; private p: Profile; private t: Tokens; private refreshing?: Promise<string>; private keys: (JsonWebKey & { kid?: string })[] = [];
  constructor(keep: Keep, ep: Endpoints = OPENAI) { this.keep = keep; this.ep = ep; const x = keep.load(); this.p = x.profile ?? { hostId: `urn:uuid:${randomUUID()}` }; this.t = x.tokens ?? {}; if (!x.profile) this.save(); }
  private save(): void { this.keep.save(this.p, this.t); }
  get signedIn(): boolean { return !!this.t.refreshToken; }
  get planAllowed(): boolean { return this.signedIn && !!this.p.scopes?.includes(PLAN_SCOPE); }
  get account(): string | undefined { return this.p.email ?? this.p.name; }
  get expiresAt(): number { return this.p.expiresAt ?? 0; }

  /** Opens the callback listener and gives the address to open in the browser. `done` settles when the browser comes back. */
  async begin(o: { another?: boolean; timeoutMs?: number } = {}): Promise<{ url: string; done: Promise<void>; cancel(): void }> {
    const state = b64(randomBytes(32)), nonce = b64(randomBytes(32)), verifier = b64(randomBytes(48));
    const known = o.another ? undefined : this.p.clientId, subject = o.another ? undefined : this.p.subject;
    let settle!: { ok: (c: { code: string; clientId: string }) => void; fail: (e: Error) => void };
    const callback = new Promise<{ code: string; clientId: string }>((ok, fail) => { settle = { ok, fail }; });
    const server = createServer((q, s) => {
      const port = (server.address() as AddressInfo | null)?.port, u = new URL(q.url ?? '/', `http://127.0.0.1:${port}`);
      // The exact Host stops DNS rebinding. A wrong state is ignored, so another page cannot cancel the attempt.
      if (q.method !== 'GET' || q.headers.host !== `127.0.0.1:${port}` || u.pathname !== '/auth/callback') { s.writeHead(404).end(); return; }
      if (u.searchParams.get('state') !== state) { s.writeHead(400).end('Unknown sign-in attempt.'); return; }
      const page = (t: string) => s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", connection: 'close' }).end(`<!doctype html><html lang="en"><title>Jarvis</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0f14;color:#e8eef4;font:20px system-ui,sans-serif"><p>${t}</p></body></html>`);
      const err = u.searchParams.get('error'), code = u.searchParams.get('code'), issued = u.searchParams.get('client_id') ?? known;
      if (err) { page('Sign-in was not finished. You can close this tab.'); return settle.fail(new SignInError(err, err === 'access_denied' ? 'You did not allow it, so nothing changed.' : 'ChatGPT stopped the sign-in.')); }
      if (!code || !issued || issued === 'dynamic_agent_client' || (known && issued !== known)) { page('Sign-in failed. You can close this tab.'); return settle.fail(new SignInError('invalid_callback', 'The answer from ChatGPT did not match this sign-in. Try again.')); }
      page('Connected. You can close this tab and go back to Jarvis.'); settle.ok({ code, clientId: issued });
    });
    await new Promise<void>((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth/callback`, url = new URL(this.ep.authorize);
    const q: Record<string, string | undefined> = {
      client_id: known ?? 'dynamic_agent_client', agent_name_hint: known ? undefined : 'Jarvis', ext_agent_host_id: this.p.hostId, response_type: 'code', redirect_uri: redirect, scope: SCOPES, resource: RESOURCE, state, nonce,
      code_challenge_method: 'S256', code_challenge: b64(createHash('sha256').update(verifier).digest()), id_token_hint: known ? this.t.idToken : undefined, login_hint: known ? this.p.email : undefined,
      prompt: known && this.p.scopes && !this.p.scopes.includes(PLAN_SCOPE) ? 'consent' : undefined,
    };
    for (const [k, v] of Object.entries(q)) if (v) url.searchParams.set(k, v);
    const timer = setTimeout(() => settle.fail(new SignInError('timeout', 'The sign-in took too long. Try again.')), o.timeoutMs ?? 10 * 60_000); timer.unref();
    const done = callback.then(async ({ code, clientId }) => {
      const t = await this.call({ grant_type: 'authorization_code', client_id: clientId, code, code_verifier: verifier, redirect_uri: redirect, resource: RESOURCE });
      const id = await this.identity(t.id_token, clientId, nonce);
      if (subject && subject !== id.sub) {
        if (this.signedIn) throw new SignInError('account_mismatch', 'That is a different ChatGPT account. Sign out first to change accounts.');
        this.p = { hostId: this.p.hostId }; this.t = {}; this.save(); throw new SignInError('account_mismatch', 'That is a different ChatGPT account. Press the button once more to connect it.');
      }
      this.p = { hostId: this.p.hostId, clientId, subject: id.sub, email: id.email, name: id.name }; this.t = { idToken: t.id_token }; this.adopt(t);
    }).finally(() => { clearTimeout(timer); server.close(); server.closeIdleConnections(); });
    done.catch(() => {}); return { url: url.href, done, cancel: () => settle.fail(new SignInError('cancelled', 'Sign-in cancelled.')) };
  }

  /** Refresh tokens work once, so everybody waits for the same refresh. */
  async accessToken(signal?: AbortSignal, force = false): Promise<string> {
    if (!this.signedIn || !this.p.clientId) throw new SignInError('signed_out', 'Sign in with ChatGPT first.', true);
    if (!this.planAllowed) throw new SignInError('plan_not_allowed', 'You signed in, but did not allow Jarvis to use your ChatGPT plan. Sign in again and allow it.', true);
    if (!force && this.t.accessToken && this.expiresAt - Date.now() > 120_000) return this.t.accessToken;
    this.refreshing ??= this.refresh().finally(() => { this.refreshing = undefined; });
    const r = this.refreshing; if (!signal) return r;
    signal.throwIfAborted(); return new Promise((ok, no) => { const stop = () => no(signal.reason as Error); signal.addEventListener('abort', stop, { once: true }); r.then(ok, no).finally(() => signal.removeEventListener('abort', stop)); });
  }
  private async refresh(): Promise<string> {
    const clientId = this.p.clientId!, before = this.t.refreshToken!;
    try {
      const t = await this.call({ grant_type: 'refresh_token', client_id: clientId, refresh_token: before, resource: RESOURCE });
      if (this.t.refreshToken !== before) throw new SignInError('signed_out', 'You signed out.', true);
      if (t.id_token) { const id = await this.identity(t.id_token, clientId); if (id.sub !== this.p.subject) throw new SignInError('account_mismatch', 'The account changed. Sign in again.', true); }
      this.adopt(t); return this.t.accessToken!;
    } catch (e) {
      if (e instanceof SignInError && DEAD.has(e.code)) { if (this.t.refreshToken === before) this.clear(); throw new SignInError(e.code, 'Your ChatGPT sign-in has ended. Sign in again.', true); }
      throw e;
    }
  }
  /** False when ChatGPT did not confirm it; then the owner can disconnect Jarvis in ChatGPT's settings. */
  async signOut(): Promise<boolean> {
    const { refreshToken } = this.t, { clientId } = this.p; this.t = {}; this.clear(); // gone here first, whatever the network does
    if (!refreshToken || !clientId) return true;
    return fetch(this.ep.revoke, { method: 'POST', redirect: 'error', body: new URLSearchParams({ token: refreshToken, token_type_hint: 'refresh_token', client_id: clientId }), signal: AbortSignal.timeout(15_000) }).then((r) => r.ok, () => false);
  }
  private clear(): void { this.t = this.t.idToken ? { idToken: this.t.idToken } : {}; this.p = { ...this.p, scopes: undefined, expiresAt: undefined }; this.save(); }
  private adopt(t: TokenReply): void {
    if (typeof t.access_token !== 'string') throw new SignInError('invalid_token_response', 'ChatGPT did not finish the sign-in. Try again.');
    this.t = { idToken: t.id_token ?? this.t.idToken, accessToken: t.access_token, refreshToken: t.refresh_token ?? this.t.refreshToken };
    this.p = { ...this.p, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000, ...(typeof t.scope === 'string' ? { scopes: t.scope.split(' ') } : {}) }; this.save();
  }
  /** A refresh token is used up the moment the server reads it. So a slow answer is waited for: thrown away, it would sign the owner out. Who needs the token has a limit of its own. */
  private async call(form: Record<string, string>): Promise<TokenReply> {
    let r: Response, raw: string; try { r = await fetch(this.ep.token, { method: 'POST', headers: { accept: 'application/json' }, body: new URLSearchParams(form), redirect: 'error', signal: AbortSignal.timeout(90_000) }); raw = await r.text(); } catch (e) { throw new SignInError('network', `I cannot reach ChatGPT. ${netWords(e) ?? 'Check the internet connection.'}`, false); }
    let j: TokenReply | undefined; try { j = JSON.parse(raw) as TokenReply; } catch { throw new SignInError('network', 'Something in this network answers instead of ChatGPT. If it wants a sign-in, open any page in your browser and sign in there. Then try again.', false); } if (r.ok) return j;
    const e = j.error, code = typeof e === 'string' ? e : String((e as { code?: string } | undefined)?.code ?? `http_${r.status}`); throw new SignInError(code, `ChatGPT did not accept the sign-in (${code}).`);
  }
  /** OpenAI's public key with this name. Null: the list cannot be read now, after three tries. */
  private async keyFor(kid?: string): Promise<(JsonWebKey & { kid?: string }) | null | undefined> {
    const known = () => this.keys.find((k) => k.kid === kid); if (known()) return known();
    for (let i = 0; i < 3; i++) { if (i) await new Promise((r) => setTimeout(r, 400 * i)); try { const r = await fetch(this.ep.jwks, { redirect: 'error', signal: AbortSignal.timeout(10_000) }), j = (await r.json()) as { keys?: unknown }; if (r.ok && Array.isArray(j.keys)) { this.keys = j.keys as typeof this.keys; return known(); } } catch { /* once more */ } } return null;
  }
  /**
   * `nonce`: a new sign-in, where the signature must be checked. At a renewal the token comes straight from OpenAI over TLS, which OpenID Connect accepts instead of the signature (Core 1.0, 3.1.3.7, 6).
   * So when only the list of keys cannot be read, the new token is kept: the old one is used up, and throwing the new one away would sign the owner out. Everything else in it is checked as always.
   */
  private async identity(jwt: unknown, audience: string, nonce?: string): Promise<Claims> {
    const bad = (why: string) => new SignInError('invalid_id_token', `The sign-in could not be checked (${why}).`); if (typeof jwt !== 'string') throw bad('missing');
    const [h, p, s] = jwt.split('.') as [string, string, string]; let head: { alg?: string; kid?: string }, c: Record<string, unknown>;
    try { head = JSON.parse(Buffer.from(h, 'base64url').toString()) as typeof head; c = JSON.parse(Buffer.from(p, 'base64url').toString()) as typeof c; } catch { throw bad('format'); }
    if (head.alg !== 'RS256') throw bad('algorithm');
    const key = await this.keyFor(head.kid); if (key === null) { if (nonce !== undefined) throw new SignInError('network', 'The connection to ChatGPT broke off just before the end of the sign-in. Try again.'); }
    else if (!key) throw bad('unknown key'); else if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(s, 'base64url'))) throw bad('signature');
    if (c.iss !== this.ep.issuer) throw bad('issuer'); if (![c.aud].flat().includes(audience)) throw bad('audience');
    if (typeof c.exp !== 'number' || c.exp * 1000 < Date.now() - 60_000) throw bad('expired'); if (nonce !== undefined && c.nonce !== nonce) throw bad('nonce'); if (typeof c.sub !== 'string') throw bad('subject');
    return { sub: c.sub, email: typeof c.email === 'string' ? c.email : undefined, name: typeof c.name === 'string' ? c.name : undefined };
  }
}
