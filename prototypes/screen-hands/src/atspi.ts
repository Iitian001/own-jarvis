// Linux accessibility tree as text, through libatspi (no Python needed).
import koffi from 'koffi';
import type { Rect } from './x11.ts';
const A = koffi.load('libatspi.so.0'), G = koffi.load('libglib-2.0.so.0'), O = koffi.load('libgobject-2.0.so.0');
const fn = (n: string, r: string, a: string[]) => A.func(n, r, a);
const init = fn('atspi_init', 'int', []), desktop = fn('atspi_get_desktop', 'void*', ['int']), count = fn('atspi_accessible_get_child_count', 'int', ['void*', 'void*']),
  child = fn('atspi_accessible_get_child_at_index', 'void*', ['void*', 'int', 'void*']), name = fn('atspi_accessible_get_name', 'void*', ['void*', 'void*']),
  role = fn('atspi_accessible_get_role_name', 'void*', ['void*', 'void*']), pidOf = fn('atspi_accessible_get_process_id', 'uint', ['void*', 'void*']),
  states = fn('atspi_accessible_get_state_set', 'void*', ['void*']), has = fn('atspi_state_set_contains', 'int', ['void*', 'int']),
  extents = fn('atspi_component_get_extents', 'void*', ['void*', 'int', 'void*']), nact = fn('atspi_action_get_n_actions', 'int', ['void*', 'void*']),
  doAct = fn('atspi_action_do_action', 'int', ['void*', 'int', 'void*']), setText = fn('atspi_editable_text_set_text_contents', 'int', ['void*', 'str', 'void*']),
  getText = fn('atspi_text_get_text', 'void*', ['void*', 'int', 'int', 'void*']), chars = fn('atspi_text_get_character_count', 'int', ['void*', 'void*']);
const gfree = G.func('g_free', 'void', ['void*']), unref = O.func('g_object_unref', 'void', ['void*']);
const str = (p: any) => { if (!p) return ''; const s = koffi.decode(p, 'char', -1) as string; gfree(p); return s; };
const ST = { editable: 7, enabled: 8, focused: 12, checked: 4, showing: 25, selected: 23 };
init(); A.func('atspi_set_timeout', 'void', ['int', 'int'])(300, 1000); // a hung app must not hang the hands
export type Node = { ref: any; role: string; name: string; rect: Rect; states: string[]; depth: number; value?: string };
const USEFUL = /button|entry|text|check|radio|menu|link|combo|list item|tab$|page tab|slider|spin|table cell|label|heading|icon/;
export function readApp(pid: number, max = 400): Node[] {
  const d = desktop(0); let app: any = null; const n = count(d, null);
  for (let i = 0; i < n && !app; i++) { const a = child(d, i, null); if (a && pidOf(a, null) === pid) app = a; }
  const out: Node[] = []; if (!app) return out;
  const walk = (a: any, depth: number) => {
    if (out.length >= max) return;
    const ss = states(a), showing = !!has(ss, ST.showing), r = str(role(a, null));
    if (depth > 1 && !showing) { unref(ss); return; } // hidden branch: skip the whole subtree
    if (USEFUL.test(r)) { const p = extents(a, 0, null); if (p) { const [x, y, w, h] = koffi.decode(p, 'int', 4) as number[]; gfree(p);
      const node: Node = { ref: a, role: r, name: str(name(a, null)), rect: { x: x!, y: y!, w: w!, h: h! }, depth, states: Object.entries(ST).filter(([k, v]) => k !== 'showing' && k !== 'enabled' && has(ss, v)).map(([k]) => k) };
      if (!has(ss, ST.enabled)) node.states.push('disabled');
      if (node.states.includes('editable') || r === 'text') node.value = str(getText(a, 0, Math.min(chars(a, null), 500), null));
      out.push(node); } }
    unref(ss); const c = count(a, null); for (let i = 0; i < c; i++) { const k = child(a, i, null); if (k) walk(k, depth + 1); }
  };
  walk(app, 0); return out;
}
export const press = (n: Node) => nact(n.ref, null) > 0 && !!doAct(n.ref, 0, null);
export const write = (n: Node, s: string) => !!setText(n.ref, s, null);
export const asText = (ns: Node[]) => ns.map((n, i) => `[${i}] ${n.role} "${n.name}"${n.value ? ` = "${n.value}"` : ''}${n.states.length ? ' (' + n.states.join(',') + ')' : ''}`).join('\n');
