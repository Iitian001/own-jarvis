/** From words to a draft the owner looks at. What a model writes is read by the same rules as the owner's own sentence, so it cannot bring in anything else. */
import { randomUUID } from 'node:crypto';
import type { BrainService, Protocol, ProtocolDraft, ProtocolStart, Told } from '../../shared/index.ts';
import { instant, STOP, type Ctx } from '../fastlane/grammar.ts';
import { clean } from '../fastlane/text.ts';
import { MOST } from './store.ts';
import { start, tellStart, understand, type Understood } from './words.ts';

const bare = (s: string): string => clean(s).replace(/^(?:(?:hey|ok|okay) )?jarvis /, '').replace(/ jarvis$/, '').replace(/[,]/g, '');
export const YES = /^(?:yes|yeah|yep|yup|sure|ok|okay|yes please|(?:yes |ok |okay )?(?:please )?(?:save|save it|save this|save that|do it|go ahead)|(?:haan|han|ha)(?: ji)?|(?:haan |han )?(?:save karo|save kar do|kar do)|theek hai|thik hai)$/, NO = /^(?:no|nope|no thanks|dont|do not|dont save(?: it)?|do not save(?: it)?|discard(?: it)?|forget it|cancel(?: it)?|never ?mind|nahi|nahin|mat karo|rehne do)$/;
export const isYes = (s: string): boolean => YES.test(bare(s)), isNo = (s: string): boolean => NO.test(bare(s));
export type Lines = { of?: string; name: string; phrases: string[]; steps: string[]; starts: string[] };
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1), same = (a: string, b: string): boolean => bare(a) === bare(b);

/** The parts put together, with everything the owner should know before the yes. */
export function assemble(o: { of?: string; name: string; phrases: string[]; got: Understood; starts: Told<ProtocolStart>[]; thought: boolean }, x: Ctx, known: Protocol[]): ProtocolDraft {
  const notes = [...o.got.notes], unknown = [...o.got.unknown], phrases: string[] = [], starts = o.starts.filter((s, i, l) => l.findIndex((y) => y.text === s.text) === i);
  for (const raw of o.phrases) {
    const p = raw.replace(/^["“'\s]+|["”'\s.,!]+$/g, '').slice(0, 60); if (bare(p).length < 2 || phrases.some((y) => same(y, p))) continue;
    if (STOP.test(bare(p)) || isYes(p) || isNo(p)) { notes.push(`I cannot listen for "${p}". Those words already mean something else.`); continue; }
    const other = known.find((k) => k.id !== o.of && k.phrases.some((y) => same(y, p))); if (other) { notes.push(`"${p}" already starts ${other.name}.`); continue; }
    if (instant(p, x)?.kind === 'do') notes.push(`"${p}" does something already. From now on it starts this instead.`); phrases.push(p);
  }
  if (o.got.steps.length > MOST.steps) notes.push(`Only the first ${MOST.steps} steps fit.`); if (starts.length > MOST.starts) notes.push(`Only the first ${MOST.starts} ways to start by itself fit.`);
  if (starts.length && o.got.steps.some((s) => ['open', 'place', 'close', 'closeAll', 'order', 'sort', 'lock'].includes(s.do))) notes.push('When it starts by itself, it never takes the mouse, and it never sends, pays, deletes, closes or sorts.');
  return { id: randomUUID(), ...(o.of ? { of: o.of } : {}), name: (o.name.trim() || phrases[0] || 'New protocol').slice(0, 60), phrases: phrases.slice(0, MOST.phrases), steps: o.got.steps.slice(0, MOST.steps), starts: starts.slice(0, MOST.starts), unknown, notes: [...new Set(notes)], thought: o.thought };
}
export const toldStart = (s: ProtocolStart, tz: string): Told<ProtocolStart> => ({ ...s, text: tellStart(s, tz) });
/** Changed lines, one sentence each, back to steps and starts. */
export function fromLines(l: Lines, x: Ctx, known: Protocol[], tz: string, thought = false, /** lines of drafts that are being changed */ lent: Pick<Protocol, 'steps' | 'starts'>[] = []): ProtocolDraft {
  const got: Understood = { steps: [], unknown: [], notes: [] }, starts: Told<ProtocolStart>[] = [], old = known.find((k) => k.id === l.of), was = [...(old ? [old] : []), ...lent];
  for (const line of l.steps.map((s) => s.trim()).filter(Boolean)) { const kept = was.flatMap((y) => y.steps).find((s) => s.text === line); if (kept) { got.steps.push(kept); continue; } const g = understand(line, x); got.steps.push(...g.steps); got.unknown.push(...g.unknown); got.notes.push(...g.notes); }
  for (const line of l.starts.map((s) => s.trim()).filter(Boolean)) { const kept = was.flatMap((y) => y.starts).find((s) => s.text === line); if (kept) { starts.push(kept); continue; } const s = start(line, tz, x); if (s) starts.push(toldStart(s, tz)); else got.unknown.push(`${line} (as a moment to start)`); }
  return assemble({ ...(old ? { of: old.id } : {}), name: l.name, phrases: l.phrases, got, starts, thought }, x, known);
}

const HOW = `You turn what the owner of a Windows laptop said into the steps of a "protocol": one phrase that starts several things. Write each step as ONE short English line. Only these forms are understood:
Open <program, website, folder or Windows settings page> [on the left | on the right | at the top | at the bottom | in the middle | full screen | on the other screen]
Put <program> on the left (or another place) / Minimise <program> / Close <program> / Close everything / Close everything Jarvis opened
Set the volume to 30 / Turn the volume up / Mute the sound / Unmute the sound / Set the brightness to 50
Play the music / Pause the music / Next song / Open youtube and play <song>
Say "<words>" / Tell me today's first event / Tell me tomorrow's first event / Give me the briefing / Tell me the weather
Sort the Downloads folder / Wait 5 seconds / Lock the laptop
Search <words> on <website>
Moments to start by itself, only when the owner asked for one: Every weekday at 9:00 / Every day at 22:30 / When the laptop starts / When the laptop wakes up / When <program> opens / When <program> closes / When the battery is below 20 percent / When the charger is connected / When the charger is unplugged / When a download is finished / When the network <name> appears
Use the names of programs exactly as in the list when they are there. Do not add steps the owner did not ask for. What none of the forms can do goes into "missing", in the owner's words. phrases: the words the owner wants to say to start it, or empty. name: at most four words.`;
const text = { type: 'array', items: { type: 'string' } } as const, SHAPE = { type: 'object', additionalProperties: false, required: ['name', 'phrases', 'steps', 'starts', 'missing'], properties: { name: { type: 'string' }, phrases: text, steps: text, starts: text, missing: text } };
/** Asks the model once. Only the owner's sentence and the names of the programs go to it. */
export async function think(brain: BrainService, words: string, x: Ctx, known: Protocol[], tz: string, signal: AbortSignal, set: { of?: string; phrase?: string } = {}): Promise<ProtocolDraft> {
  const r = await brain.complete({ system: HOW, input: JSON.stringify({ said: words, programs: x.apps.slice(0, 250) }), tier: 'smart', effort: 'low', schema: SHAPE, maxTokens: 2000, signal }), j = r.json as { [k: string]: unknown };
  const list = (k: string): string[] => (Array.isArray(j?.[k]) ? (j[k] as unknown[]) : []).filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 400)).slice(0, 40), old = known.find((k) => k.id === set.of);
  const d = fromLines({ ...(set.of ? { of: set.of } : {}), name: old?.name ?? (set.phrase ? cap(set.phrase) : typeof j?.name === 'string' ? j.name : ''), phrases: [...(old?.phrases ?? []), ...(set.phrase ? [set.phrase] : list('phrases'))], steps: list('steps'), starts: list('starts') }, x, known, tz, true);
  d.unknown = [...new Set([...d.unknown, ...list('missing')])]; return d;
}
/** The whole draft in words, written by code. This is what the owner says yes to. */
export function show(d: ProtocolDraft): string {
  const say = d.phrases.length ? ` It starts when you say ${d.phrases.map((p) => `"${p}"`).join(' or ')}.` : '';
  return [`${d.of ? `${d.name}, changed.` : `${d.name}.`}${say}`, d.steps.map((s, i) => `${i + 1}. ${s.text}`).join('\n'), d.starts.length ? `By itself: ${d.starts.map((s) => s.text.charAt(0).toLowerCase() + s.text.slice(1)).join(', and ')}.` : '', d.unknown.length ? `Left out, because no step can do it: ${d.unknown.map((u) => `"${u}"`).join(', ')}.` : '', d.notes.join(' '), d.steps.length ? 'Shall I save it? Say yes or no, or change it on the Routines page.' : 'There is no step I can do, so there is nothing to save.'].filter(Boolean).join('\n\n');
}
