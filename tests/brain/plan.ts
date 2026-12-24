/** TESTS ONLY: a stand-in for OpenAI's sign-in, and a check that refuses everything the ChatGPT plan route refuses. */
import { createHash, createSign, generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PLAN_SCOPE, type Endpoints } from '../../server/auth/siwc.ts';
import type { Script, Seen, Step } from '../fake-model/server.ts';

const FIELDS = new Set(['model', 'instructions', 'input', 'tools', 'store', 'stream', 'include', 'reasoning', 'prompt_cache_key', 'text']);
const HOSTED = ['image_generation', 'file_search', 'code_interpreter', 'computer', 'mcp', 'tool_search', 'programmatic_tool_calling'];
/** The documented limits (preview-limitations page). Returns what is wrong, or undefined. */
export function planProblem(b: any): string | undefined {
  if (b.store !== false) return 'store'; if (b.stream !== true) return 'stream'; if (!Array.isArray(b.input)) return 'input'; for (const k of Object.keys(b)) if (!FIELDS.has(k)) return k;
  if (b.input.some((i: any) => i.role === 'system' || i.type === 'item_reference')) return 'input';
  for (const t of b.tools ?? []) if (t.type === 'function' || t.type === 'custom' || HOSTED.includes(t.type)) return `tools.${t.name ?? t.type}`; return undefined;
}
export const strict = (s: Script): Script => { let n = 0; return (r: Seen): Step | undefined => { const p = planProblem(r.body); if (p) return { error: { status: 400, code: 'subscription_sharing_unsupported_capability', message: `Unsupported: ${p}` } }; return typeof s === 'function' ? s(r, n++) : s[n++]; }; };

export async function fakeSignIn() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), st = { seen: [] as { path: string; q: Record<string, string> }[], dead: false, sub: 'user-1', email: 'owner@example.com', scope: `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`, refreshes: 0, expiresIn: 3600, deny: false, wrongKey: false };
  let challenge = '', nonce = '', n = 0, valid = '', made = 0; const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const jwt = (c: object) => { const part = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url'), h = part({ alg: 'RS256', kid: 'k1' }), p = part(c); return `${h}.${p}.${createSign('RSA-SHA256').update(`${h}.${p}`).sign(st.wrongKey ? other : privateKey).toString('base64url')}`; };
  let base = ''; const srv = createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const u = new URL(req.url!, base), json = (s: number, o: unknown) => res.writeHead(s, { 'content-type': 'application/json' }).end(JSON.stringify(o)), f = u.pathname === '/authorize' ? u.searchParams : new URLSearchParams(b); st.seen.push({ path: u.pathname, q: Object.fromEntries(f) });
    if (u.pathname === '/jwks') return json(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] });
    if (u.pathname === '/authorize') { challenge = f.get('code_challenge')!; nonce = f.get('nonce')!; const cb = new URL(f.get('redirect_uri')!); cb.searchParams.set('state', f.get('state')!); if (st.deny) cb.searchParams.set('error', 'access_denied'); else { cb.searchParams.set('code', 'c0de'); if (f.get('client_id') === 'dynamic_agent_client') cb.searchParams.set('client_id', `oaiapp_${++made}`); } return res.writeHead(302, { location: cb.href }).end(); }
    if (u.pathname === '/revoke') return res.writeHead(200).end();
    if (f.get('grant_type') === 'authorization_code' && createHash('sha256').update(f.get('code_verifier')!).digest('base64url') !== challenge) return json(400, { error: 'invalid_grant' });
    if (f.get('grant_type') === 'refresh_token') { st.refreshes++; if (st.dead || f.get('refresh_token') !== valid) return json(400, { error: 'refresh_token_reused' }); }
    n++; valid = `refresh-token-number-${n}`; json(200, { access_token: `access-token-number-${n}`, refresh_token: valid, expires_in: st.expiresIn, token_type: 'Bearer', scope: st.scope, id_token: jwt({ iss: base, aud: f.get('client_id'), sub: st.sub, email: st.email, name: 'Owner', nonce, exp: Date.now() / 1000 + 3600 }) });
  }); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const ep: Endpoints = { issuer: base, authorize: `${base}/authorize`, token: `${base}/token`, revoke: `${base}/revoke`, jwks: `${base}/jwks` }; return Object.assign(st, { ep, token: () => `access-token-number-${n}`, stop: () => { srv.closeAllConnections(); srv.close(); } });
}
