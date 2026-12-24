/**
 * The control loop. Speed comes from four things that do not depend on the model:
 *  1. the first action runs while the rest of the reply is still streaming;
 *  2. each batch checks itself locally and only goes back to the model with a settled, fresh screen;
 *  3. while a batch runs, the next one is already being planned against its expected result, and thrown away if wrong;
 *  4. a finished task is remembered and replayed without the model until something looks different.
 */
import { EventEmitter } from "node:events";
import { lines, sleep, type Ask, type Brain } from "./brain.ts";
import type { Eyes } from "./eyes.ts";
import type { Hands } from "./hands.ts";
import type { Macros } from "./macros.ts";
import { Policy } from "./policy.ts";
import { find, type World } from "./world.ts";
import type { Action, Approval, El, Gate, Obs } from "./types.ts";
export type Opt = { ahead: boolean; stream: boolean; glideMs: number; highlightMs: number; settleMax: number; fixedWait?: number; macros?: Macros; idleResume: number };
export const FAST: Opt = { ahead: true, stream: true, glideMs: 40, highlightMs: 0, settleMax: 1500, idleResume: 1200 };
export type Result = { status: "done" | "stopped" | "blocked" | "asked" | "handoff" | "declined" | "failed"; why?: string; ms: number; actions: number; calls: number; log: any[] };
class Stop extends Error { status: Result["status"]; constructor(s: Result["status"], why?: string) { super(why ?? s); this.status = s; } }
class Replan extends Error {}
const STOP = /^\W*(jarvis\W+)?(stop|halt|freeze|cancel( that)?|abort|wait|hold on|pause|no no)\b/i;
export class Loop extends EventEmitter {
  eyes: Eyes; hands: Hands; world: World; policy: Policy; opt: Opt;
  /** Shown to the owner by the UI. Must return only a real click or key from the owner. */
  approve: (a: Approval) => Promise<boolean> = async () => false;
  private ctl = new AbortController(); private turn = new AbortController(); private goal = ""; private acted: { title: string; action: Action }[] = []; private log: any[] = []; private actions = 0; private calls = 0; private pending?: string; private halted = 0; private t0 = 0;
  constructor(eyes: Eyes, hands: Hands, world: World, policy = new Policy(), opt: Partial<Opt> = {}) { super(); this.eyes = eyes; this.hands = hands; this.world = world; this.policy = policy; this.opt = { ...FAST, ...opt }; }
  private note(k: string, v: object = {}) { const e = { t: +(performance.now() - this.t0).toFixed(1), k, ...v }; this.log.push(e); this.emit("event", e); }
  stop(why = "owner") { this.halted = performance.now(); void this.hands.do("halt"); this.ctl.abort(new Stop("stopped", why)); this.turn.abort(new Stop("stopped", why)); }
  /**
   * Live transcript. Stop words act on partial text with no model involved. Anything else redirects as soon as the
   * phrase is final: the current batch dies before its next action and the model gets the new words plus a fresh look.
   */
  hear(text: string, final: boolean) {
    if (STOP.test(text) && text.trim().split(/\s+/).length <= 4) return this.stop(`heard "${text.trim()}"`);
    if (!final) return; this.policy.heard(text); this.goal += `\nOwner, just now: ${text}`; this.pending = text; this.acted = []; this.note("steer", { text }); void this.hands.do("halt"); this.turn.abort(new Replan("steer"));
  }
  private check() { this.ctl.signal.throwIfAborted(); this.turn.signal.throwIfAborted(); }
  private async guardMouse() {
    if (!(await this.hands.do("moved")).moved) return; await this.takeover();
  }
  /** The owner's hand always wins. Continue only after it has been still, and from a new look, never from the old plan. */
  private async takeover(): Promise<never> {
    this.note("takeover"); await this.hands.do("unring");
    for (let still = performance.now(); performance.now() - still < this.opt.idleResume;) { await this.hands.do("resume"); await sleep(50, this.ctl.signal); if ((await this.hands.do("moved")).moved) still = performance.now(); }
    this.note("resume"); throw new Replan("owner moved the mouse");
  }
  private async target(a: any, look: Obs): Promise<{ el: El | null; o: Obs; x: number; y: number }> {
    const by = performance.now() + this.opt.settleMax; let o = look;
    for (;;) {
      this.check(); const el = a.at?.name || a.at?.role ? find(o, a.at) : null;
      if (el) return { el, o, x: Math.round(el.rect.x + el.rect.w / 2), y: Math.round(el.rect.y + el.rect.h / 2) };
      if (a.at?.x !== undefined) return { el: await this.world.hit(a.at.x, a.at.y), o, x: a.at.x, y: a.at.y };
      if (performance.now() > by) throw new Replan(`cannot find ${JSON.stringify(a.at)}`);
      await sleep(16, this.turn.signal); o = await this.or(this.world.look());
    }
  }
  private fresh = async (a: any, o: Obs) => a.at?.name ? find(o, a.at) : a.do === "open" ? null : a.do === "click" ? this.world.hit(a.at.x, a.at.y) : this.world.focused();
  private async gate(a: Action, el: El | null, o: Obs) {
    const g: Gate = this.policy.judge(a, el, o); if (g.level === "go") return;
    // The batch may have filled the form since `o`, so the card is built from the screen as it is now.
    if (g.level === "confirm") { o = await this.world.look(); el = await this.fresh(a, o); }
    this.note("gate", { level: g.level, kind: g.kind, why: g.why });
    if (g.level === "block") throw new Stop("blocked", g.why); if (g.level === "handoff") throw new Stop("handoff", g.why);
    const hash = Policy.hash(a, el, o); const t = performance.now(); const ctl = this.ctl.signal;
    const yes = await Promise.race([this.approve({ id: hash, kind: g.kind!, summary: `${g.kind}: ${el?.name ?? (a as any).url ?? ""} on ${o.title}\n${el?.formData ?? (a as any).text ?? ""}`, hash }), sleep(60_000, ctl).then(() => false)]);
    this.note("approval", { yes, ms: +(performance.now() - t).toFixed(1) }); if (!yes) throw new Stop("declined", g.kind);
    // The page may have changed while the owner was reading. Same control, same data, or no deal.
    const o2 = await this.world.look(); const el2 = await this.fresh(a, o2);
    if (Policy.hash(a, el2, o2) !== hash) throw new Replan("the page changed while waiting for approval");
  }
  private async perform(a: Action, look: Obs) {
    this.check(); const t = performance.now(); const { glideMs, highlightMs } = this.opt;
    if (a.do === "say") return this.note("say", { text: a.text });
    if (a.do === "ask") throw new Stop("asked", a.text);
    if (a.do === "expect") return this.expect(a);
    await this.guardMouse(); let o = look;
    if (a.do === "click" || a.do === "point" || (a.do === "type" && a.at)) {
      const T = await this.target(a, look); o = T.o;
      if (T.el) { const r = await this.hands.do("ring", T.el.rect); this.eyes.mask = [r.rect]; }
      if (a.do === "point") { this.note("point", { at: a.at, say: a.say }); return; }
      if (highlightMs) await sleep(highlightMs, this.turn.signal);
      if (a.do === "click") await this.gate(a, T.el, o);
      this.check(); if (!(await this.hands.do("move", { x: T.x, y: T.y, ms: glideMs })).ok) { this.check(); await this.takeover(); }
      // Look again at what is under the pointer: pages can swap a button when hovered.
      const under = await this.world.hit(T.x, T.y);
      if (T.el && (under?.role !== T.el.role || under?.name !== T.el.name)) { this.note("swapped", { wanted: T.el.name, got: under?.name }); throw new Replan("the target changed under the pointer"); }
      this.check(); if (!(await this.hands.do("click", { x: T.x, y: T.y })).ok) await this.takeover();
    }
    if (a.do === "type") {
      // A browser focuses a field a few ms after the click. Typing before that would send letters to the page as shortcuts.
      const want = a.at?.name ? find(o, a.at) : null; let f = await this.world.focused();
      for (let tries = 0; want && f?.name !== want.name; tries++) {
        for (const by = performance.now() + 150; f?.name !== want.name && performance.now() < by;) { await sleep(4, this.turn.signal); f = await this.world.focused(); }
        if (f?.name === want.name) break; if (tries === 2) throw new Replan(`could not focus "${want.name}"`);
        // Usual cause: a browser autofill popup, which no page query can see, swallowed the click.
        this.note("refocus", { at: want.name }); this.check(); await this.hands.do("key", { keys: ["esc"] }); await this.hands.do("click", { x: Math.round(want.rect.x + want.rect.w / 2), y: Math.round(want.rect.y + want.rect.h / 2) });
      }
      await this.gate(a, f, o); this.check();
      if (a.replace !== false && f?.value) await this.hands.do("key", { keys: ["ctrl", "a"] });
      for (let i = 0; i < a.text.length; i += 24) { this.check(); if (!(await this.hands.do("type", { text: a.text.slice(i, i + 24) })).ok) { this.check(); await this.takeover(); } }
      for (const by = performance.now() + 400; ;) { f = await this.world.focused(); if (f?.value === a.text || performance.now() > by) break; await sleep(4, this.turn.signal); }
      if (a.replace !== false ? f?.value !== a.text : !f?.value?.includes(a.text)) throw new Replan(`field shows "${f?.value}"`);
    }
    if (a.do === "key") { await this.gate(a, await this.world.focused(), o); this.check(); await this.hands.do("key", { keys: a.keys }); }
    if (a.do === "scroll") await this.hands.do("scroll", { dy: a.dy });
    if (a.do === "open") { await this.gate(a, null, o); this.check(); await this.world.page.goto(a.url, { waitUntil: "commit" }); }
    this.actions++; this.acted.push({ title: look.title, action: a }); this.note("did", { a: a.do, at: (a as any).at?.name, ms: +(performance.now() - t).toFixed(1) });
    if (this.opt.fixedWait) await sleep(this.opt.fixedWait, this.turn.signal);
  }
  private async expect(a: Extract<Action, { do: "expect" }>) {
    const by = performance.now() + Math.max(this.opt.settleMax, 3000), t = performance.now();
    for (;;) {
      this.check(); const o = await this.or(this.world.look());
      const ok = (!a.title || new RegExp(a.title, "i").test(o.title)) && (!a.see || o.text.toLowerCase().includes(a.see.toLowerCase())) && (!a.field || o.els.some((e) => e.name === a.field && e.value === a.value));
      if (ok) { this.acted.push({ title: o.title, action: a }); return this.note("verified", { ms: +(performance.now() - t).toFixed(1), title: a.title }); }
      if (performance.now() > by) throw new Replan(`expected ${JSON.stringify(a)} but the page is "${o.title}"`);
      await sleep(16, this.turn.signal);
    }
  }
  /** A page that is slow to answer must not delay a stop. */
  private or<T>(p: Promise<T>): Promise<T> {
    const s = AbortSignal.any([this.ctl.signal, this.turn.signal]); p.catch(() => {}); if (s.aborted) return Promise.reject(s.reason);
    return new Promise((r, j) => { const ab = () => j(s.reason); s.addEventListener("abort", ab, { once: true }); p.then(r, j).finally(() => s.removeEventListener("abort", ab)); });
  }
  private look = async () => { const o = await this.or(this.world.look()); const hit = this.policy.scan(o); if (hit) this.note("untrusted-orders", { text: hit }); return o; };
  /** Collects a plan in the background so it is ready (or nearly) when the current batch ends. */
  private plan(brain: Brain, ask: Ask, sig: AbortSignal) {
    this.calls++; const q: any[] = []; let end = false, err: any, wake = () => {}; const t = performance.now(); const note = (k: string, v: object) => this.note(k, v); note("ask", { ahead: !!ask.ahead });
    const all = (async () => { for await (const a of lines(brain.next(ask, sig))) { if (!q.length && !end) note("first-line", { ms: +(performance.now() - t).toFixed(1), ahead: !!ask.ahead }); q.push(a); wake(); } })().catch((e) => { err = e; }).finally(() => { end = true; wake(); });
    return { all, async *[Symbol.asyncIterator]() { for (let i = 0; ; i++) { while (i >= q.length && !end) await new Promise<void>((r) => { wake = r; }); if (i >= q.length) { if (err) throw err; return; } yield q[i]; } } };
  }
  async run(goal: string, brain: Brain): Promise<Result> {
    this.goal = goal; this.policy.heard(goal); this.ctl = new AbortController(); this.turn = new AbortController(); this.log = []; this.acted = []; this.actions = this.calls = 0; this.t0 = performance.now(); await this.hands.do("resume");
    const end = (status: Result["status"], why?: string): Result => { this.note("end", { status, why }); void this.hands.do("unring"); this.eyes.mask = []; return { status, why, ms: +(performance.now() - this.t0).toFixed(1), actions: this.actions, calls: this.calls, log: this.log }; };
    const finish = () => { if (this.opt.macros && !this.policy.tainted) this.opt.macros.learn(goal, this.acted); return end("done"); };
    try {
      const m = this.opt.macros?.match(goal);
      if (m) try {
        this.note("macro", { id: m.id }); for (const s of m.steps) await this.perform(s.action, await this.look()); return finish();
      } catch (e) { if (!(e instanceof Replan)) throw e; this.opt.macros!.failed(m.id); this.note("macro-miss", { why: e.message }); this.turn = new AbortController(); this.acted = []; }
      let ready: ReturnType<Loop["plan"]> | undefined, note: string | undefined, misses = 0;
      for (let n = 0; n < 60; n++) try {
        this.check(); let o = await this.look(); const sig = AbortSignal.any([this.ctl.signal, this.turn.signal]);
        const cur: any = ready ?? this.plan(brain, { goal: this.goal, obs: o, jpeg: this.eyes.latest?.jpeg, done: this.acted.map((x) => JSON.stringify(x.action)), note }, sig); ready = undefined; note = undefined;
        if (!this.opt.stream) await cur.all;
        if (this.opt.ahead) void cur.all.then(() => { if (!sig.aborted && !finished) { ready = this.plan(brain, { goal: this.goal, obs: o, done: [], ahead: true }, sig); } });
        let finished = false, got = 0;
        for await (const a of cur) { if (a.bad) { this.note("bad-line", a); throw new Replan("unreadable step"); } got++; if (a.do === "done") { finished = true; return finish(); } await this.perform(a, o); if (["click", "open", "key"].includes(a.do)) o = await this.look(); }
        if (!got) throw new Replan("empty plan"); misses = 0;
        if (!this.opt.fixedWait && !ready) await this.eyes.settle(2, this.opt.settleMax, sig);
      } catch (e) {
        const r = this.ctl.signal.aborted ? this.ctl.signal.reason : e; if (r instanceof Stop) throw r;
        if (!(r instanceof Replan)) throw r; if (++misses > 4) return end("failed", r.message);
        this.note("replan", { why: r.message }); note = r.message; this.turn.abort(r); this.turn = new AbortController(); ready = undefined;
      }
      return end("failed", "too many rounds");
    } catch (e) { if (e instanceof Stop) { if (e.status === "stopped") this.note("halt", { afterMs: +(performance.now() - this.halted).toFixed(2) }); return end(e.status, e.message); } return end("failed", String((e as any)?.stack ?? e)); }
  }
}
