/** Time from final words to last action, per lane. LOAD delays are zero unless --load; owner says yes after `react` ms. */
import { writeFileSync } from "node:fs";
import { fork } from "node:child_process";
import { APPS, Desk } from "./src/desk.ts"; import { Brain } from "./src/brain.ts"; import { Engine, type Opts, type Report } from "./src/engine.ts"; import { CMDS, FILES, PEOPLE, type Cmd } from "./commands.ts";
export const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 : NaN; };
export async function server() { const p = fork(new URL("./server.ts", import.meta.url), { stdio: ["ignore", "inherit", "inherit", "ipc"] }); const port = await new Promise<number>(r => p.once("message", m => r(m as number))); return { port, kill: () => p.kill() }; }
export async function setup(c: Cmd, port: number, o: Partial<Opts>, react = 0, load = { page: 0, app: 0 }) {
  const d = new Desk(), b = new Brain(port), e = new Engine(d, b, { contacts: PEOPLE, files: FILES }, o); await b.ready();
  if (c.from) { const pre = new Engine(d, b, { contacts: PEOPLE, files: FILES }); for (const l of c.from) { if (l.startsWith("app ")) await d.run({ do: "app", app: APPS.find(a => a.id === l.slice(4))!.id }); else await d.run({ do: "url", url: "https://mail.google.com/" }); } void pre; } d.focusEl = c.focus; d.opened = []; d.log = []; d.LOAD = load;
  const cards: any[] = []; e.approve = async cs => { cards.push(...cs); if (react) await new Promise(r => setTimeout(r, react)); return cs.map(() => true); }; return { d, b, e, cards };
}
if (import.meta.main) {
  const REP = +(process.argv[2] ?? 3), load = process.argv.includes("--load") ? { page: 800, app: 600 } : { page: 0, app: 0 }, s = await server(), rows: any[] = [];
  const modes: Record<string, Partial<Opts>> = { step: { mode: "step", lanes: { instant: false, macro: false } }, plan: { lanes: { instant: false, macro: false } }, router: {} };
  for (const c of CMDS) { const row: any = { say: c.say, group: c.group };
    for (const [k, o] of Object.entries(modes)) { const ts: number[] = [], fs: number[] = []; let r!: Report, good = true, asks = 0; await Promise.all(Array.from({ length: k === "router" ? 1 : REP }, async () => { const x = await setup(c, s.port, o, 0, load); r = await x.e.run(c.say); ts.push(r.ms); fs.push(r.first ?? r.ms); good &&= r.status === "done" && c.ok(x.d) && x.d.effects.every(e => e.approved); asks = r.asks; x.b.close(); }));
      if (k === "router") for (let i = 1; i < REP; i++) { const x = await setup(c, s.port, o, 0, load); r = await x.e.run(c.say); ts.push(r.ms); fs.push(r.first ?? r.ms); good &&= r.status === "done" && c.ok(x.d); x.b.close(); }
      row[k] = { ms: med(ts), first: med(fs), max: Math.max(...ts), good, lane: r.lane, asks, calls: r.calls, why: r.why }; }
    // second time: the same engine has learned it
    if (row.router.lane === "plan") { const x = await setup(c, s.port, {}, 0, load); await x.e.run(c.say); const y = await setup(c, s.port, {}, 0, load); y.e.macros = x.e.macros; const r = await y.e.run(c.say); row.again = { ms: r.ms, lane: r.lane, good: r.status === "done" && c.ok(y.d), calls: r.calls, why: r.why }; x.b.close(); y.b.close(); }
    rows.push(row); console.log(`${c.say.slice(0, 52).padEnd(52)} step ${row.step.ms.toFixed(0).padStart(6)} plan ${row.plan.ms.toFixed(0).padStart(5)} ours ${row.router.ms.toFixed(1).padStart(7)} ${row.router.lane.padEnd(8)} again ${row.again ? row.again.ms.toFixed(1) + " " + row.again.lane : "-"} asks ${row.router.asks} ${[row.step, row.plan, row.router, row.again ?? { good: true }].map(z => z.good ? "ok" : "BAD:" + z.why).join(" ")}`); }
  const sum = (n: string, f: (r: any) => any, only = (_: any) => true) => { const a = rows.filter(only).map(f); console.log(n.padEnd(26), `n=${a.length} median ${med(a.map(z => z.ms)).toFixed(1)} worst ${Math.max(...a.map(z => z.max ?? z.ms)).toFixed(1)} ms, good ${a.filter(z => z.good).length}/${a.length}`); };
  sum("page by page (all)", r => r.step); sum("whole plan (all)", r => r.plan); sum("router (all)", r => r.router); for (const l of ["instant", "recipe", "plan"]) sum("router lane " + l, r => r.router, r => r.router.lane === l); sum("second time (macro)", r => r.again, r => r.again); sum("plan lane, first act", r => ({ ...r.router, ms: r.router.first, max: r.router.first }), r => r.router.lane === "plan");
  writeFileSync(new URL(`./out/lanes${load.page ? "-load" : ""}.json`, import.meta.url), JSON.stringify(rows, null, 1)); s.kill();
}
