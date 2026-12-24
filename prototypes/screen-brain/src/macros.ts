/** Successful runs become replayable recipes: named targets, values that came from the owner's words become slots. */
import { DatabaseSync } from "node:sqlite";
import type { Action } from "./types.ts";
export type Macro = { id: number; pattern: string; steps: { title: string; action: Action }[]; ok: number; bad: number };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export class Macros {
  db: DatabaseSync;
  constructor(file = ":memory:") { this.db = new DatabaseSync(file); this.db.exec("create table if not exists macros(id integer primary key, pattern text unique, steps text, ok int default 1, bad int default 0, updated text default current_timestamp)"); }
  learn(goal: string, steps: Macro["steps"]) {
    // Only quoted values are slots: predictable, and the owner can see exactly what will vary.
    const slots = [...goal.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const pattern = goal.replace(/"[^"]+"/g, '"\u0000"'); let j = JSON.stringify(steps);
    slots.forEach((v, i) => { j = j.replace(new RegExp(esc(JSON.stringify(v).slice(1, -1)), "gi"), `{{${i}}}`); });
    this.db.prepare("insert into macros(pattern,steps) values(?,?) on conflict(pattern) do update set steps=excluded.steps, ok=ok+1, updated=current_timestamp").run(pattern, j);
  }
  match(goal: string): Macro | null {
    const v = [...goal.matchAll(/"([^"]+)"/g)].map((m) => m[1]); const row = this.db.prepare("select * from macros where pattern=? and bad<ok+2").get(goal.replace(/"[^"]+"/g, '"\u0000"')) as any;
    if (!row) return null; const steps = row.steps.replace(/\{\{(\d+)\}\}/g, (_: string, i: string) => JSON.stringify(v[+i]).slice(1, -1));
    return { ...row, steps: JSON.parse(steps) };
  }
  failed(id: number) { this.db.prepare("update macros set bad=bad+1 where id=?").run(id); }
}
