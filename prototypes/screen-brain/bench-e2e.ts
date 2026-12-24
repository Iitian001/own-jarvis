/** Same task, same script, same hands. Only the loop design and the simulated model delay change. */
import { rig } from "./src/rig.ts"; import { Loop, type Opt } from "./src/loop.ts"; import { FakeBrain } from "./src/brain.ts"; import { Macros } from "./src/macros.ts"; import { GOAL, order } from "./tasks.ts"; import { writeFileSync } from "node:fs"; import { loadavg } from "node:os";
const r = await rig(+(process.env.D ?? 94)); const REPS = +(process.env.REPS ?? 3);
const models = { none: { ttft: 0, tps: 0 }, "Luna none 1.09s/119tps": { ttft: 1090, tps: 119 }, "Luna low 1.91s/116tps": { ttft: 1910, tps: 116 }, "Terra low 3.71s/59tps": { ttft: 3710, tps: 59 } } as const;
const modes: Record<string, { per?: number; opt: Partial<Opt>; macro?: boolean }> = {
  "1 action per call + 1s wait": { per: 1, opt: { ahead: false, stream: false, fixedWait: 1000 } },
  "1 action per call, settle": { per: 1, opt: { ahead: false, stream: false } },
  "batches": { opt: { ahead: false, stream: false } },
  "batches+stream": { opt: { ahead: false, stream: true } },
  "batches+stream+ahead": { opt: { ahead: true, stream: true } },
  "macro replay": { opt: {}, macro: true },
};
const only = process.argv.slice(2); const rows: any[] = [];
for (const [mn, sp] of Object.entries(models)) for (const [n, m] of Object.entries(modes)) {
  if (only.length && !only.some((x) => mn.startsWith(x))) continue; const ms: number[] = []; let last: any;
  for (let i = 0; i < REPS; i++) {
    await r.page.goto(r.app.url + "/"); await new Promise((s) => setTimeout(s, 200)); r.app.state.orders.length = 0; const macros = m.macro ? new Macros() : undefined;
    if (macros) { const l0 = new Loop(r.eyes, r.hands, r.world, undefined, { macros }); l0.approve = async () => true; await l0.run(GOAL(), new FakeBrain(order())); await r.page.goto(r.app.url + "/"); r.app.state.orders.length = 0; }
    const l = new Loop(r.eyes, r.hands, r.world, undefined, { ...m.opt, macros }); l.approve = async () => true; const b = new FakeBrain(order(), sp, m.per); last = await l.run(GOAL(), b);
    if (last.status !== "done" || r.app.state.orders.length !== 1) { console.log("BAD", mn, n, last.status, last.why); continue; } ms.push(last.ms); last.tokens = b.tokens;
  }
  ms.sort((a, b) => a - b); const row = { model: mn, mode: n, p50_s: +(ms[ms.length >> 1] / 1000).toFixed(2), min_s: +(ms[0] / 1000).toFixed(2), max_s: +(ms.at(-1)! / 1000).toFixed(2), runs: ms.length, calls: last.calls, tokens: last.tokens }; rows.push(row); console.log(JSON.stringify(row));
}
writeFileSync(`out/e2e-${only[0]?.split(" ").join("-") ?? "all"}.json`, JSON.stringify({ load: loadavg(), rows }, null, 1)); await r.close(); process.exit(0);
