/**
 * Learned shortcuts: a sentence with replaceable parts mapped to plan lines. Replaying one goes through the same gate as anything
 * else, and approvals are never stored. Only plans made from the owner's words alone are learned, never one that read a screen.
 */
import { createHash } from 'node:crypto';
import type { Db } from '../core/db.ts';
import { clean, command } from './text.ts';

type Saved = { re: string; lines: string[]; bad: number };
type Macro = Saved & { name: string; said: string; uses: number; rx: RegExp };
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const JOIN = /\b(and|then|after|unless|except|if|but|aur|not|dont|never)\b/;
/** Words whose meaning changes with time. A plan made for them is only reusable if it kept the day symbolic (when="tomorrow 17:00"). */
const STALE = /\b(latest|newest|last|first|today|tomorrow|tonight|yesterday|kal|aaj|now|next|this (week|month|morning|evening)|(mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)\b/;
/** A plan that tells the owner something is an answer to that one moment, no way of doing things. "I can't recreate the Mona Lisa" was learned like this and came back every time without anybody thinking (laptop, 28 Dec 2026). */
const talks = (lines: string[]): boolean => lines.some((l) => /^say\b/i.test(l));
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const A = '\u0001', Z = '\u0002';

export class Macros {
  private db: Db; private list: Macro[] = [];
  constructor(db: Db) { this.db = db; this.load(); }
  private load(): void {
    this.list = (this.db.prepare('select * from macros').all() as { name: string; phrase: string; steps: string; sha: string; uses: number }[]).flatMap((r) => { if (sha(r.phrase + r.steps) !== r.sha) return []; try { const s = JSON.parse(r.steps) as Saved; if (talks(s.lines)) return []; return [{ ...s, name: r.name, said: r.phrase, uses: r.uses, rx: new RegExp(s.re) }]; } catch { return []; } });
  }
  /** What would be saved for this sentence, or null when it is not safe to reuse. */
  make(said: string, lines: string[]): { name: string; phrase: string; steps: string } | null {
    const t = command(said); if (!lines.length || talks(lines) || t.length > 300 || (STALE.test(t) && !(lines.some((l) => / when="/.test(l)) && !lines.some((l) => /\b20\d\d/.test(l))))) return null;
    if (this.list.some((m) => m.said === t)) return null; const vals = new Set<string>();
    for (const l of lines) { for (const m of l.matchAll(/="([^"]*)"/g)) vals.add(m[1]!); const m = /^(?:fill|site) [^=]+ = (.+)$/.exec(l) ?? /^play (.+)$/.exec(l); if (m) vals.add(m[1]!); }
    let n = 0, pat = t, out = lines.slice();
    for (const v of [...vals].sort((a, b) => b.length - a.length)) { const c = clean(v.replace(/^@/, '')); if (c.length < 3) continue; const at = pat.split(new RegExp(`(?<=^| )${esc(c)}(?= |$)`)); if (at.length !== 2) continue; const k = n++; pat = at.join(A + k + Z); out = out.map((l) => l.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(c)}(?![\\p{L}\\p{N}])`, 'giu'), A + k + Z)); }
    if (/\u0002 ?\u0001/.test(pat)) return null; // two replaceable parts side by side cannot be told apart later
    const order: number[] = []; const re = '^' + pat.split(/(\u0001\d+\u0002)/).map((p) => { const m = /^\u0001(\d+)\u0002$/.exec(p); if (m) { order.push(+m[1]!); return '(.+?)'; } return esc(p); }).join('') + '$';
    out = out.map((l) => l.replace(/\u0001(\d+)\u0002/g, (_, k: string) => A + order.indexOf(+k) + Z));
    return { name: 'm-' + sha(t).slice(0, 12), phrase: t, steps: JSON.stringify({ re, lines: out, bad: 0 } satisfies Saved) };
  }
  save(m: { name: string; phrase: string; steps: string }): void { this.db.prepare('insert or replace into macros(name,phrase,steps,sha,uses,last_used,created) values(?,?,?,?,0,null,?)').run(m.name, m.phrase, m.steps, sha(m.phrase + m.steps), Date.now()); this.load(); }
  match(raw: string): { name: string; lines: string[] } | null {
    const t = command(raw), hits = this.list.filter((m) => m.bad < 2).map((m) => ({ m, g: m.rx.exec(t) })).filter((x) => x.g); if (hits.length !== 1) return null; const { m, g } = hits[0]!;
    const vals = g!.slice(1); if (vals.some((v) => JOIN.test(v) || /["\n]/.test(v) || v.length > 120)) return null;
    const orig = vals.map((v) => { const i = raw.toLowerCase().indexOf(v); return i >= 0 ? raw.slice(i, i + v.length) : v; }); return { name: m.name, lines: m.lines.map((l) => l.replace(/\u0001(\d+)\u0002/g, (_, k: string) => orig[+k]!)) };
  }
  used(name: string, ok: boolean): void { const m = this.list.find((x) => x.name === name); if (!m) return; m.bad = ok ? 0 : m.bad + 1; const steps = JSON.stringify({ re: m.re, lines: m.lines, bad: m.bad } satisfies Saved); this.db.prepare('update macros set uses=uses+1, last_used=?, steps=?, sha=? where name=?').run(Date.now(), steps, sha(m.said + steps), name); }
  all(): { name: string; phrase: string; lines: string[]; uses: number; paused: boolean }[] { return this.list.map((m) => ({ name: m.name, phrase: m.said, lines: m.lines, uses: m.uses, paused: m.bad >= 2 })); }
  forget(name: string): boolean { const ok = this.db.prepare('delete from macros where name=?').run(name).changes === 1; this.load(); return ok; }
}
