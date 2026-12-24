/** Finds a control by the name a person or a plan used. */
import type { Control, Look } from '../../shared/index.ts';
import { pick } from '../fastlane/text.ts';

/** Exact name, one clear near name, or nothing: never a guess between two. */
export function findControl(l: Look, name: string, o: { type?: boolean; role?: string } = {}): { hit?: Control; many?: string[] } {
  const can = l.controls.filter((c) => (o.type ? /^(edit|combo|document|textbox|searchbox|spinner|textarea)/.test(c.role) : !/^(text|heading|status|image|window|pane)\b/.test(c.role)) && (!o.role || c.role.startsWith(o.role)));
  const m = pick(name, can.map((c) => ({ names: [c.name], c }))); if (m.kind === 'one') return { hit: m.item.c }; if (m.kind === 'many') return { many: [...new Set(m.items.map((i) => i.c.name))] };
  const w = name.toLowerCase(), starts = can.filter((c) => w.length > 2 && c.name.toLowerCase().startsWith(w + ' ')); return starts.length === 1 ? { hit: starts[0]! } : {}; // "Send" for "Send (Ctrl-Enter)"
}
