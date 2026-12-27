/**
 * Asks a small model on this computer to choose ONE of the options our own code made, with a probability for each. It writes nothing: what comes back is only a number per option.
 * Two kinds: `jev`, a decision model behind llama.cpp's /v1/systemone, and `local`, any ordinary chat model behind /v1/chat/completions, read as the probabilities of the letters A, B, C for one word.
 * Only 127.0.0.1. Slow, missing, broken or a strange answer: undefined, and everything goes on as without it. Nothing that is asked is ever logged.
 */
export type Way = 'off' | 'jev' | 'local';
export type Question = { /** what was said and where, as data */ state: string; ask: string; options: string[] };
/** A probability per option, in the order of the options. */
export type Asker = (q: Question, signal: AbortSignal) => Promise<number[] | undefined>;
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'];
export const MOST = LETTERS.length;
const here = (url: string): string | undefined => { try { const u = new URL(url); return u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port && !u.username && !u.password ? u.origin : undefined; } catch { return undefined; } };
export function asker(way: Way, url: string, limitMs = 1000): Asker | undefined {
  const at = here(url); if (way === 'off' || !at) return undefined;
  const post = async (path: string, body: unknown, signal: AbortSignal): Promise<any> => { const r = await fetch(at + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(limitMs)]), redirect: 'error' }); return r.ok ? r.json() : undefined; };
  return async (q, signal) => {
    const n = q.options.length; if (n < 2 || n > MOST || new Set(q.options).size !== n) return undefined;
    try {
      let p: number[];
      if (way === 'jev') { const r = await post('/v1/systemone', { state: q.state, questions: { pick: { type: 'choice', instructions: q.ask, criteria: Object.fromEntries(q.options.map((o) => [o, null])) } } }, signal), all = r?.answers?.pick?.probabilities ?? {}; p = q.options.map((o) => (Object.hasOwn(all, o) ? Number(all[o]) : NaN)); }
      else {
        const list = q.options.map((o, i) => `${LETTERS[i]}: ${o}`).join('\n'), r = await post('/v1/chat/completions', { messages: [{ role: 'system', content: `${q.ask}\nAnswer with one letter only.\n\n${list}` }, { role: 'user', content: q.state }], max_tokens: 1, temperature: 0, logprobs: true, top_logprobs: 60, chat_template_kwargs: { enable_thinking: false } }, signal);
        const top: { token: string; logprob: number }[] = r?.choices?.[0]?.logprobs?.content?.[0]?.top_logprobs ?? []; if (!top.length) return undefined; p = q.options.map((_, i) => top.reduce((s, t) => (t.token.trim() === LETTERS[i] ? s + Math.exp(t.logprob) : s), 0));
      }
      return p.every((x) => Number.isFinite(x) && x >= 0 && x <= 1.001) ? p : undefined;
    } catch { return undefined; }
  };
}
