/** What Jarvis thinks, taken only from what really happens: the model's own summary of its thinking, and the steps he takes. Nothing here makes a thought up. */
import type { Place } from '../core/mind.ts';
import type { ToolRow, Turn } from './store.ts';

const KIND: [RegExp, Place][] = [
  [/^(memory_|remember|forget|recall|find_(notes|contact|files|tools)|history_|mail_(search|list|read|thread|attachments)|calendar_events|list_|read_(file|artifact|clipboard|notifications))/, 'recall'],
  [/^(screen_look|look_|watch|read_page|web_search|news|weather|markets|download_page_picture|system_status|project_status|home_state)/, 'see'],
  [/^(mail_|notify|save_note|change_note|write_|copy_to_paste|show_card|remind)/, 'speak'],
  [/^(calculate|convert_|ask_council|keep_plan|start_mission|continue_mission|do_together|code_|improve_)/, 'choose'],
];
/** In which part of the mind a step belongs. What he does with his hands is the rest. */
export const placeOf = (tool: string): Place => KIND.find(([r]) => r.test(tool))?.[1] ?? 'move';

const MAX = 92;
const short = (s: string): string => { const t = s.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim(); if (t.length <= MAX) return t; const cut = t.slice(0, MAX), i = cut.lastIndexOf(' '); return cut.slice(0, i > 40 ? i : MAX).replace(/[,;:]$/, '') + '…'; };
/** The finished thoughts in a summary, in their order. ChatGPT puts a heading in bold over each one; other models just write, then it is their sentences. A thought that is still being written is left out. */
export function thoughtsIn(reasoning: string): string[] {
  const heads = [...reasoning.matchAll(/\*\*([^*\n]{3,160})\*\*/g)].map((m) => short(m[1]!)); if (heads.length) return heads;
  return (reasoning.match(/[^.!?\n]{12,}[.!?](?=\s|$)|[^.!?\n]{12,}(?=\n)/g) ?? []).map(short);
}
export type Thought = { id: string; at: Place; text: string; /** he dropped it, or it did not work */ dropped?: boolean; live?: boolean };
/** One step as he takes it: its name, and what it is about when that can be said in one line. */
const step = (t: ToolRow): Thought => { const one = t.preview.split('\n').find((x) => x.trim())?.trim() ?? ''; return { id: t.callId, at: placeOf(t.name), text: short(t.note && !t.done ? `${t.title}: ${t.note}` : one && !one.startsWith('{') && one !== t.title ? `${t.title}: ${one}` : t.title), dropped: !!t.done && !t.done.ok, live: !t.done }; };
export function thoughtsOf(turn: Turn | undefined): Thought[] {
  if (!turn) return []; const own = thoughtsIn(turn.reasoning).slice(-2).map((text, i, l): Thought => { const n = thoughtsIn(turn.reasoning).length - l.length + i; return { id: `think-${n}`, at: n % 2 ? 'speak' : 'plan', text }; });
  return [...own, ...turn.tools.slice(-4).map(step)];
}
