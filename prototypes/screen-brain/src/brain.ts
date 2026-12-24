/** The model side. A brain streams one JSON action per line; the loop starts acting on the first line. */
import type { Action, Obs } from "./types.ts";
export type Ask = { goal: string; obs: Obs; jpeg?: Buffer; done: string[]; /** plan as if the running batch had already worked */ ahead?: boolean; note?: string };
export interface Brain { next(a: Ask, signal: AbortSignal): AsyncIterable<string> }
/** Split streamed text into JSON lines. Lines that do not parse are dropped and reported. */
export async function* lines(src: AsyncIterable<string>): AsyncGenerator<Action | { bad: string }> {
  let b = ""; const cut = function* (end = false) { let i; while ((i = b.indexOf("\n")) >= 0 || (end && b.trim())) { const l = (i >= 0 ? b.slice(0, i) : b).trim(); b = i >= 0 ? b.slice(i + 1) : ""; if (!l) continue; try { const a = JSON.parse(l); yield typeof a?.do === "string" ? a : { bad: l }; } catch { yield { bad: l }; } } };
  for await (const d of src) { b += d; yield* cut(); } yield* cut(true);
}
export const sleep = (ms: number, s?: AbortSignal) => new Promise<void>((r, j) => { if (s?.aborted) return j(s.reason); if (ms <= 0) return r(); const t = setTimeout(() => { s?.removeEventListener("abort", ab); r(); }, ms); const ab = () => { clearTimeout(t); j(s!.reason); }; s?.addEventListener("abort", ab, { once: true }); });
export type Step = { at: RegExp; actions: Action[] };
export type Speed = { ttft: number; tps: number };
/**
 * Scripted stand-in. It looks at the page title like a policy would, so it recovers after a miss, and it can plan one
 * batch ahead. `ttft`/`tps` imitate a model's first-token delay and output speed; both 0 = everything except the model.
 */
export class FakeBrain implements Brain {
  calls = 0; ahead = 0; tokens = 0; steps: Step[]; speed: Speed; per: number; /** pages planned in one reply */ pages = 1; private pos = 0; private step = -1;
  constructor(steps: Step[], speed: Speed = { ttft: 0, tps: 0 }, per = 99) { this.steps = steps; this.speed = speed; this.per = per; }
  async *next(a: Ask, s: AbortSignal) {
    this.calls++; if (a.ahead) this.ahead++;
    let i = this.steps.findIndex((x) => x.at.test(a.obs.title)); if (a.ahead) i++;
    const st = this.steps[i]; if (i !== this.step) { this.step = i; this.pos = 0; } const did = a.ahead ? 0 : this.pos;
    let acts = st ? this.steps.slice(i, i + this.pages).flatMap((x) => x.actions) : [{ do: "ask", text: "I do not recognise this page" } as Action];
    if (this.per < 99) { acts = acts.filter((x) => x.do !== "expect").slice(did, did + this.per); this.pos = did + acts.length; }
    await sleep(this.speed.ttft, s);
    const text = acts.map((x) => JSON.stringify(x)).join("\n") + "\n";
    for (let k = 0; k < text.length; k += 4) { this.tokens++; if (this.speed.tps) await sleep(1000 / this.speed.tps, s); yield text.slice(k, k + 4); }
  }
}
