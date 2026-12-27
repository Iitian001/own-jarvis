/**
 * The owner's own names for sites and programs: "call music.example.in my music app", then "open my music app".
 * A name is made only by a whole sentence of the owner or by the owner's own page in Settings. No tool, plan or saved shortcut can make one.
 */
import type { Db } from '../core/db.ts';
import { BLOCKED } from '../screen/review.ts';
import type { Hit } from './grammar.ts';
import { address, asked, flat, siteNamed, type Site } from './sites.ts';
import { clean, command } from './text.ts';

export type Own = { key: string; /** as the owner says it */ name: string; /** a web page */ url?: string; /** or the name of a program or service */ target?: string };
/** "my music app" and "the music app" are the same name. */
export const keyOf = (s: string): string => flat(clean(s).replace(/^(my|the|mera|meri|mere|apna|apni) /, ''));
export const hostOf = (u?: string): string => { try { return new URL(u!).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** The words after "play" when no special song is meant. */
export const ANY_SONG = /^(?:it|this|that|something|anything|music|songs?|gaana|gana|(?:a|any|some|the|my|koi|ek) (?:random |good |nice )?(?:music|songs?|gaana|gana|tracks?|playlist)|(?:the |my )?(?:top|first|latest|newest|best|number one|pehla|next)(?: (?:song|track|one|gaana|gana|music|playlist))?)$/;
const HOSTY = /^(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,60}[a-z0-9])?\.)+[a-z]{2,24})(\/[^\s"'<>\\]*)?$/i;
/** A web address as said or typed, with a page behind it if there is one. Text: why not. */
export function pageOf(s: string): { url: string } | string | undefined {
  const w = s.trim().replace(/^["“'<]|["”'>]$/g, '').replace(/[.,!?;]+$/, '').replace(/ (?:dot|point) /gi, '.'); if (/^http:/i.test(w)) return 'I open only addresses that begin with https.'; const m = HOSTY.exec(w); if (!m) return undefined; const host = m[1]!.toLowerCase(), path = m[2] ?? '/';
  if (/\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|jpe?g|png|gif|mp3|mp4|exe|zip|bat|ps1|js|html?)$/.test(host) && path === '/') return undefined; // a file, not a site
  if (/(^|\.)xn--/.test(host) || (/\.(?:com|org|net|in|io|co|ai|dev|app|info|tv|me|uk|eu|ca|au|de|fr)$/.test(host) && !address(host))) return `I do not save ${host}, because it looks almost like the address of a well-known site. Please check how it is written.`;
  try { const u = new URL(`https://${host}${path}`); if (u.href.length > 500 || u.username) return undefined; return { url: u.href }; } catch { return undefined; }
}
const NOT = /^(it|this|that|here|there|me|him|her|them|you|window|tab|page|browser|web|internet|desktop|music|everything|all|jarvis|new|back|home|settings|file|folder|app|site|website|program)$/i;
export type Around = { apps: string[]; own?: Own[]; /** every name an installed program goes by */ names(app: string): string[] };
/** Can this be a name, and does nothing else have it already? Text: why not. */
export function nameProblem(name: string, x: Around): string | undefined {
  const n = clean(name), bare = n.replace(/^(my|the|mera|meri|mere|apna|apni) /, ''); if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} '&+-]{1,39}$/u.test(n) || n.split(' ').length > 6 || keyOf(n).length < 3 || (NOT.test(bare) && !/^(my|mera|meri|mere|apna|apni) (music|home|website|site)$/.test(n)) || address(n) || /\b(and|then|aur|or|if)\b/.test(n)) return `"${name.slice(0, 60)}" does not work as a name. Take two to six words, for example "my music app".`;
  const s = siteNamed(bare, true) ?? siteNamed(asked(n).name, true); if (s) return `${s.name} is already called that. Choose another name.`; const a = x.apps.find((a) => x.names(a).some((y) => flat(y) === flat(bare))); return a ? `The program ${a} is already called that. Choose another name.` : undefined;
}
/** What a name can stand for: a page, a service or a program that is installed. */
export function target(s: string, x: Around): Pick<Own, 'url' | 'target'> | string | undefined {
  const p = pageOf(s); if (p) return p; const w = clean(s).replace(/^the /, ''), a = x.apps.find((a) => x.names(a).some((y) => flat(y) === flat(w)) || flat(a) === flat(w)); if (a) return BLOCKED.test(a) ? 'I do not open that program.' : { target: a }; const site = siteNamed(asked(w).name, true); return site ? { target: w } : undefined;
}
const say = (text: string): Hit => ({ kind: 'do', lane: 'instant', acts: [{ do: 'tell', text }], tag: 'names' });
/** Sentences about names. null: another kind of sentence. */
export function naming(raw: string, x: Around): Hit {
  const s = raw.trim().replace(/[.!?]+$/, '').replace(/^\W*(?:(?:hey|ok|okay|hi)\W+)?(?:jarvis\W+)?(?:please\s+|can you\s+|could you\s+)?/i, '').replace(/ please$/i, ''), t = command(raw); let m: RegExpExecArray | null;
  if (/^(?:show|list|tell|read|what are|which are)(?: me)?(?: all)? my (?:own )?names$|^(?:show|list|what are)(?: me)? (?:the )?names (?:i (?:made|gave|saved)|for my (?:sites|apps|programs)).*$/.test(t)) { const l = x.own ?? []; return say(l.length ? `Your names: ${l.map((o) => `"${o.name}" is ${o.url ?? o.target}`).join('; ')}.` : 'You have no own names yet. Say for example: call music.example.in my music app.'); }
  if ((m = /^(?:forget|remove|delete|clear) (?:the name |my name )?(.+)$/.exec(t))) { const o = x.own?.find((o) => o.key === keyOf(m![1]!)); return o ? { kind: 'do', lane: 'instant', acts: [{ do: 'unname', key: o.key }], tag: 'names' } : null; }
  const make = (what: string, name: string, sure: boolean): Hit => { const to = target(what, x); if (to === undefined) return null; const n = name.trim().replace(/^["“'](.+)["”']$/, '$1').replace(/^(?:as|it) /i, ''); if (!sure && !('url' in Object(to))) return null; const no = typeof to === 'string' ? to : nameProblem(n, x); if (no) return say(no); return { kind: 'do', lane: 'instant', acts: [{ do: 'name', name: n, ...(to as Pick<Own, 'url' | 'target'>) }], tag: 'names' }; };
  if ((m = /^(?:when|if|whenever) i say ["“']?(.+?)["”']?,? (?:then )?(?:open|i mean|start|use) (.+)$/i.exec(s))) return make(m[2]!, m[1]!, true);
  if ((m = /^(?:remember|save) (\S+(?: dot \S+)*) as (.+)$/i.exec(s))) return make(m[1]!, m[2]!, false);
  if ((m = /^(my .+? (?:app|site|website|page|program|player|browser|editor|radio)) (?:is|means) (.+)$/i.exec(s))) return make(m[2]!, m[1]!, true); // "my company is acme.com" is something to remember, not a name
  if ((m = /^(?:call|name) (.+)$/i.exec(s))) { const w = m[1]!.split(/\s+/); for (let i = w.length - 1; i > 0; i--) { const name = w.slice(i).join(' '), what = w.slice(0, i).join(' '); if (/ dot$/i.test(what) || /^dot /i.test(name)) continue; const h = make(what, name, /^(my|mera|meri|mere)\b/i.test(name)); if (h) return h; } }
  return null;
}
/** An own page as a service like the ones we know, so its open tab is found, shown and closed the same way. */
export function ownSite(o: Own): Site | undefined {
  if (!o.url) return undefined; const u = new URL(o.url), h = u.hostname.replace(/^www\./, ''), main = h.split('.').slice(0, -1).sort((a, b) => b.length - a.length)[0]!, e = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { id: `own:${o.key}`, name: o.name, names: [clean(o.name)], url: o.url, hosts: [...new Set([u.hostname, h, `www.${h}`])], brand: `[^\\n]*(?:${[e(main), e(keyOf(o.name))].join('|')})[^\\n]*` };
}

export class Names {
  private db: Db; private map = new Map<string, Own>();
  constructor(db: Db) { this.db = db; for (const r of db.prepare('select key, name, url, target from own_names order by name').all() as { key: string; name: string; url: string | null; target: string | null }[]) this.map.set(r.key, { key: r.key, name: r.name, ...(r.url ? { url: r.url } : {}), ...(r.target ? { target: r.target } : {}) }); }
  all(): Own[] { return [...this.map.values()]; }
  find(said: string): Own | undefined { return this.map.get(keyOf(said)); }
  site(id: string): Site | undefined { const o = id.startsWith('own:') ? this.map.get(id.slice(4)) : undefined; return o && ownSite(o); }
  add(o: Omit<Own, 'key'>): Own { const key = keyOf(o.name), own: Own = { key, name: o.name, ...(o.url ? { url: o.url } : { target: o.target! }) }; if (this.map.size >= 200 && !this.map.has(key)) throw new Error('You have 200 names already. Remove one first.'); this.db.prepare('insert or replace into own_names(key,name,url,target) values(?,?,?,?)').run(key, o.name, o.url ?? null, o.url ? null : o.target!); this.map.set(key, own); return own; }
  remove(key: string): boolean { this.map.delete(key); return this.db.prepare('delete from own_names where key=?').run(key).changes > 0; }
}
