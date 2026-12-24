/** Router + plan runner: instant rules -> recipe -> learned macro -> one streamed whole-task plan. All of it passes through the Gate. */
import type { Desk } from "./desk.ts";
import { Brain, type Ask } from "./brain.ts";
import { bind, Gate } from "./gate.ts";
import { control, instant, person, CLOSED, STOP, type Contact, type Ctx } from "./grammar.ts";
import { Macros } from "./macros.ts";
import { FINAL, RECIPES } from "./recipes.ts";
import { command, pick, type Named } from "./text.ts";
import type { Act, Card, Ctl, From, Lane, Snap } from "./types.ts";
export type Report = { lane: Lane; status: "done" | "declined" | "stopped" | "unsure" | "failed"; ms: number; first?: number; calls: number; asks: number; repaired: number; replans: number; why?: string; choices?: string[]; lines: string[]; ready?: number };
type Final = { id: string; title: string; origin?: string; want: Record<string, string> };
class End extends Error { s: Report["status"]; constructor(s: Report["status"], why = "") { super(why); this.s = s; } }
class Replan extends Error { }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export type Opts = { model: string; strong?: string; mode: "plan" | "step"; race: "off" | "escalate" | "race"; lanes: { instant: boolean; macro: boolean }; early: boolean; seeMs: number; stream: boolean };
export const DEF: Opts = { model: "luna-none", mode: "plan", race: "off", lanes: { instant: true, macro: true }, early: true, seeMs: 1500, stream: true };
/** Commands that never touch the front window, so they may run beside a task. Anything else replaces it. */
const SIDE = /^(mute|unmute|pause|volume .*|(turn |put |set )?(the )?volume .*|next (song|track|video)|set (a )?timer .*)$/;
export class Engine {
  desk: Desk; brain: Brain; gate = new Gate(); macros = new Macros(); o: Opts; contacts: Contact[]; files: (Named & { path: string })[]; epoch = 0; private spec?: { key: string; ask: Ask; at: number }; private ran?: string; wasted = 0;
  /** Shown by the UI; resolves with a real owner click or a spoken yes for each card. */
  approve: (c: Card[]) => Promise<boolean[]> = async c => c.map(() => false);
  constructor(desk: Desk, brain: Brain, d: { contacts: Contact[]; files: (Named & { path: string })[] }, o: Partial<Opts> = {}) { this.desk = desk; this.brain = brain; this.contacts = d.contacts; this.files = d.files; this.o = { ...DEF, ...o }; }
  ctx(s: Snap): Ctx { const seen = new Set<string>(); return { snap: s, open: this.desk.wins.filter(w => !seen.has(w.app) && seen.add(w.app)).map(w => ({ app: w.app, names: w.names })), contacts: this.contacts, files: this.files }; }
  stop() { this.epoch++; this.gate.clear(); this.dropSpec(); }
  private dropSpec() { if (this.spec) { this.spec.ask.cancel(); this.spec = undefined; this.wasted++; } }
  /** Partial transcript. `steady` = how long it has not changed. Never acts, except stop and the few closed harmless commands. */
  async partial(text: string, steady: number, minSteady = 150) {
    if (STOP.test(text)) { this.stop(); return; } const key = command(text); if (this.spec && this.spec.key !== key) this.dropSpec(); if (steady < minSteady || this.spec) return;
    if (CLOSED.test(key)) { if (steady >= 250 && !this.ran) { this.ran = key; await this.run(text); } return; }
    if (key.split(" ").length < 3 || (this.o.lanes.instant && instant(text, this.ctx(this.desk.snap()))) || this.macros.match(text)) return;
    this.spec = { key, ask: this.brain.ask(this.o.model, text), at: performance.now() };
  }
  /** Final transcript. */
  async final(text: string): Promise<Report> { const key = command(text); if (this.ran) { const same = this.ran === key; this.ran = undefined; if (same) return { lane: "instant", status: "done", ms: 0, calls: 0, asks: 0, repaired: 0, replans: 0, lines: [] }; } const r = await this.run(text); return r; }
  async run(text: string): Promise<Report> {
    const t0 = performance.now(), r: Report = { lane: "instant", status: "done", ms: 0, calls: 0, asks: 0, repaired: 0, replans: 0, lines: [] }, c0 = this.brain.calls;
    if (!SIDE.test(command(text))) { this.epoch++; this.gate.clear(); } const job = new Job(this, r, t0);
    try {
      if (STOP.test(text)) { this.stop(); throw new End("stopped"); }
      const x = this.ctx(this.desk.snap()), hit = this.o.lanes.instant ? instant(text, x) : null, mac = hit || !this.o.lanes.macro ? null : this.macros.match(text);
      if (hit?.kind === "which") { r.lane = "refuse"; r.choices = hit.choices; throw new End("unsure", hit.choices.length ? "Which one?" : "I cannot see that here"); }
      if (hit?.kind === "do") { r.lane = hit.lane; for (const a of hit.acts) await job.act(a, "owner"); if (hit.final) await job.finish({ ...hit.final, want: job.form(hit.acts) }); }
      else if (mac) { r.lane = "macro"; mac.m.uses++; try { await job.lines(iter(mac.lines), "macro", text); } catch (e) { if (e instanceof Replan || (e instanceof End && e.s !== "stopped")) mac.m.bad++; if (e instanceof Replan) { r.replans++; await job.lines(job.ask(text, "REPAIR ").lines, "model", text); } else throw e; } }
      else if (this.o.mode === "step") { r.lane = "step"; for (let i = 0; i < 40; i++) { const a = this.brain.ask(this.o.model, `STEP${i} ${text}`); let last = ""; for await (const l of a.lines) last = l; if (last === "done" || !last) break; await this.desk.read(); await job.line(last, "model"); } }
      else { r.lane = "plan"; const sp = this.spec?.key === command(text) ? this.spec.ask : undefined; if (sp) this.spec = undefined; else this.dropSpec(); const strong = this.o.race === "race" ? this.brain.ask(this.o.strong!, text) : undefined;
        try { await job.lines((sp ?? this.brain.ask(this.o.model, text)).lines, "model", text); strong?.cancel(); }
        catch (e) { if (!(e instanceof Replan)) { strong?.cancel(); throw e; } r.replans++; r.lines = []; await job.lines((strong ?? this.brain.ask(this.o.race === "escalate" ? this.o.strong! : this.o.model, (this.o.race === "off" ? "REPAIR " : "") + text)).lines, "model", text); }
        if (r.status === "done") this.macros.learn(text, r.lines); }
    } catch (e) { if (e instanceof End) { r.status = e.s; r.why = e.message; } else if (e instanceof Replan) { r.status = "failed"; r.why = e.message; } else throw e; }
    r.ms = performance.now() - t0; r.calls = this.brain.calls - c0; return r;
  }
}
async function* iter(a: string[]) { yield* a; }
class Job {
  e: Engine; r: Report; t0: number; private early?: Promise<void>; private last?: { rec: string; want: Record<string, string> }; private finals = new Map<string, string>();
  private mine: number; get dead() { return this.mine !== this.e.epoch; }
  constructor(e: Engine, r: Report, t0: number) { this.e = e; this.r = r; this.t0 = t0; this.mine = e.epoch; }
  ask(text: string, p = "") { return this.e.brain.ask(this.e.o.model, p + text); }
  form(acts: Act[]) { const a = acts.find(x => x.do === "url"); const q = a?.do === "url" ? new URL(a.url).searchParams : new URLSearchParams(); const o: Record<string, string> = {}; for (const [k, id] of [["to", "to"], ["su", "subject"], ["body", "msg"], ["phone", "head"], ["text", q.has("dates") || q.get("action") === "TEMPLATE" ? "title" : "msg"], ["dates", "when"]]) { const v = q.get(k); if (v) o[id] = id === "head" ? "+" + v : v; } return o; }
  /** Runs plan lines while they are still arriving; looks ahead for steps that will need a yes and asks for them early, in one card. */
  async lines(src: AsyncIterable<string>, from: From, _text: string) {
    const q: string[] = []; let end = false, err: unknown, wake: (() => void) | undefined;
    const pump = (async () => { try { let rec: { rec: string; want: Record<string, string> } | undefined; for await (const l of src) { q.push(l); if (l.startsWith("use ")) { const u = this.use(l); if (u) rec = { rec: u.rec, want: this.form(u.acts) }; } if (l === "finish" && rec && this.e.o.early) this.pre(rec); if (this.e.o.stream) wake?.(); } } catch (e) { err = e; } end = true; wake?.(); })();
    for (let i = 0; ;) { if (i < q.length && (this.e.o.stream || end)) { const l = q[i++]; if (l === "done") break; await this.line(l, from); this.r.lines.push(l); continue; } if (end) break; if (this.dead) throw new End("stopped"); await new Promise<void>(r => wake = r); }
    await pump; if (err) throw new Replan(String(err));
  }
  /** The card names the person behind the number, so a misheard name is visible before the yes. */
  private card(key: string, f: Final): Card { const p = this.e.contacts.find(c => (f.want.head && "+" + c.phone === f.want.head) || (f.want.to && c.email === f.want.to)); return { key, title: f.title + (p ? ` to ${p.names[0]}` : ""), detail: `${f.origin}\n` + Object.entries(f.want).map(([a, b]) => `${a}: ${b}`).join("\n") }; }
  private wantKey = (f: Final) => f.id + JSON.stringify(f.want);
  /** Early approval is allowed only for the known final button of a recipe, bound to the exact content shown on the card. */
  private pre(x: { rec: string; want: Record<string, string> }) { const f = FINAL[x.rec]; if (!f) return; const k = this.wantKey({ ...f, want: x.want }); const card = this.card(k, { ...f, want: x.want }); this.r.asks++; this.r.ready ??= performance.now() - this.t0; const p = this.e.approve([card]).then(([ok]) => { this.finals.set(k, ok ? "yes" : "no"); }); this.early = Promise.all([this.early, p]).then(() => { }); }
  use(l: string) { const m = /^use ([\w.]+)(.*)$/.exec(l); if (!m || !Object.hasOwn(RECIPES, m[1])) return null; const a: Record<string, string> = {}; for (const k of m[2].matchAll(/(\w+)="([^"]*)"/g)) { let v = k[2]; if (v.startsWith("@")) { const p = person(v.slice(1), this.e.contacts); if (p.kind !== "one") return null; v = (k[1] === "phone" ? p.item.c.phone : p.item.c.email) ?? ""; if (!v) return null; } a[k[1]] = v; } try { return { rec: m[1], acts: RECIPES[m[1]](a) }; } catch { return null; } }
  async line(l: string, from: From) {
    if (this.dead) throw new End("stopped"); let m: RegExpExecArray | null;
    if (l.startsWith("use ")) { const u = this.use(l); if (!u) throw new End("unsure", "Which contact?"); this.last = { rec: u.rec, want: this.form(u.acts) }; for (const a of u.acts) await this.act(a, from); return; }
    if (l === "finish") { const x = this.last; if (!x || !FINAL[x.rec]) throw new Replan("nothing to finish"); return this.finish({ ...FINAL[x.rec], want: x.want }); }
    if ((m = /^app (.+)$/.exec(l))) { const { APPS } = await import("./desk.ts"); const a = pick(m[1], APPS.map(x => ({ names: [x.id, ...x.names.filter(n => n.toLowerCase() !== x.id)], id: x.id }))); if (a.kind !== "one") throw new Replan("no such app"); return this.act({ do: "app", app: a.item.id }, from); }
    if ((m = /^open (\S+)$/.exec(l))) return this.act({ do: "url", url: m[1] }, from);
    if ((m = /^press (.+)$/.exec(l))) return this.act({ do: "press", target: m[1] }, from);
    if ((m = /^fill ([^=]+) = (.*)$/.exec(l))) return this.act({ do: "fill", target: m[1], text: m[2] }, from);
    if ((m = /^see (.+)$/.exec(l))) return this.act({ do: "see", text: m[1] }, from); if ((m = /^key (.+)$/.exec(l))) return this.act({ do: "key", combo: m[1] }, from);
    if ((m = /^scroll (-?\d+)$/.exec(l))) return this.act({ do: "scroll", by: +m[1] }, from); if ((m = /^say (.+)$/.exec(l))) return this.act({ do: "say", text: m[1] }, from);
    if ((m = /^act (\{.+\})$/.exec(l))) { const a = JSON.parse(m[1]); delete a.built; return this.act(a, from); } throw new Replan("bad line");
  }
  /** Finds a control: exact id, one exact name, then one clear near name. Never guesses between two. */
  private async find(t: string, role?: string): Promise<{ s: Snap; el: Ctl }> {
    const end = performance.now() + this.e.o.seeMs; for (; ;) { const s = await this.e.desk.read(), byId = s.controls.filter(c => c.id === t); if (byId.length === 1) return { s, el: byId[0] }; const c = control(t, { ...s, controls: role ? s.controls.filter(c => c.role === role) : s.controls }); if (c.kind === "one") { if (c.el.name !== t) this.r.repaired++; return { s, el: c.el }; } if (c.kind === "many") throw new End("unsure", `Two things match ${t}`); if (performance.now() > end) throw new Replan(`cannot find ${t}`); if (this.dead) throw new End("stopped"); await sleep(30); }
  }
  async act(a: Act, from: From) {
    if (this.dead) throw new End("stopped"); const d = this.e.desk;
    if (a.do === "see") { const want = a.text.toLowerCase(), end = performance.now() + this.e.o.seeMs; for (; ;) { const s = await d.read(); if (s.controls.some(c => (c.name + " " + (c.value ?? "")).toLowerCase().includes(want) || c.id === want)) return; if (performance.now() > end) throw new Replan(`did not see ${a.text}`); await sleep(30); } }
    let s = d.snap(), el: Ctl | undefined; if (a.do === "press" || a.do === "fill") ({ s, el } = await this.find(a.target, a.do === "press" ? a.role : undefined));
    if (a.do === "press" && el!.href && this.e.gate.linkOk(el!.href)) { a = { do: "url", url: el!.href! }; el = undefined; } // open the address ourselves instead of clicking
    const v = this.e.gate.judge(a, s, el, from); let used = false;
    if (v.v === "no") throw new End("failed", v.why);
    if (v.v === "ask") { this.r.asks++; this.r.ready ??= performance.now() - this.t0; const [ok] = await this.e.approve([v.card]); if (!ok) throw new End("declined", v.card.title); const s2 = await d.read(), e2 = el && s2.controls.find(c => c.id === el!.id); if (bind(a, s2, e2) !== v.card.key) throw new End("failed", "The page changed after you said yes"); this.e.gate.grant(v.card.key); used = this.e.gate.take(v.card.key); el = e2; if (this.dead) throw new End("stopped"); }
    await d.run(a, el, used); this.r.first ??= performance.now() - this.t0;
  }
  async finish(f: Final) {
    const k = this.wantKey(f); if (!this.early || !this.finals.size && !this.early) { this.r.asks++; this.r.ready ??= performance.now() - this.t0; const [ok] = await this.e.approve([this.card(k, f)]); this.finals.set(k, ok ? "yes" : "no"); } else await this.early;
    if (this.finals.get(k) !== "yes") throw new End("declined", f.title); this.finals.delete(k); if (this.dead) throw new End("stopped");
    const s = await this.e.desk.read(), el = s.controls.find(c => c.id === f.id), have = Object.fromEntries(s.controls.filter(c => c.value || c.id === "head").map(c => [c.id, c.id === "head" ? c.name : c.value!]));
    // What is on the screen must be exactly what the owner said yes to, nothing more and nothing less.
    if (!el || !f.origin || s.origin !== f.origin || JSON.stringify(Object.entries(have).sort()) !== JSON.stringify(Object.entries(f.want).sort())) throw new End("failed", "The screen does not match what you approved"); await this.e.desk.run({ do: "press", target: el.id }, el, true); this.r.first ??= performance.now() - this.t0;
  }
}
