import type { Fact, Lane, Look, RunHandle, ScreenTarget } from '../../shared/index.ts';
import type { Msg } from './hands.ts';

/** A place on screen: from the newest look, by pixel, by its name, or by AutomationId (bound when it appears). */
export type At = ScreenTarget | { name: string; role?: string } | { automationId: string; role?: string };
export type Step =
  /** shows: our own code chose this line because pressing it only shows something, a chat in the list or a video in the results. review.ts still checks that by its address. is: what it must still be called and lead to when it is pressed, because pages put other content into the same line. No tool input or plan line can set them. */
  | { do: 'press'; at: At; button?: 'left' | 'right'; count?: 1 | 2; shows?: boolean; is?: { name: string; href?: string } }
  | { do: 'type'; into?: At; text: string; replace?: boolean }
  | { do: 'keys'; chord: string }
  | { do: 'scroll'; dy: number }
  /** built: the address comes from our own recipe code. No tool input or plan line can set it, and control.ts drops it once the run holds private or outside data. */
  | { do: 'open'; url: string; built?: boolean; /** go there in the tab in front when it is on that site already, or is an empty new one. Only for a built address. */ here?: boolean; /** in a private window or not at all */ veiled?: boolean }
  | { do: 'app'; name: string }
  | { do: 'path'; path: string }
  | { do: 'focus'; windowId: string }
  | { do: 'window'; what: WindowDo; windowId?: string }
  /** Press at one place, move, let go at another: drawing, moving a slider, marking text. */
  | { do: 'drag'; from: At; to: At; /** how long it takes, 250 when left out */ ms?: number };
/** Jarvis's own painter (server/poster) in a Paint window that it opened itself. Only its code makes one; no tool input and no plan line can. `windows`: that window and its dialogs. `save`, `open`: the one file it may write and the one it may load. */
export type Easel = { windows: ReadonlySet<string>; save: string; open: string; /** Paint's own window for a colour or the size is open. It tells nobody what is in it, so the painter works there by place. */ blind?: boolean };
export const WINDOW_DO = ['min', 'max', 'restore', 'close', 'desktop', 'left', 'right', 'top', 'bottom', 'topleft', 'topright', 'bottomleft', 'bottomright', 'center', 'next'] as const;
/** min to desktop as in Windows; left to bottomright = that half or quarter of the screen; next = the other screen. */
export type WindowDo = (typeof WINDOW_DO)[number];
/** Who wrote the step. Decided by code: grammar rules = owner, plan lines = model, saved lines = macro. */
export type By = 'owner' | 'model' | 'macro';
export type Who = { run: RunHandle; by: By; ownerText: string; signal: AbortSignal; /** Opening a program: a window of its own is wanted, so only a start after this moment counts as "it is still coming". */ since?: number; /** The owner's sentence ordered one button press, and the picker only found which button is meant. Set by our own picker, never for a model that works on its own. */ picked?: boolean; /** The steps that are planned after this one, so one question can cover all of them. */ ahead?: () => Promise<Step[]>; easel?: Easel; /** together() only: these keys and words are one chain of our own that stays in the field which has the cursor */ chain?: true; /** A menu closes when the owner clicks "Allow" somewhere else. This opens it again and gives the ref of the same entry; the yes still fits only what it was given for. */ again?: () => Promise<string> };

/**
 * Which program a window really belongs to, read by the helper from the running process, never from the title.
 * FOR THE HELPER AGENT: `fact` answers with `path` (QueryFullProcessImageNameW, full path) and `pkg` (GetPackageFamilyName of that process, "" when it has none),
 * and Desktop.read() copies them: `program: { path: r.path, pkg: r.pkg }`. The same two fields on every row of `windows` work too: control.ts looks there when the fact has none. For a Store app whose window belongs to ApplicationFrameHost.exe: the app itself, that is the
 * process of the child window of class Windows.UI.Core.CoreWindow. Missing = unknown, and an unknown program never counts as harmless.
 */
export type Program = { path?: string; pkg?: string };
/** A fact plus what the driver needs to act on exactly that thing. */
export type Found = Fact & { /** a box or a choice on the desktop: does it stand ticked now? */ ticked?: boolean; /** a button or a line of a list that tells it: is it chosen now? */ on?: boolean; program?: Program; /** Windows' own name for the kind of window: #32770 is a dialog, CabinetWClass a folder in File Explorer */ class?: string; /** a drag that ends in the window it began in */ within?: boolean; /** what stands in "File name" of a window for saving */ saveAs?: string; /** The helper itself insists on a yes for this ("deletes something"). Without a yes just now, emit() refuses. */ mustAsk?: string; /** Some field in the window cannot be read, so the question cannot show it. `content` says which. */ blind?: boolean; /** Word and Excel. deep: `value` did not come from the list of controls but from a full reading of the window. unread: there may be text, but nothing tells which */ deep?: boolean; unread?: boolean; ticket: { /** the helper's one-use ticket for exactly this; `asked`: made while preparing a question, so it covers everything filled in */ pass?: string; asked?: boolean; step?: Msg; x?: number; y?: number; box?: [number, number, number, number]; windowId?: string; target?: string } };
export interface Driver {
  readonly lane: Lane;
  look(o: { picture?: boolean; picturesOk?: boolean; signal: AbortSignal }): Promise<Look>;
  /** What this step would touch, read now. Touches nothing. `fresh`: for a question to the owner, so what is filled in is read again from the window itself. */
  fact(s: Step, signal: AbortSignal, fresh?: boolean): Promise<Found>;
  /** Does it. Only control.ts may call this, from inside the gate, so the step is allowed: by a rule, a trusted button, a yes for the whole plan, or a yes just now. `approved` is true only for the last one. Helper tickets are needed in every case: take them from the fact this step was judged by. */
  emit(s: Step, f: Found, o: { approved: boolean; signal: AbortSignal; /** called at the last moment before the step leaves our hands; an error after it can mean that it was done */ handed?: () => void }): Promise<void>;
}
/** Refused by a rule. `level`: block = never, handoff = the owner does it, now = not possible at the moment. */
export class Refused extends Error { readonly level: 'block' | 'handoff' | 'now'; constructor(level: Refused['level'], why: string) { super(why); this.name = 'Refused'; this.level = level; } }
/** Something the owner said yes to was pressed, and nothing tells whether it worked. Never pressed again, never called "not done". */
export class Pressed extends Refused { constructor(what: string, did = 'it worked') { super('now', `I pressed ${what}, but cannot see whether ${did}; please check.`); this.name = 'Pressed'; } }
/** The screen is not as expected. Look again and plan again. */
export class Replan extends Error { constructor(why: string) { super(why); this.name = 'Replan'; } }
/** The owner used the mouse or keyboard before this step began. Nothing was touched, so looking again and repeating the step is safe. */
export class Moved extends Replan { constructor(why = 'You used the mouse or keyboard, so I look again first.') { super(why); } }
/** The owner took the mouse or keyboard in the middle of a step. */
export class OwnerMoved extends Error { constructor(why = 'You took over, so I paused.') { super(why); this.name = 'OwnerMoved'; } }
export class Stopped extends Error { constructor(why = 'Stopped.') { super(why); this.name = 'Stopped'; } }
export const nothing = (lane: Lane, app = '', title = ''): Found => ({ lane, app, title, role: 'none', name: '', labels: [], editable: false, multiline: false, secret: false, disabled: false, opaque: true, id: '', ticket: {} });
export const sleep = (ms: number, s?: AbortSignal): Promise<void> => new Promise((ok, no) => { if (s?.aborted) return no(new Stopped()); const t = setTimeout(() => { s?.removeEventListener('abort', ab); ok(); }, ms); const ab = () => { clearTimeout(t); no(new Stopped()); }; s?.addEventListener('abort', ab, { once: true }); });
/** Program names of browsers. Kept here because this file loads nothing else. */
export const BROWSERS = /^(chrome|chromium|msedge|firefox|librewolf|waterfox|palemoon|basilisk|seamonkey|floorp|zen|mullvadbrowser|tor|brave|opera(_\w+|gx)?|vivaldi|arc|dia|comet|atlas|chatgpt ?atlas|helium|thorium|supermium|ungoogled-?chromium|cent(browser)?|slimjet|iridium|epic|yandex|whale|naver ?whale|maxthon|sidekick|sigmaos|wavebox|shift|avastbrowser|avgbrowser|ccleanerbrowser|securebrowser|ucbrowser|360(se|chrome)x?|qqbrowser|sogouexplorer|duckduckgo|iexplore|falkon|midori|konqueror|browser)(\.exe)?$/i;
/** Our own window, the Jarvis program. Whatever its title says, nothing in it is ever pressed or typed. */
export const OWN_APP = /^jarvis(\.exe)?$/i;
