/** Which programs, and which of their buttons, are known to be harmless. Short on purpose: a program is here only after somebody went through everything it can do. */
import type { Program } from './types.ts';

export type Harmless = { name: string; /** package family: the last part is Microsoft's publisher number, which no other maker can use */ pkg?: string; /** file in the Windows system folder, where only an administrator can put one */ file?: string; /** single keys that work like its buttons */ keys?: RegExp };
const CALC_KEYS = /^(\w|[.,=*/%^!()-]|plus|minus|num(\d|plus|minus|multiply|divide|point|enter)|enter|backspace|delete|f9)$/;
/**
 * Looked at and left out, because they can do more than show something:
 * Notepad, Paint, Word (overwrite files, print), Photos, Snipping Tool (delete, share), Clock (deletes alarms, signs in, links accounts), Sticky Notes and To Do (delete, sync to other
 * devices), Media Player and VLC (delete from the library, open addresses), Weather, News, Solitaire (adverts, shop), Maps, Camera, Voice Recorder (records), Settings, File Explorer, every browser.
 */
export const HARMLESS: Harmless[] = [
  { name: 'Calculator', pkg: 'microsoft.windowscalculator_8wekyb3d8bbwe', keys: CALC_KEYS },
  { name: 'Calculator', file: 'win32calc.exe', keys: CALC_KEYS }, // the older one, on Windows without the Store
  { name: 'Character Map', file: 'charmap.exe' },
];
const root = (process.env.SystemRoot ?? 'C:\\Windows').toLowerCase().replaceAll('/', '\\');
/** By the running process, never by the title or the file name alone: any program can call itself calculator.exe. */
export function harmlessProgram(p: Program | undefined): Harmless | undefined {
  const pkg = p?.pkg?.toLowerCase(), path = p?.path?.toLowerCase().replaceAll('/', '\\');
  return HARMLESS.find((h) => (h.pkg ? pkg === h.pkg : !pkg && (path === `${root}\\system32\\${h.file}` || path === `${root}\\syswow64\\${h.file}`)));
}
/** The program part of a trusted button. Empty = not known for sure, and then nothing can be trusted there. */
export const programId = (p: Program | undefined): string => p?.pkg?.toLowerCase() || p?.path?.toLowerCase() || '';
