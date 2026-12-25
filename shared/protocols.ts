import type { JobWhen } from './schedule.ts';

/** Where a window goes. As in Windows itself, plus "max" and "min". */
export type ProtocolPlace = 'left' | 'right' | 'top' | 'bottom' | 'topleft' | 'topright' | 'bottomleft' | 'bottomright' | 'center' | 'next' | 'max' | 'min';
/** One step. The list is closed: whatever is not in it cannot be saved. Nothing here can hold a yes: sending, paying and deleting ask again each time. */
export type ProtocolStep =
  | { do: 'open'; name: string; place?: ProtocolPlace }
  | { do: 'place'; name: string; place: ProtocolPlace }
  | { do: 'close'; name: string }
  /** mine: only what a protocol opened */
  | { do: 'closeAll'; mine?: true }
  | { do: 'volume'; level?: number; by?: number; mute?: boolean }
  | { do: 'brightness'; level?: number; by?: number }
  | { do: 'media'; what: 'play' | 'pause' | 'next' | 'prev' }
  | { do: 'say'; words: string }
  | { do: 'event'; day: 'today' | 'tomorrow' }
  | { do: 'briefing' } | { do: 'weather' }
  /** the Downloads folder into folders */
  | { do: 'sort' }
  | { do: 'wait'; seconds: number }
  | { do: 'lock' }
  /** any other sentence the fast lane knows without a model, in the owner's words. It is read again each time, with the windows that are open then. */
  | { do: 'order'; words: string };
export type ProtocolStart =
  | { on: 'time'; when: JobWhen } | { on: 'boot' } | { on: 'wake' }
  | { on: 'open' | 'close'; app: string }
  | { on: 'battery'; below: number } | { on: 'charger'; plugged: boolean }
  | { on: 'download' } | { on: 'network'; name: string };
/** `text`: the same in plain words, which can be changed and read back. */
export type Told<T> = T & { text: string };
export type Protocol = {
  id: string; name: string; /** the sentences that start it */ phrases: string[]; steps: Told<ProtocolStep>[]; starts: Told<ProtocolStart>[];
  on: boolean; /** came with Jarvis; off until the owner turns it on */ ready: boolean; about?: string; updated: number;
};
/** Not saved yet. The owner sees it and says yes or no. */
export type ProtocolDraft = {
  id: string; /** changes this one, otherwise a new one */ of?: string; name: string; phrases: string[]; steps: Told<ProtocolStep>[]; starts: Told<ProtocolStart>[];
  /** parts of the sentence that no step can do */ unknown: string[]; /** things to know before the yes, such as a program that is not on this laptop */ notes: string[]; /** a model wrote the steps from the owner's sentence */ thought: boolean;
};
export type ProtocolRow = { text: string; state: 'waiting' | 'running' | 'done' | 'failed' | 'skipped'; ms?: number; note?: string; /** for Undo */ callId?: string };
export type ProtocolRun = {
  id: string; protocolId: string; name: string; /** what started it, when it was not the owner */ because?: string; started: number; ms?: number;
  state: 'running' | 'done' | 'failed' | 'stopped'; /** waits until the owner's hands rest */ holds?: string; rows: ProtocolRow[]; summary?: string; /** what was to be told, when no chat shows it. Not kept. */ said?: string;
};
export type ProtocolTry = { rows: { text: string; note: string; ok: boolean }[] };
