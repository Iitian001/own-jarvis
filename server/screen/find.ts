/** Finds a control by the name a person or a plan used. */
import type { Control, Look } from '../../shared/index.ts';
import { pick } from '../fastlane/text.ts';

const inside = (a: Control, b: Control): boolean => !!a.box && !!b.box && a !== b && a.box[0] >= b.box[0] - 1 && a.box[1] >= b.box[1] - 1 && a.box[0] + a.box[2] <= b.box[0] + b.box[2] + 1 && a.box[1] + a.box[3] <= b.box[1] + b.box[3] + 1;
/** Windows builds a drop-down field from a list, a text field with the same name and a small "Open" arrow. A person sees one field, and no button called "Open". */
const parts = (l: Look, type?: boolean): Set<Control> => {
  const out = new Set<Control>(); for (const c of l.controls) if (/^combo\b/.test(c.role)) for (const p of l.controls) if (inside(p, c)) { if (type && /^(edit|textbox)\b/.test(p.role) && p.name === c.name) out.add(c); if (!type && /^button\b/.test(p.role) && /^(open|close|öffnen|schließen)$/i.test(p.name)) out.add(p); } return out;
};
/** Exact name, one clear near name, or nothing: never a guess between two. */
export function findControl(l: Look, name: string, o: { type?: boolean; role?: string } = {}): { hit?: Control; many?: string[] } {
  const skip = parts(l, o.type), can = l.controls.filter((c) => !skip.has(c) && (o.type ? /^(edit|combo|document|textbox|searchbox|spinner|textarea)/.test(c.role) : !/^(text|heading|status|image|window|pane)\b/.test(c.role)) && (!o.role || c.role.startsWith(o.role)));
  const m = pick(name, can.map((c) => ({ names: [c.name], c }))); if (m.kind === 'one') return { hit: m.item.c }; if (m.kind === 'many') return { many: [...new Set(m.items.map((i) => i.c.name))] };
  const w = name.toLowerCase(), starts = can.filter((c) => w.length > 2 && c.name.toLowerCase().startsWith(w + ' ')); return starts.length === 1 ? { hit: starts[0]! } : {}; // "Send" for "Send (Ctrl-Enter)"
}
