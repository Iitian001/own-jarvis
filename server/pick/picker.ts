/**
 * Chooses a command or a button that EXISTS, for a sentence the grammar could not place, before the big model is asked. Commands by their words alone (no model) unless the owner turned it off; a model, or a pick among buttons, only when the owner turned it on.
 * What it may do is decided here by code, not by the model: it only gives back one of the options that code made, a sure winner or nothing. Its steps then go the way of steps
 * a model planned (by: 'model'), never the owner's: nothing it picks counts as named by the owner or as a yes, so whatever asked before still asks.
 * Never picked, whatever the model says: sending, buying, deleting, closing, passwords, commands, installing. A sentence that speaks of them is not even shown to it.
 */
import type { Control, Look } from '../../shared/index.ts';
import type { Settings } from '../../shared/settings.ts';
import { notPlan, type Act, type Ctx } from '../fastlane/grammar.ts';
import { clean, command } from '../fastlane/text.ts';
import { asker, MOST, type Asker } from './ask.ts';
import { called, choices, FIXED } from './commands.ts';
import { forButton, forCommand, NOT, winner } from './questions.ts';
import { buttonByWords, byWords, plain } from './words.ts';

/** How sure each model must be, from the measurement in docs/research/pick.md: hardly any wrong pick, even when many are left to the big model. A model that was not measured has to be very sure. */
const SURE: [RegExp, { command: number; button: number }][] = [[/d3-lite/i, { command: 0.9, button: 0.95 }], [/kev-4b/i, { command: 0.7, button: 0.8 }], [/qwen3\.5-4b/i, { command: 0.8, button: 0.8 }], [/./, { command: 0.95, button: 0.98 }]];
export const sureOf = (model: string): { command: number; button: number } => SURE.find(([re]) => re.test(model || '?'))![1];
/** Harm, in English and Hindi. In a sentence: nobody picks. On a button: it may stand in the list, so that it draws the pick to itself, but it is never handed over. */
const HARM = /\b(send|sent|post|publish|share|submit|forward|reply|mail|email|message|msg|call|invite|buy|pay|order|book|purchase|checkout|check out|basket|cart|subscribe|donate|transfer|delete|remove|erase|clear|discard|trash|dustbin|bin|uninstall|install|format|reset|restart|reboot|shut|shutdown|log ?(?:out|off|in)|sign ?(?:out|in|up)|leave|quit|exit|end call|hang ?up|close|kill|block|report|archive|pass ?words?|passcode|pin|otp|login|accept|agree|allow|approve|confirm|authori[sz]e|unlock|lock|run|execute|terminal|bhej\w*|kharid\w*|hatao|hata do|mita\w*|band kar\w*|nikal\w*|paste|cut|print)\b/i;
/** More than one order, a time, somebody else's thing, a wish that it be so only later: work for the brain. */
const MORE = /\b(and|then|aur|phir uske|if|agar|unless|until|when|jab|after|remind|yaad|alarm|timer|tomorrow|kal|tonight|yesterday|every|baje|o ?clock|at (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|forever|always)\b/i, NO = /\b(dont|do not|never|mat|nahi|nahin|na karo|without|stop asking)\b/i;
/** The owner asks for something to be pressed. */
export const ASKS_BUTTON = /^(?:click|press|tap|select|hit|push)\b|\b(?:dabao|daba do|dabana|dabaiye|click kar(?:o| do)?|press kar(?:o| do)?|tap kar(?:o| do)?|(?:pe|par) click|(?:press|click|tap|hit) (?:it|this|that|them)(?: button| one)?)$/;
/** Known by its words, but never done for them alone, because a wrong pick could hurt: a page that is left may lose what was typed into it, and the full volume may be in somebody's ears. */
const NOT_BY_WORDS: ReadonlySet<string> = new Set(['page.back', 'vol.max']), LAZY = 3, REST = 5 * 60_000, TEXT = /^(text|heading|status|image|window|pane|titlebar|document|statictext|group)\b/;
/** The browser's own frame: commands do that, and each name costs the model time. */
const FRAME = /^(new tab|back|forward|reload|address and search bar|search or enter web address|app bar|minimi[sz]e|maximi[sz]e|restore)$/i, SHOWN = 30;
/** What can be meant in this look, each name once, with all controls that carry it. A real page has up to a hundred: then those that share a word with the sentence come first, then buttons, then links. */
export function candidates(said: string, l: Pick<Look, 'app' | 'controls'>): Control[][] {
  const web = /chrome|edge|firefox|brave/i.test(l.app), names = new Map<string, Control[]>(), w = clean(said).split(' ').filter((x) => x.length > 3);
  for (const c of l.controls) { if (!c.name.trim() || c.secret || TEXT.test(c.role) || (web && (FRAME.test(c.name) || (c.role === 'tab' && /\.\w+\/|\S\.(com|org|net|in)\b| - (youtube|wikipedia|google)/i.test(c.name))))) continue; const k = `${c.role} ${clean(c.name)}`; names.set(k, [...(names.get(k) ?? []), c]); }
  const all = [...names.values()]; if (all.length <= SHOWN) return all;
  const far = (c: Control): number => { const n = clean(c.name).split(/[^\p{L}\p{N}]+/u); return w.some((x) => n.some((y) => y.length > 3 && (y.startsWith(x) || x.startsWith(y)))) ? 0 : c.role === 'link' ? 2 : 1; };
  const keep = new Set(all.map((g, i) => ({ g, i, f: far(g[0]!) })).sort((a, b) => a.f - b.f || a.i - b.i).slice(0, SHOWN).map((x) => x.g)); return all.filter((g) => keep.has(g));
}
export type Picked = { id: string; acts: Act[]; say: string; /** by its words, or by the model */ by: 'words' | 'model' };

export type PickState = { way: Settings['pick']['way']; port: number; /** the model's own program says that it is ready */ answers: boolean; /** too slow three times, so left alone for five minutes */ resting: boolean; asked: number; picked: number; slow: number; lastMs?: number; medianMs?: number };

export class Picker {
  private get: () => Settings['pick']; private make: typeof asker; private log: (line: string) => void; private slow = 0; private until = 0;
  constructor(get: () => Settings['pick'], log: (line: string) => void = () => {}, make: typeof asker = asker) { this.get = get; this.log = log; this.make = make; }
  /** For the page: does the model answer, and how long did the last picks take. No sentence, no name. */
  async state(): Promise<PickState> {
    const { way } = this.get(), port = this.port(); let answers = false; if (port) try { answers = (await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1500), redirect: 'error' })).ok; } catch { /* nobody there */ }
    const t = this.times.map((x) => x.ms).sort((a, b) => a - b); return { way, port: port ?? 0, answers, resting: Date.now() < this.until, asked: this.times.length, picked: this.times.filter((x) => x.how === 'picked').length, slow: this.times.filter((x) => x.how === 'no answer').length, ...(t.length ? { lastMs: this.times.at(-1)!.ms, medianMs: t[Math.floor(t.length / 2)]! } : {}) };
  }
  private times: { ms: number; how: 'picked' | 'unsure' | 'no answer' }[] = [];
  private port(): number | undefined { const s = this.get(); return s.way === 'jev' ? s.jevPort : s.way === 'local' ? s.localPort : undefined; }
  get on(): boolean { return this.get().way !== 'off'; }
  /** Buttons only when the owner turned that on too. */
  get buttons(): boolean { return this.on && this.get().buttons; }
  /** The model's sure choice. One that is too slow three times in a row is left alone for five minutes, so it never costs a second at every sentence. */
  private async ask(q: ReturnType<typeof forCommand>, what: 'command' | 'button', signal: AbortSignal): Promise<number | undefined> {
    const { way, limitMs } = this.get(), port = this.port(); if ((way !== 'jev' && way !== 'local') || !port || Date.now() < this.until || q.options.length > MOST) return undefined;
    const ask: Asker | undefined = this.make(way, port, limitMs), t = performance.now(), a = await ask?.(q, signal), p = a?.p; signal.throwIfAborted();
    const ms = Math.round(performance.now() - t), i = p && winner(p, sureOf(a!.model)[what]), how = !p ? 'no answer' : i === undefined || q.options[i] === NOT ? 'unsure' : 'picked'; this.times = [...this.times.slice(-49), { ms, how }]; this.log(`[pick] ${way} ${what}: ${how} in ${ms} ms, ${q.options.length} options`); // never the sentence or a name
    if (!p) { if (ms >= limitMs * 0.9 && ++this.slow >= LAZY) { this.slow = 0; this.until = Date.now() + REST; } return undefined; } this.slow = 0;
    return how === 'picked' ? i : undefined;
  }
  /** Is this sentence for a picker at all? */
  private may(said: string): boolean { const t = command(said), n = t.split(' ').length, easy = plain(t); return this.on && !!t && n <= 14 && !notPlan(easy) && !NO.test(easy) && !HARM.test(t) && !MORE.test(easy) && !/[\d@/\\]|["“”]/.test(said); }

  async command(said: string, x: Ctx, signal: AbortSignal): Promise<Picked | undefined> {
    if (!this.may(said) || ASKS_BUTTON.test(command(said)) || /\bsave\b/i.test(said)) return undefined;
    const id = byWords(said), one = id && !NOT_BY_WORDS.has(id) ? FIXED.find((f) => f.id === id) : id ? undefined : called(said, x), k = one && choices(said, x, [one]).find((c) => c.id === one.id); if (k) return { id: k.id, acts: k.acts, say: this.took(k), by: 'words' };
    const all = choices(said, x); if (!all.length || all.length >= MOST) return undefined;
    const i = await this.ask(forCommand(said, all.map((c) => c.about)), 'command', signal), c = i === undefined ? undefined : all[i]; return c && { id: c.id, acts: c.acts, say: this.took(c), by: 'model' };
  }
  private took(c: { about: string; say?: string }): string { return `I took this as: ${c.about}.${c.say ? ` ${c.say}` : ''}`; }

  /** The control that is meant in this look, or nothing. Two that are called the same are never guessed between. */
  async button(said: string, l: Look, signal: AbortSignal): Promise<{ hit: Control; by: 'words' | 'model' } | undefined> {
    if (!this.buttons || !this.may(said) || !ASKS_BUTTON.test(command(said))) return undefined;
    const list = candidates(said, l), ok = (i: number | undefined): Control | undefined => { const g = i === undefined ? undefined : list[i]; return g?.length === 1 && !HARM.test(g[0]!.name) ? g[0] : undefined; }; if (!list.length) return undefined;
    const w = buttonByWords(command(said), list.map((g) => g[0]!.name)); if (w === 'many') return undefined; const near = ok(w); if (near) return { hit: near, by: 'words' }; if (w !== undefined) return undefined;
    const hit = ok(await this.ask(forButton(said, list.map((g) => g[0]!)), 'button', signal)); return hit && { hit, by: 'model' };
  }
}
