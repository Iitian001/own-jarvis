import { told as lineTold, type Line } from './lines.ts';

/** The steps an order in Blender is made of. Only our own code makes them, from a fixed list of entries, checked numbers and checked names. */
export type Move =
  /** An entry of Blender's menus, found by its exact name. then: the keys for the tool it starts. see: "name" = Blender must show it as its last step; "nothing" = the picture need not change. slow: how long it may work. when: only if the colour that was just given does not show in the view. */
  | { do: 'menu'; path: string[]; then?: string[]; see?: 'name' | 'nothing'; slow?: number; when?: 'colourless' }
  /** Blender's own key for moving, turning, sizing or doubling: numbers follow only when the tool has really begun. path: the same tool in the menus, when the key does something else here. */
  | { do: 'tool'; key: 'g' | 'r' | 's' | 'shift+d'; then: string[]; say: string; path: string[] }
  | { do: 'keys'; keys: string[]; say: string; see?: 'nothing'; none?: string }
  | { do: 'play'; on: boolean }
  /** Chooses one thing by the name it has in Blender's list of everything: the last or the first with that name. */ | { do: 'pick'; name: string; which: 'last' | 'first' }
  /** A number in the panel on the right. */ | { do: 'field'; name: string; value: string }
  /** Writes down a value at this moment of the animation: the name of the field in the panel, and what to type to find it. */ | { do: 'mark'; name: string }
  /** A colour in the panel on the right, as six letters. */ | { do: 'paint'; name: string; hex: string }
  /** One of the lines in lines.ts, in Blender's own console, with Blender's answer. */ | { do: 'line'; line: Line; /** the same with keys and the pointer, when the clipboard cannot be used */ hand?: Move[] }
  /** Right after Blender was started: waits for its first picture and closes its start window with Esc. */ | { do: 'start' }
  | { do: 'render' } | /** Ctrl+S: the file it already has */ { do: 'resave' } | { do: 'save'; name: string; /** the owner said yes to writing over the file with this name */ over?: true };

/** The key for one letter. Blender gets real keys, not text: letters that only exist as text do not reach it. Signs above the numbers are pressed with Shift, as on an English or Indian keyboard. */
export const keyOf = (c: string): string | undefined => c === ' ' ? 'space' : c === '.' ? 'period' : c === '-' ? 'minus' : c === ',' ? 'comma' : /[a-z0-9/]/.test(c) ? c : /[A-Z]/.test(c) ? `shift+${c.toLowerCase()}` : /[&()_*]/.test(c) ? `shift+${c}` : undefined;
export const spell = (t: string): string[] => [...t].map((c) => { const k = keyOf(c); if (!k) throw new Error(`There is no key for "${c}".`); return k; });
/** What is typed to find an entry: all parts of its path. */
export const typed = (path: string[]): string => path.join(' ');

/**
 * All that may be pressed for a move, in the pieces in which `hand.ts` presses them. Anything else ends the order: `seat.ts` compares. Esc is always allowed, because it only takes something back.
 * `click`: a press of the mouse at one place is part of it.
 */
export function script(m: Move): { keys: string[][]; click?: true } {
  const search = (path: string[], then?: string[]): string[][] => [['f3'], spell(typed(path)), ['down'], ['down'], ['enter'], ...(then?.length ? [then] : [])], panel = (name: string): string[][] => [['ctrl+f'], ['ctrl+a', ...spell(name)], ['enter'], ['alt+f']];
  switch (m.do) {
    case 'menu': return { keys: search(m.path, m.then) };
    case 'tool': return { keys: [[m.key], ...(m.then.length ? [m.then] : []), ...search(m.path)] };
    case 'keys': return { keys: Array.from({ length: Math.ceil(m.keys.length / 40) }, (_, i) => m.keys.slice(i * 40, i * 40 + 40)) };
    case 'play': return { keys: search(['View', 'Play Animation']) };
    case 'pick': return { keys: panel(m.name), click: true };
    case 'field': return { keys: [...panel(m.name), ['ctrl+a', ...spell(m.value), 'enter']] };
    case 'mark': return { keys: [...panel(m.name), ['i']] };
    case 'paint': return { keys: [...panel(m.name), ...panel('New'), ['enter'], ['enter'], ['enter'], ['ctrl+a', ...spell(m.hex), 'enter']] };
    case 'line': return { keys: [['shift+f4'], ...search(['Console', 'Clear Line']), ['shift+enter', 'ctrl+v', 'enter'], ...Object.values(BACK).map((k) => [k]), ...(m.line.t === 'picture' ? [['f12'], ['home'], ...search(['Render', 'Render Image'])] : []), ...(m.hand ?? []).flatMap((h) => script(h).keys)], ...((m.hand ?? []).some((h) => script(h).click) ? { click: true as const } : {}) };
    case 'start': return { keys: [] }; case 'resave': return { keys: [['ctrl+s']] };
    case 'render': return { keys: [...search(['Render', 'Render Image']), ['home']] };
    case 'save': return { keys: [...search(['File', 'Save As...']), ['ctrl+a', ...spell(m.name), 'enter']], click: true };
  }
}
/** Blender's own keys that turn an area back into what it was before the console. */
export const BACK: Record<string, string> = { VIEW_3D: 'shift+f5', DOPESHEET_EDITOR: 'shift+f12', GRAPH_EDITOR: 'shift+f6', NODE_EDITOR: 'shift+f3', IMAGE_EDITOR: 'shift+f10', PROPERTIES: 'shift+f7', OUTLINER: 'shift+f9', TEXT_EDITOR: 'shift+f11', SEQUENCE_EDITOR: 'shift+f8' };
/** The move in words, for the question and the log. */
export function told(m: Move): string {
  switch (m.do) {
    case 'menu': return m.path.join(' ▸ ') + (m.then ? `: ${m.then.join(' ')}` : ''); case 'tool': case 'keys': return m.say; case 'start': return 'close its start window (Esc)'; case 'resave': return 'save the file it has (Ctrl+S)'; case 'play': return m.on ? 'play the animation' : 'stop the animation';
    case 'pick': return `choose ${m.name}`; case 'field': return `${m.name}: ${m.value}`; case 'mark': return `remember ${m.name} at this moment`; case 'paint': return `${m.name}: #${m.hex}`; case 'render': return 'make a picture'; case 'line': return lineTold(m.line); case 'save': return `save as "${m.name}"`;
  }
}
