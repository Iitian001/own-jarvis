import { Pressed, Refused } from '../screen/types.ts';
import { Unsure } from './web.ts';
import { address, siteNamed } from './sites.ts';
import { command } from './text.ts';

export type WebTask =
  | { kind: 'youtube'; query: string; play: boolean }
  /** the first, second ... video that is on the YouTube page now */
  | { kind: 'result'; nth: number }
  | { kind: 'site'; id: string }
  | { kind: 'repository'; name: string }
  | { kind: 'inspect'; host: string };

// Only split before a new instruction. In particular, keep "rock and roll" intact.
const boundary = /\s+(?=open git ?hub (?:read|check) )|(?:\s+(?:and then|and also|and|then|aur|after that|&)\s+|\s*[,.;!?]+\s*)(?=(?:open|launch|play|search|read|check|visit|go to)\b)/i;
const extra = /(?:\b(?:and|then|aur|also|after that)|&)\s+(?:open|read|check|visit|go to|search|play|launch|send|delete|pay|buy|click|close|type|message|post|scroll|pause|switch|download|run|write|share|turn|set|press|upload|tell|mute|unmute|resume|skip|lower|raise|increase|decrease|call|remind|minimi[sz]e|maximi[sz]e)\b/i;
const unsafe = /\b(?:dont|do not|never|unless|except|if|instead|mat)\b/;
const media = /^(?:open|launch|go to) (?:you ?tube|yt) (?:(?:and then|and|then) )?(play|search(?: for)?) (.+)$/;
const github = /^(?:open |visit )?git ?hub (?:and )?(?:read|check) /;
const repo = /^(?:read|check) (?:(?:the|my) )?([a-z0-9][a-z0-9_. -]{0,79}) (?:repo|repository)(?: on git ?hub)?$/;
const inspect = /^(?:check|visit|read) (?:(?:my |the )?(?:portfolio|website|site)(?: at)? )?(.+)$/;

function task(t: string): WebTask | undefined {
  const m = media.exec(t) ?? /^(play|search(?: for)?) (.+) on you ?tube$/.exec(t);
  if (m) {
    const query = m[2]!;
    if (extra.test(query) || /\b(?:then|after that|aur|open git ?hub|check my|read my)\b/.test(query) || /^(?:it|this|that|music|next|previous|a song|the video)$/.test(query)) return;
    return { kind: 'youtube', query, play: m[1] === 'play' };
  }
  const r = repo.exec(t.replace(github, 'read '));
  if (r && /\bgit ?hub\b/.test(t) && !extra.test(r[1]!)) return { kind: 'repository', name: r[1]!.trim().replace(/ +/g, '-') };
  const url = inspect.exec(t)?.[1];
  if (url) {
    const a = address(url);
    if (a && 'host' in a) return { kind: 'inspect', host: a.host };
  }
  const open = /^(?:open|launch|go to) (.+)$/.exec(t);
  const site = open && siteNamed(open[1]!, true);
  if (site) return { kind: 'site', id: site.id };
}

/** Separate explicit web jobs before either the protocol parser or a search can consume the tail.
 * undefined preserves ordinary chat, saved routines, dictation and the existing single-command rules.
 * An empty list means a compound search was recognised but not safely separable. */
export function webTasks(raw: string): WebTask[] | undefined {
  if (raw.length > 600 || /["“”]/.test(raw)) return;
  const t = command(raw);
  if (unsafe.test(t) || !/^(?:open|launch|go to|play|search|visit|check|read) /.test(t)) return;
  const pieces = raw.replace(/[,.;!?]+\s+(?=and |then |aur )/gi, ' ').split(boundary).map(command).filter(Boolean);
  const tasks: WebTask[] = [];
  let unknown = false;
  for (const p of pieces) {
    const last = tasks.at(-1);
    const joined = last?.kind === 'site' && ((last.id === 'youtube' && /^(play|search) /.test(p)) || (last.id === 'github' && /^(read|check) .* (repo|repository)$/.test(p)));
    const next = task(joined ? `open ${last.id} ${p}` : p);
    if (!next) { unknown = true; break; }
    if (joined) tasks.pop();
    tasks.push(next);
  }
  const mixed = tasks.some(x => x.kind !== 'site');
  if (tasks.length > 12) return [];
  if (unknown) {
    const query = media.exec(t)?.[2];
    if ((query && (extra.test(query) || /\b(?:open git ?hub|check my|read my)\b/.test(query))) || tasks.some(x => x.kind === 'youtube')) return [];
    return;
  }
  if (!mixed) return;
  if (tasks.length === 1 && tasks[0]!.kind === 'youtube' && !/^open you ?tube (?:play|search) /.test(t)) return;
  return tasks;
}

const NTH: Record<string, number> = { first: 1, '1st': 1, pehla: 1, pehli: 1, second: 2, '2nd': 2, doosra: 2, doosri: 2, dusra: 2, dusri: 2, third: 3, '3rd': 3, teesra: 3, teesri: 3, tisra: 3, tisri: 3, fourth: 4, '4th': 4, chautha: 4, chauthi: 4, fifth: 5, '5th': 5 };
const pickEnglish = /^(?:play|open|start|watch|click(?: on)?) (?:the )?(\w+) (?:one|video|result|song|trailer)$/, pickNumber = /^(?:play|open|start|watch|click(?: on)?) (?:the )?(?:video|result) (?:number )?([1-9])$/, pickHindi = /^(\w+) (?:(?:wala|wali|vala|vali)(?: video| gaana| gana)?|video|gaana|gana) (?:chalao|chala do|bajao|baja do|kholo|khol do|play karo|open karo)$/;
/** "play the second one", "doosra wala chalao": the number of a video on the page in front. These words are never a search. */
export function nthVideo(key: string): number | undefined {
  const n = pickNumber.exec(key)?.[1]; if (n) return +n;
  const w = (pickEnglish.exec(key) ?? pickHindi.exec(key))?.[1]; return w && Object.hasOwn(NTH, w) ? NTH[w] : undefined;
}

/** The tab in front. "tabby" is how the speech engine often writes a clearly spoken "tab". */
export const shutsTab = (key: string): boolean => /^close (?:the |this |that |current )*tab(?:by)?$|^(?:ye |yeh |is )?tab band (?:karo|kar do)$/.test(key);

const LANGUAGE = / in (?:hindi|english|tamil|telugu|punjabi|marathi|bengali|bangla|gujarati|kannada|malayalam|urdu|bhojpuri)$/;
/** A search or a song said right after YouTube was opened. Anything that names another place or holds a second order is left alone. */
export function followUp(key: string): WebTask | undefined {
  const hindi = /^(.+?) (?:search karo|search kar do|dhundo|dhoondo|khojo)$/.exec(key), m = hindi ? ['', 'search for', hindi[1]!] : /^(search for|play) (.+)$/.exec(key.replace(/ instead$/, '')); if (!m) return;
  const query = m[2]!; if (/\b(?:on|in|and|then|aur|if|unless|pe|par|me|mein)\b/.test(query.replace(LANGUAGE, '')) || unsafe.test(query) || /^(?:it|this|that|these|those|them|(?:the |that |this )?(?:next|previous|last|same|other|video|song|music|one)(?: one| video| song)?|a song|music|it again|that again)$/.test(query)) return;
  return { kind: 'youtube', query, play: m[1] === 'play' };
}

/** Only a unique, exact GitHub repository link. Never follow an arbitrary page-provided URL. */
export function repositoryPath(name: string, links: string[]): string | undefined {
  const hits = new Set<string>();
  for (const link of links) {
    const m = /^https:\/\/github\.com\/([a-z0-9-]+\/[a-z0-9_.-]+)\/?$/i.exec(link);
    if (m && m[1]!.split('/')[1]!.toLowerCase() === name.toLowerCase()) hits.add(m[1]!.toLowerCase());
  }
  return hits.size === 1 ? [...hits][0] : undefined;
}

/** Resolve one independent task at a time. A page failure is local, a stop or a denied approval ends the queue. */
export async function runWebTasks(tasks: WebTask[], signal: AbortSignal, execute: (task: WebTask) => Promise<string>, report: (line: string) => void): Promise<boolean> {
  let complete = true;
  for (const [i, task] of tasks.entries()) {
    signal.throwIfAborted();
    let result: string;
    try {
      result = await execute(task);
    } catch (e) {
      signal.throwIfAborted();
      if (e instanceof Pressed || !(e instanceof Unsure || (e instanceof Refused && e.level === 'now'))) throw e;
      complete = false;
      result = e.message;
    }
    signal.throwIfAborted();
    report(tasks.length > 1 ? `${i + 1}. ${result}` : result);
  }
  return complete;
}
