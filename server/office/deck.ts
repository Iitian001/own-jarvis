/** From what the owner said to named operations for PowerPoint. Pure, as sheet.ts. What stands on a slide is data: it only decides whether something would be lost. */
import type { Act } from '../fastlane/grammar.ts';
import { Unsure } from '../fastlane/web.ts';
import type { DeckFacts, Op } from './ops.ts';
import { looksFor } from './paper.ts';
import type { Part } from './sheet.ts';

/** `over`: the same once more, when the owner agrees that what stands there is lost. */
export type DeckPart = Part & { over?: { title: string; ops: Op[] } };
const NAME = { title: 'the title', subtitle: 'the subtitle', points: 'the points' } as const;
/** One order for the slides in front. Undefined: not for here. */
export function deckPart(f: DeckFacts, a: Act): DeckPart | undefined {
  if (a.do !== 'work') return undefined; const edit = (): void => { if (f.showing) throw new Unsure('The slide show is running. End it first, then I can write.'); if (f.readonly && !f.filed) throw new Unsure('This presentation can only be read.'); }, has = (k: string): boolean => f.shapes.some((s) => s.kind === k && s.text.trim()), go = (op: Op, will: string, said: (at: number) => string): Part => ({ ops: [op], will, done: (r) => said(r[0]!.at as number) });
  switch (a.what) {
    case 'leaf': edit(); return { ops: [{ op: 'page', title: a.title ?? '', ...(a.points ? { lines: a.points } : {}) }], will: 'add a slide', done: (r) => `slide ${String(r[0]!.at)} is there${a.title ? `: ${a.title}` : ''}${a.points ? `, with ${a.points.length} ${a.points.length === 1 ? 'point' : 'points'}` : ''}` };
    case 'words': { edit(); const add = a.where === 'points' && has('points'), op: Op = { op: 'words', where: a.where, lines: a.lines, ...(add ? { add } : {}) }; return { ops: [op], will: `write ${NAME[a.where]}`, done: () => `${NAME[a.where]} ${a.where === 'points' ? 'are' : 'is'} on the slide`, ...(add ? {} : { over: { title: `Write ${NAME[a.where]} anew? What stands there now is replaced.`, ops: [{ ...op, over: true }] } }) }; }
    case 'style': edit(); return { ops: [{ op: 'dress', where: a.where, ...looksFor(a) }], will: `change how ${NAME[a.where]} looks`, done: () => `${NAME[a.where]} ${a.where === 'points' ? 'look' : 'looks'} as you said` };
    case 'twin': edit(); return { ops: [{ op: 'twin' }], will: 'copy this slide', done: (r) => `the copy is slide ${String(r[0]!.at)}` };
    case 'plate': edit(); return a.rows ? { ops: [{ op: 'table', rows: a.rows, head: true }], will: 'put a table on the slide', done: () => 'the table is on the slide' } : undefined;
    case 'turn': return a.to === 'next' || a.to === 'back' ? go({ op: 'show', how: a.to }, 'go to another slide', (n) => `slide ${n}`) : go({ op: 'show', how: 'to', to: a.to === 'first' ? 1 : a.to === 'last' ? f.slides : a.to }, 'go to another slide', (n) => `slide ${n}`);
    case 'show': return go({ op: 'show', how: a.how }, a.how === 'end' ? 'end the show' : 'start the show', () => (a.how === 'end' ? 'the show has ended' : 'the show is running'));
    case 'office': { const o = a.order; edit(); return o.what === 'notes' ? { ops: [{ op: 'notes', text: o.text }], will: 'write the notes of this slide', done: () => 'the notes are written' } : o.what === 'theme' ? { ops: [{ op: 'theme', look: o.look }], will: `give all slides ${o.look} colours`, done: () => `the slides are ${o.look} now` } : o.what === 'slidelook' ? { ops: [{ op: 'dress', where: o.where, ...looksFor(o) }], will: `change how ${NAME[o.where]} looks`, done: () => `${NAME[o.where]} ${o.where === 'points' ? 'look' : 'looks'} as you said` } : undefined; }
    default: return undefined;
  }
}
