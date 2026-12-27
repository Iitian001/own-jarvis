import { netWords } from '../../scripts/way.mjs';
import type { BrainError, ErrorKind } from '../../shared/index.ts';
import { BlockedAddress } from './net.ts';

export const USAGE_PAGE = 'https://chatgpt.com/settings/usage';
/** A hotel or college page came instead of the answer. No name or key was refused, so this never means "signed out". */
const PORTAL = 'If this network wants a sign-in, open any page in your browser and sign in there.';
/** What a provider answered, before it is turned into plain English. */
export class WireError extends Error {
  override name = 'WireError'; readonly status?: number; readonly code: string; readonly param: string; readonly retryAfterMs?: number;
  constructor(message: string, o: { status?: number; code?: string; param?: string; retryAfterMs?: number } = {}) { super(message); this.status = o.status; this.code = o.code ?? ''; this.param = o.param ?? ''; this.retryAfterMs = o.retryAfterMs; }
}
/** Thrown by brain.complete() and friends. `info` is safe to show. */
export class BrainFailure extends Error { override name = 'BrainFailure'; readonly info: BrainError; constructor(info: BrainError) { super(info.message); this.info = info; } }

/** Every vendor has its own error shape; find the human sentence in it. */
export function fromBody(status: number, raw: string, retryAfter?: string): WireError {
  let message = '', code = '', param = '';
  try { const all = JSON.parse(raw) as unknown, j = (Array.isArray(all) ? all[0] : all) as { error?: { message?: string; code?: unknown; type?: string; param?: string } | string; detail?: unknown; message?: string; code?: unknown }; const e = j.error;
    if (e && typeof e === 'object') { message = String(e.message ?? ''); code = String(e.code ?? e.type ?? ''); param = e.param ?? ''; } else { message = typeof e === 'string' ? e : typeof j.detail === 'string' ? j.detail : j.detail ? JSON.stringify(j.detail) : (j.message ?? ''); code = String(j.code ?? ''); if (!e && j.detail) code ||= 'detail'; } } catch { /* not JSON */ }
  if (!message && /^\s*</.test(raw)) code = 'web-page'; if (!message) message = code === 'web-page' ? `The server answered with a web page, not a model reply. Check the address. ${PORTAL}` : raw.trim().slice(0, 300) || `The server answered ${status}.`;
  const s = Number(retryAfter); return new WireError(message.slice(0, 600), { status, code, param, retryAfterMs: retryAfter && Number.isFinite(s) ? s * 1000 : undefined });
}

const find = (e: unknown, ok: (x: Error & { code?: string }) => boolean, n = 0): (Error & { code?: string }) | undefined => (e instanceof Error && n < 5 ? (ok(e) ? e : e instanceof AggregateError ? e.errors.map((x) => find(x, ok, n + 1)).find(Boolean) : find(e.cause, ok, n + 1)) : undefined);

export function toBrainError(e: unknown, p: { id: string; label: string; plan: boolean }, redact: (s: string) => string, aborted = false): BrainError {
  const make = (kind: ErrorKind, message: string, x: Partial<BrainError> = {}): BrainError => ({ kind, message: redact(message).slice(0, 500), providerId: p.id, ...x });
  if (e instanceof BrainFailure) return e.info;
  if (aborted) return make('aborted', 'Stopped.');
  const blocked = find(e, (x) => x instanceof BlockedAddress); if (blocked) return p.plan ? make('network', `Something in this network answers instead of ChatGPT. ${PORTAL} Then ask again.`, { silent: true }) : make('blocked-address', `${blocked.message}${/^(?:The server wants to send|\S+ now points)/.test(blocked.message) ? ` ${PORTAL}` : ''}`);
  if (!(e instanceof WireError)) {
    const c = find(e, (x) => !!x.code)?.code ?? '';
    if (/^E[A-Z]+|^UND_|^CERT|^ERR_TLS|^ERR_SSL|^ERR_PROXY|^HPE_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO/.test(c)) return make('network', /CERT|SELF_SIGNED|UNABLE_TO|ERR_TLS|ERR_SSL|EPROTO|ERR_PROXY/.test(c) ? `I did not send anything to ${p.label}. ${netWords(e)}` : c === 'ECONNREFUSED' ? `Nothing answers at ${p.label}. Is it running?` : /ENOTFOUND|EAI_AGAIN/.test(c) ? `I cannot reach ${p.label}. Check the internet connection.` : `The connection to ${p.label} failed (${c}). The internet may be breaking off. Try again.`);
    return make('unknown', e instanceof Error ? e.message : String(e));
  }
  const { status, code, message: m, retryAfterMs } = e, x = { status, ...(retryAfterMs ? { retryAfterMs } : {}) }; const say = `${p.label}: ${m}`;
  if (code === 'idle') return make('network', `${m} The internet may be too slow. Try again.`, { ...x, silent: true }); if (code === 'cut') return make('network', m, x);
  if (code === 'web-page' && p.plan) return make('network', `Something in this network answers instead of ChatGPT. ${PORTAL} Then ask again.`, { ...x, silent: true });
  if (code.startsWith('subscription_sharing_usage_limit')) return make('plan-limit', `Your ChatGPT plan has reached its limit, or the limit you set for Jarvis. Helpers and background work wait; your own questions still try. See ${USAGE_PAGE}`, { status, link: { label: 'See your usage', url: USAGE_PAGE } }); // no time: OpenAI says not to guess one
  if (code === 'subscription_sharing_user_not_eligible') return make('auth', 'ChatGPT does not let this account use its plan in other apps. Plus and Pro work. You can add another provider in Settings.', x);
  if (/subscription_sharing_(usage|user)_unavailable/.test(code)) return make('overloaded', 'ChatGPT cannot check your plan right now. Try again in a minute.', x);
  if (code === 'subscription_sharing_unsupported_capability') return make('unsupported', say, x);
  if (p.plan && code === 'detail' && (status === 403 || status === 503)) return make(status === 503 ? 'overloaded' : 'auth', `ChatGPT refused plan use: ${m}`, x);
  if (/context.{0,24}(length|window)|too many tokens|prompt is too long|maximum context|context_length/i.test(`${code} ${m}`)) return make('context-too-long', 'This conversation is too long for the model.', x);
  if (status === 402 || /insufficient_quota|exceeded your current quota|credit balance|billing/i.test(`${code} ${m}`)) return make('quota', `${p.label} says the credit is used up.`, x);
  if (status === 401 || status === 403 || (status === 400 && /api key not valid|invalid api key|authorization header/i.test(m))) return make('auth', p.plan ? 'ChatGPT did not accept the sign-in. Sign in again in Settings.' : `${p.label} did not accept the key. (${m})`, x);
  if (status === 429) return make('rate-limit', `${p.label} is getting too many requests. Try again in a moment.`, x);
  if (status === 404 || /model_not_found|not_found_error/.test(code)) return make('model-not-found', say, x);
  if (status === 400 || status === 422) return make(/not support/i.test(m) ? 'unsupported' : 'bad-request', say, x);
  if (status === 503 || status === 529 || /overloaded/.test(code)) return make('overloaded', `${p.label} is overloaded.`, x);
  if (status === undefined || status >= 500 || status === 408) return make('network', say, x);
  return make('unknown', say, x);
}
