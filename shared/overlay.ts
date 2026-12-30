/** The command bar, the glass display and the small Jarvis on the desktop: native/windows-app/src/top.rs draws them, server/overlay answers for them. */
export const BAR_KEYS = 'Ctrl+Alt+Space';
/** Ours already: the big window, and yes and no to a question on the glass display. */
const TAKEN: ReadonlySet<string> = new Set(['Ctrl+Alt+J', 'Ctrl+Alt+Y', 'Ctrl+Alt+N']);
/** One spelling for a shortcut, or undefined. The same rule as `chord` in top.rs: two of Ctrl, Alt, Shift and Win (not only Shift), and one letter, digit, F1 to F12 or Space. */
export function barKeys(text: string): string | undefined {
  const mods = new Set<string>(); let key: string | undefined;
  for (const p of text.toLowerCase().split(/\s*\+\s*/).map((x) => x.trim())) {
    const m = ({ ctrl: 'Ctrl', control: 'Ctrl', strg: 'Ctrl', alt: 'Alt', shift: 'Shift', win: 'Win', windows: 'Win' } as Record<string, string>)[p]; if (m) { mods.add(m); continue; }
    if (key || !/^(space|[a-z0-9]|f([1-9]|1[0-2]))$/.test(p)) return undefined; key = p === 'space' ? 'Space' : p.toUpperCase();
  }
  const t = [...['Ctrl', 'Alt', 'Shift', 'Win'].filter((m) => mods.has(m)), key].join('+'); return key && mods.size >= 2 && !TAKEN.has(t) ? t : undefined;
}
/** What the program with the bar last said about itself. `here` is false when it is not running. */
export type OverlayStatus = { here: boolean; /** the shortcut that works now; empty: none */ keys: string; /** plain reason when it is not the one that was asked for */ why: string };
