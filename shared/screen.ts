import type { ActionKind, Labels } from './tools.ts';

export type Lane = 'browser' | 'desktop';
/** `ref` comes from the newest look. Pixels are physical screen pixels (desktop) or viewport pixels (browser). */
export type ScreenTarget = { ref: string } | { x: number; y: number };
export type ScreenAction =
  | { do: 'press'; at: ScreenTarget; button?: 'left' | 'right'; count?: 1 | 2 }
  | { do: 'type'; into: ScreenTarget; text: string; replace?: boolean }
  | { do: 'keys'; chord: string[] }
  | { do: 'scroll'; at?: ScreenTarget; dy: number }
  | { do: 'open'; url: string }
  | { do: 'app'; name: string }
  | { do: 'focus'; windowId: string };

/** What code found at the target, read again at the moment of acting. Never written by the model. */
export type Fact = {
  lane: Lane; app: string; url?: string; title: string; role: string; name: string; labels: string[];
  editable: boolean; multiline: boolean; secret: boolean; disabled: boolean; href?: string; expands?: boolean;
  /** The page only says it is a tab, slider or row; how it is built does not show it. */
  claimed?: boolean; inForm?: boolean; search?: boolean; submits?: 'get' | 'post' | 'search'; content?: string;
  /** Current value of the field, when the helper can read it. Used to see an overwrite. */
  value?: string;
  /** UI Automation AutomationId of this control, empty when the app gives none. */
  automationId?: string;
  /** Canvas, cross-site frame, or nothing found: we cannot tell what it is. */
  opaque: boolean;
  /** Same control in the same place gives the same id. */
  id: string;
};
/** Maps onto the gate: go = risk 1 "local", ask = kind below, handoff = owner does it, block = refuse. */
export type Verdict =
  | { level: 'go' }
  /** group: may be part of one question for several steps. trust: the owner may choose "always allow this button in this program". */
  | { level: 'ask'; kind: ActionKind; why: string; group?: boolean; trust?: boolean; /** nothing is lost, sent or paid as far as its words show: with `asks.few` the owner's own order needs no question */ free?: boolean }
  | { level: 'handoff'; why: string }
  | { level: 'block'; why: string };

export type Control = { ref: string; role: string; name: string; value?: string; secret?: boolean; focused?: boolean; box?: [number, number, number, number]; /** UI Automation AutomationId. Empty or missing when the app gives none. */ automationId?: string; /** Same AutomationId, used by the chat maps. */ aid?: string };
export type Look = { epoch: number; at: number; lane: Lane; app: string; title: string; url?: string; windowId?: string; controls: Control[]; text?: string; jpeg?: { data: string; width: number; height: number; /** where its left top corner is on the screen, and how many screen pixels one pixel of it stands for */ x?: number; y?: number; scale?: number }; /** the other windows that are open, front first */ windows?: { id: string; title: string; app: string; min: boolean }[]; /** the window runs with higher rights than Jarvis has (as administrator): Windows lets nothing be pressed or typed there */ high?: true };

export type ScreenState = 'off' | 'ready' | 'running' | 'owner-has-control' | 'waiting-for-ok' | 'stopped' | 'unavailable';
export type ScreenStatus = {
  state: ScreenState; note?: string;
  /** Screen control refuses to start unless this is true. */
  watchingOwner: boolean;
  lanes: Partial<Record<Lane, 'works' | string>>; task?: string;
};
/** Result of trying to answer without a model. */
export type FastResult = { handled: false } | { handled: true; lane: 'instant' | 'recipe' | 'macro' | 'plan' | 'protocol'; say?: string; ok: boolean; ms: number; /** why not ok, for the journal; left out = it was tried and failed */ why?: 'unclear' | 'refused' | 'stopped' | 'no'; /** it takes minutes by its nature (a download, a poster), so nobody calls it slow */ long?: true; /** Set when `say` was made after looking at the screen: the chat it goes into takes these on. */ labels?: Labels };
