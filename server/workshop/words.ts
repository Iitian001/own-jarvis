/** Sentences for the workshop and the council that are clear without a model. Everything that is not clear goes to the thinking part. */
import { command } from '../fastlane/text.ts';

const MAKE = /^(?:can you |could you |i want you to |i need you to |lets |go )?(?:build|make|create|design|develop|code|program|write|generate)\b(?: me| us)?(?: up)? /;
/** Things that are a page or a program, whatever stands around them. */
const CLEAR = /\b(?:web ?sites?|web ?pages?|landing pages?|home ?page|web ?apps?|(?:browser|computer|video|puzzle|quiz|card|board|memory|racing|platform|arcade|maths?|typing|small|little|simple|snake|fun) (?:web )?game)\b/;
const CODE = /\b(?:program|script|tool|app) (?:that|which) \w/;
/** Close to it, but it can mean something else: "make a game folder", "write a script for my speech". */
const MAYBE = /\b(?:web ?sites?|web ?pages?|landing pages?|game|app|apps|program|script|code|calculator|dashboard|tool|project)\b/;
/** It is about a thing that is there already, or about a file, a message, a search. */
const OTHER = /\b(?:folder|shortcut|bookmark|reminder|note|mail|email|message|list of|screenshot|copy of|report|summary|presentation|search|existing|my (?:web ?site|page|game|program|script|app))\b/;
/** Something to be drawn in Paint is a picture, never a project. */
const PAINT = /\b(?:in|on|with|using|inside|into) (?:the )?(?:(?:ms|microsoft|windows) )*paint\b(?! (?:shop|store|brand|company|business|colou?rs?))|\bpaint (?:me|mein|mai|main|par|pe)\b/;
const COUNCIL = /^(?:please )?(?:(?:ask|call|convene|gather|get)(?: me)? (?:the |your |a )?council(?: together)?|let (?:the|your) council (?:decide|discuss|debate|think about|talk about))\b[\s,:]*(?:to (?:decide|discuss|debate) )?(?:about |on )?/i;

export type Heard = { do: 'build'; words: string } | { do: 'council'; question: string };
export function hear(text: string): Heard | undefined {
  const said = text.trim().replace(/^(?:hey |ok(?:ay)? )?jarvis[,.!:]?\s+/i, '').replace(/^please[, ]+/i, ''), c = COUNCIL.exec(said);
  if (c) { const q = said.slice(c[0].length).trim(); return q.split(/\s+/).length >= 3 ? { do: 'council', question: q.replace(/^if\b/i, 'Whether').replace(/^whether\b/, 'Whether') } : undefined; }
  const key = command(said); if (said.length > 4000 || !MAKE.test(key) || PAINT.test(key)) return undefined; const what = key.replace(MAKE, '');
  if (/^(?:the|my|this|that|it|sure|two|three|some)\b/.test(what) || OTHER.test(what.split(/\b(?:for|about|with|that|which|where)\b/)[0]!)) return undefined;
  // The thing itself comes first: "a website for my shop", never "a list of websites".
  const head = what.split(/\b(?:for|about|with|where|like|on|in|from|to)\b/)[0]!; return CLEAR.test(head) || CODE.test(what) ? { do: 'build', words: said } : undefined;
}
/** Not a job for the quick screen planner. `names`: projects; `lately`: this chat worked on one a short time ago. */
export function near(text: string, names: string[], lately: boolean): boolean {
  const key = command(text); if (/\bcouncil\b/.test(key) || (MAKE.test(key) && MAYBE.test(key))) return true;
  if (/\b(?:open|show|start|run|undo|change|stop)\b/.test(key) && names.some((n) => { const x = command(n); return x.length > 3 && key.includes(x); })) return true;
  return lately && (/^(?:undo|change|add|remove|make (?:it|the)|turn (?:it|the) |put |replace|move|fix|use )/.test(key) || /^(?:open|show|start|run|play)(?: me)? (?:it|the|my) ?(?:web ?site|page|game|program|app|project|script)?$/.test(key));
}
/** What the owner typed after a program: words, with "quotes" for words that belong together. */
export function splitArgs(s: string): string[] { return [...s.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!); }
/** A folder name that Windows accepts too. */
export function folderName(s: string): string { const n = s.normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim(); return !n || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? 'Project' : n; }
