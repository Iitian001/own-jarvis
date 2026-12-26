import { Pressed, Refused } from '../screen/types.ts';
import { Unsure } from './web.ts';
import { address, siteNamed } from './sites.ts';
import { command } from './text.ts';

export type WebTask =
  | { kind: 'youtube'; query: string; play: boolean }
  | { kind: 'site'; id: string }
  | { kind: 'repository'; name: string }
  | { kind: 'inspect'; host: string };

// Only split before a new instruction. In particular, keep "rock and roll" intact.
const boundary = /\s+(?=open git ?hub (?:read|check) )|(?:\s+(?:and then|and also|and|then|aur|after that|&)\s+|\s*[,.;!?]+\s*)(?=(?:open|launch|play|search|read|check|visit|go to)\b)/i;
const extra = /(?:\b(?:and|then|aur|also|after that)|&)\s+(?:open|read|check|visit|go to|search|play|launch|send|delete|pay|buy|click|close|type|message|post|scroll|pause|switch|download|run|write|share|turn|set|press|upload|tell)\b/i;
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
    report(`${i + 1}. ${result}`);
  }
  return complete;
}
