/** Learned shortcuts: a sentence with replaceable parts mapped to plan lines. Approvals are never stored. */
import { clean, command } from "./text.ts";
type Macro = { re: RegExp; slots: number; lines: string[]; said: string; uses: number; bad: number };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const JOIN = /\b(and|then|after|unless|except|if|but|aur|not|dont|never)\b/;
/** Words whose meaning changes with time. A plan made for them is only reusable if it kept the day symbolic (when="tomorrow 17:00"). */
const STALE = /\b(latest|newest|last|first|today|tomorrow|tonight|yesterday|kal|aaj|now|next|this (week|month|morning|evening)|(mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)\b/;
export class Macros {
  list: Macro[] = [];
  /** Only call after every check in the run passed and the owner did not correct it. */
  learn(said: string, lines: string[]) {
    let t = command(said); if (STALE.test(t) && !(lines.some(l => / when="/.test(l)) && !lines.some(l => /\b20\d\d/.test(l)))) return false; const vals = new Set<string>();
    for (const l of lines) for (const m of l.matchAll(/="([^"]*)"/g)) vals.add(m[1]); for (const l of lines) { const m = /^fill [^=]+ = (.+)$/.exec(l); if (m) vals.add(m[1]); }
    const slots: string[] = []; let pat = t, out = lines.slice();
    for (const v of [...vals].sort((a, b) => b.length - a.length)) { const c = clean(v.replace(/^@/, "")); if (c.length < 3) continue; const at = pat.split(new RegExp(`(?<=^| )${esc(c)}(?= |$)`)); if (at.length !== 2) continue; const k = slots.push(c) - 1; pat = at.join(`\u0001${k}\u0002`); out = out.map(l => l.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(c)}(?![\\p{L}\\p{N}])`, "giu"), `\u0001${k}\u0002`)); }
    // Two replaceable parts side by side cannot be told apart later.
    if (/\u0002 ?\u0001/.test(pat)) return false; if (this.list.some(m => m.said === t)) return false;
    const order: number[] = []; const re = new RegExp("^" + pat.split(/(\u0001\d+\u0002)/).map(p => { const m = /^\u0001(\d+)\u0002$/.exec(p); if (m) { order.push(+m[1]); return "(.+?)"; } return esc(p); }).join("") + "$");
    out = out.map(l => l.replace(/\u0001(\d+)\u0002/g, (_, k) => `\u0001${order.indexOf(+k)}\u0002`)); this.list.push({ re, slots: slots.length, lines: out, said: t, uses: 0, bad: 0 }); return true;
  }
  match(raw: string): { lines: string[]; m: Macro } | null {
    const t = command(raw), hits = this.list.filter(m => m.bad < 2).map(m => ({ m, g: m.re.exec(t) })).filter(x => x.g); if (hits.length !== 1) return null; const { m, g } = hits[0];
    const vals = g!.slice(1); if (vals.some(v => JOIN.test(v) || /["\n]/.test(v) || v.length > 120)) return null;
    const orig = vals.map(v => { const i = raw.toLowerCase().indexOf(v); return i >= 0 ? raw.slice(i, i + v.length) : v; }); return { m, lines: m.lines.map(l => l.replace(/\u0001(\d+)\u0002/g, (_, k) => orig[+k])) };
  }
}
/** Usage habits for idle warm-up. Off until the owner agrees; stores only app/site ids and hour counts, on this computer. */
export class Habits {
  consent = false; private n = new Map<string, number[]>();
  note(id: string, hour: number) { if (!this.consent) return; const a = this.n.get(id) ?? Array(24).fill(0); this.n.set(id, a); for (let i = 0; i < 24; i++) a[i] *= 0.995; a[hour]++; }
  /** What is worth having ready at this hour, most likely first. */
  next(hour: number, k = 2) { if (!this.consent) return []; return [...this.n].map(([id, a]) => ({ id, s: a[hour] + 0.5 * (a[(hour + 23) % 24] + a[(hour + 1) % 24]) })).filter(x => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, k).map(x => x.id); }
  forget() { this.n.clear(); }
}
