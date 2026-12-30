/**
 * The instant lane: whole-sentence rules, no model. A rule must explain EVERY word, otherwise the sentence goes on to the model.
 * English plus common Hinglish word order ("YouTube kholo", "volume kam karo").
 */
import { city } from './cities.ts';
import type { PageAct } from './page-words.ts';
import type { Step } from '../screen/types.ts';
import type { Args } from './recipes.ts';
import { BROWSERS } from '../screen/types.ts';
import { translate } from './translate.ts';
import { address, asked, choose, flat, isApp, searchUrl, siteNamed, SITES, type Choice } from './sites.ts';
import { ANY_SONG, hostOf, keyOf, naming, type Own } from './names.ts';
import { programs } from './programs.ts';
import { everyday, newTab } from './everyday.ts';
import { officeRefuse } from './office.ts';
import { officeParts, officeQuestion, officeVerb, swallowed } from '../office/orders.ts';
import { asSaid, clean, command, pick, type Named } from './text.ts';
import { blender, STARTED, type BlendAct } from '../blender/orders.ts';
import { inFront, works, type WorkAct } from './works.ts';

/** What the instant lane may do. Screen steps go through the screen gate; volume, media and timer are ordinary tools. */
/** The total itself into a cell, not the word: "put the total in B3", "iska total B3 me likho". "Write total in B3" is the word. */
const SUM_AT = /^(?:(?:put|write|show|calculate|give me) (?:the |their )(?:total|sum)(?: of (?:both|them|these|it|all(?: of (?:them|it))?))?|(?:add|sum) (?:them|both|these|it|them all|all)(?: up)?) (?:in|into|to|at) (?:the )?(?:cell )?([a-z]{1,3}[1-9]\d{0,6})$/i, SUM_HI = /^(?:(?:iska|inka|in ?ka|dono ka|sab ka|sabka|un ?ka) (?:total|jod|sum) ([a-z]{1,3}[1-9]\d{0,6}) (?:me|mein|main)|([a-z]{1,3}[1-9]\d{0,6}) (?:me|mein|main) (?:iska|inka|in ?ka|dono ka|sab ka|sabka|un ?ka) (?:total|jod|sum)) (?:likho|likh do|likh dena|da?alo|daal do|nikalo|kar ?do|karo)$/i;
export type Act = Step | PageAct | { do: 'use'; recipe: string; args: Args } | { do: 'finish' } | { do: 'volume'; level?: number; by?: number; mute?: boolean } | { do: 'media'; what: 'play' | 'pause' | 'toggle' | 'next' | 'prev' } | { do: 'front'; app: string; name: string } | /** two numbers and one sign, worked out in the Calculator */ { do: 'sum'; a: string; op: '+' | '-' | '*' | '/'; b: string }
  | /** the web version of a service: its open tab, or its page; with q its search page */ { do: 'site'; id: string; q?: string } | { do: 'closeSite'; id: string } | /** the browser's own empty tab, when it is in front */ { do: 'closeEmpty' } | /** a private window of the browser */ { do: 'mask' } | /** starts the first real video of the YouTube results that were just opened */ { do: 'play'; q: string }
  | /** writes to the chat with exactly this name and asks before sending */ { do: 'chat'; service: ChatService; name: string; text: string } | /** the owner's standing choice, only from their own words */ { do: 'prefer'; id: string; how: Choice | 'auto' }
  | /** the document in front: save it, or save it under this name */ { do: 'save' } | /** Notepad was just started: in Windows 11 it shows the last file again, and new words do not belong in there */ { do: 'blank' } | { do: 'saveAs'; name: string; folder?: string } | /** one of the usual folders */ { do: 'folder'; name: string } | /** in the folder window in front */ { do: 'newFolder' | 'rename'; name: string } | /** one of Jarvis's own tools, through the gate like every other */ { do: 'tool'; name: 'make_folder' | 'move_file' | 'set_brightness' | 'lock_laptop' | 'set_wallpaper'; input: Record<string, unknown> } | { do: 'brightness'; by: number }
  | /** the owner's own name for a page or a program: made, taken away */ { do: 'name'; name: string; url?: string; target?: string } | { do: 'unname'; key: string } | { do: 'tell'; text: string } | /** presses Play on the page that was just opened */ { do: 'playHere'; q: string; name: string; id?: string; host: string }
  | { do: 'office'; app: 'word' | 'excel'; act: 'type'; text: string } | { do: 'office'; app: 'excel'; act: 'cell'; cell: string; text: string } | { do: 'office'; app: 'word' | 'excel'; act: 'font'; size: string } | { do: 'office'; app: 'word' | 'excel'; act: 'bold' } | { do: 'office'; app: 'excel'; act: 'goto'; cell: string } | { do: 'officeBan'; why: string }
  | /** inside a program of the desktop, with the mouse (works.ts) */ WorkAct | /** in Blender (server/blender) */ BlendAct
  | /** the player of the video in front, by its own keys and never blind (player.ts). times: how many steps of ten seconds */ { do: 'player'; what: 'full' | 'window' | 'mute' | 'unmute' | 'ahead' | 'back' | 'start'; times?: number };
export type Service = 'whatsapp' | 'telegram';
export type ChatService = Service | 'teams';
export type Contact = Named & { phone?: string; email?: string };
export type Ctx = {
  /** Start menu names */ apps: string[];
  /** open windows, front first; the browser that shows Jarvis itself last */ open: { hwnd: string; app: string; names: string[]; mine?: boolean; /** the empty desktop or the taskbar */ shell?: boolean }[];
  /** what the owner saved about a person; asked only when a sentence needs it */ people(name: string): Contact[];
  files: (Named & { path: string })[];
  /** the owner's own names */ own?: Own[];
  /** what the owner chose in Settings for a service, if anything */ prefer?(id: string): Choice | undefined;
};
export type Hit = { kind: 'do'; lane: 'instant' | 'recipe'; acts: Act[]; tag: string; say?: string } | { kind: 'which'; choices: string[] } | { kind: 'stop' } | null;

const PLACES: (Named & { r: string; a?: Args })[] = [
  { names: ['a new document', 'new document', 'a new google doc', 'new google doc'], r: 'docs.new' }, { names: ['new google sheet', 'a new google sheet'], r: 'sheets.new' },
  ...Object.entries({ bluetooth: ['bluetooth settings', 'bluetooth'], 'network-wifi': ['wifi settings', 'wi-fi settings', 'wifi'], display: ['display settings', 'brightness settings'], sound: ['sound settings'], windowsupdate: ['windows update', 'windows updates', 'for windows updates', 'for updates', 'update settings'], printers: ['printer settings', 'printers'], batterysaver: ['battery settings'], appsfeatures: ['installed apps', 'apps settings'], nightlight: ['night light settings', 'night light'], storagesense: ['storage settings'], powersleep: ['power settings', 'sleep settings', 'power and sleep settings'], notifications: ['notification settings'], personalization: ['personalisation settings', 'personalization settings', 'theme settings'], 'personalization-background': ['wallpaper settings', 'background settings'], taskbar: ['taskbar settings'], dateandtime: ['date and time settings', 'time settings'], regionlanguage: ['language settings', 'keyboard language settings'], mousetouchpad: ['mouse settings'], 'devices-touchpad': ['touchpad settings'], defaultapps: ['default apps', 'default apps settings'], startupapps: ['startup apps', 'startup apps settings'], about: ['about this pc', 'system information', 'about my laptop'], 'network-airplanemode': ['airplane mode settings', 'flight mode settings'], 'network-mobilehotspot': ['hotspot settings', 'mobile hotspot settings'], 'network-vpn': ['vpn settings'], privacy: ['privacy settings'], easeofaccess: ['accessibility settings'] }).map(([page, names]) => ({ names, r: 'settings.page', a: { page } })),
];
/** Everyday names for programs whose Start menu name is longer. Used only when that program is installed. */
const NICK: [RegExp, string[]][] = [
  [/^google chrome$/i, ['chrome', 'google chrome', 'browser']], [/^microsoft edge$/i, ['edge', 'microsoft edge']], [/^(firefox|mozilla firefox)$/i, ['firefox']], [/^file explorer$/i, ['explorer', 'file explorer', 'files', 'my computer', 'this pc']],
  [/^(microsoft )?word( \d+)?$/i, ['word', 'ms word', 'microsoft word']], [/^(microsoft )?excel( \d+)?$/i, ['excel', 'ms excel', 'microsoft excel']], [/^(microsoft )?powerpoint( \d+)?$/i, ['powerpoint', 'ppt', 'power point']], [/^(microsoft )?outlook( \d+| \((new|classic)\)| classic)?$/i, ['outlook']], [/^visual studio code$/i, ['vs code', 'vscode', 'visual studio code']],
  [/^blender( \d[\d.]*)?( lts)?$/i, ['blender', 'blend her', 'the blender', 'blenda', 'blander', 'blunder']], [/^calculator$/i, ['calculator', 'calc']], [/^notepad$/i, ['notepad', 'note pad']], [/^whatsapp( beta)?$/i, ['whatsapp', 'whats app']], [/^microsoft teams( classic| \([\w ]+\))?$/i, ['teams', 'microsoft teams']], [/^zoom( workplace| meetings)?$/i, ['zoom']], [/^(windows )?settings$/i, ['settings', 'windows settings']], [/^vlc( media player)?$/i, ['vlc']], [/^(photos|microsoft photos)$/i, ['photos']], [/^snipping tool$/i, ['snipping tool', 'snip']],
  [/^(microsoft )?paint$/i, ['paint', 'ms paint', 'microsoft paint']], [/^character map$/i, ['character map', 'charmap']], [/^control panel$/i, ['control panel']], [/^wordpad$/i, ['wordpad', 'word pad']],
  [/^clock$/i, ['clock', 'alarms', 'alarms and clock']], [/^calendar$/i, ['calendar']], [/^(mail|microsoft mail)$/i, ['mail']], [/^sticky notes$/i, ['sticky notes', 'stickies']],
  [/^(microsoft )?onenote( \d+)?$/i, ['onenote', 'one note']], [/^media player$/i, ['media player', 'windows media player']],
];
const EXE: Record<string, string[]> = { chrome: ['chrome', 'google chrome', 'browser'], msedge: ['edge', 'microsoft edge'], firefox: ['firefox'], winword: ['word', 'ms word', 'microsoft word'], excel: ['excel', 'ms excel'], blender: ['blender'], powerpnt: ['powerpoint', 'ppt'], code: ['vs code', 'vscode', 'visual studio code'], explorer: ['explorer', 'file explorer', 'files'], notepad: ['notepad', 'note pad'], calculatorapp: ['calculator', 'calc'], win32calc: ['calculator', 'calc'], calc: ['calculator', 'calc'], mspaint: ['paint', 'ms paint'], charmap: ['character map', 'charmap'], control: ['control panel'], wordpad: ['wordpad', 'word pad'], whatsapp: ['whatsapp'], 'whatsapp.root': ['whatsapp'], 'ms-teams': ['teams'], olk: ['outlook'], outlook: ['outlook'], systemsettings: ['settings'], testapp: ['practice window'] };
export const appNames = (name: string): string[] => NICK.find(([r]) => r.test(name))?.[1] ?? [name];
/** Names a person would use for an open window: the program, and the last part of its title ("notes.txt - Notepad"). */
export const windowNames = (app: string, title: string): string[] => { const e = app.toLowerCase().replace(/\.exe$/, ''), tail = title.split(/ [-–—|] /).pop() ?? ''; return [...new Set([...(EXE[e] ?? (e === 'applicationframehost' ? [] : [e])), ...appNames(tail)].filter((n) => n && n.length < 60))]; };

export const STOP = /^\W*(jarvis\W+)?(stop|halt|freeze|abort|cancel|wait|hold on|ruko|ruk jao|bas|no no)\W*(jarvis|now|it|that|this|please|everything)?\W*$/i;
/** While something runs, a short phrase that contains a stop word also stops. A false stop is cheap. */
export const STOPPISH = /\b(stop|halt|freeze|abort|ruko|ruk jao)\b/i;
/** What is started new, and what belongs to it. */ const fresh = (acts: Act[]): Act[] => { const a = acts[0]; return acts.length === 1 && a?.do === 'app' && /^blender( \d[\d.]*)?( lts)?$/i.test(a.name) ? [a, { do: 'blend', order: STARTED }] : acts; };
const one = (acts: Act[], tag: string, lane: 'instant' | 'recipe' = 'instant', say?: string): Hit => ({ kind: 'do', lane, acts: fresh(acts), tag, ...(say ? { say } : {}) });
const rec = (r: string, args: Args, send = false): Hit => ({ kind: 'do', lane: 'recipe', acts: [{ do: 'use', recipe: r, args }, ...(send ? [{ do: 'finish' } as Act] : [])], tag: r });
const NUM: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, half: 50, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, 'one hundred': 100, full: 100, max: 100, maximum: 100 };
const num = (s: string): number | undefined => (/^\d+$/.test(s) ? +s : NUM[s]);
const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** "12", "1,200", "12.5", "thirty five", "two hundred and six". Nothing else. */
export function figure(s: string): string | undefined {
  const d = s.replace(/(?<=\d),(?=\d)/g, ''); if (/^\d{1,12}(\.\d{1,8})?$/.test(d)) return d; let all = 0, now = 0, ok = false;
  for (const w of s.replace(/-/g, ' ').split(' ')) { const i = SMALL.indexOf(w), t = TENS.indexOf(w); if (w === 'and' && ok) continue; if (i >= 0) { if (now % 100 >= 20 ? now % 10 || !i || i > 9 : now % 100) return undefined; now += i; } else if (t > 1) { if (now % 100) return undefined; now += t * 10; } else if (w === 'hundred' && now > 0 && now < 10) now *= 100; else if (w === 'thousand' && now > 0 && !all) { all = now * 1000; now = 0; } else return undefined; ok = true; }
  return ok ? String(all + now) : undefined;
}
const SIGN: [RegExp, '+' | '-' | '*' | '/'][] = [[/^(.+?) ?(?:\+| plus ) ?(.+)$/, '+'], [/^(.+?) ?(?: - |(?<=\d)-(?=\d)| minus ) ?(.+)$/, '-'], [/^(.+?) ?(?:\*|×|(?<=\d) ?x ?(?=\d)| times | multiplied by | into ) ?(.+)$/, '*'], [/^(.+?) ?(?:\/|÷| divided by | over ) ?(.+)$/, '/']];
/** One sum with two numbers. Longer ones go to the planner, because the simple calculator does not put times before plus. */
function sum(s: string): Act | null {
  const add = /^(?:add )(.+) (?:and|to|plus) (.+)$/.exec(s); if (add) { const a = figure(add[1]!), b = figure(add[2]!); return a && b ? { do: 'sum', a, op: '+', b } : null; }
  for (const [r, op] of SIGN) { const m = r.exec(s), a = m && figure(m[1]!.trim()), b = m && figure(m[2]!.trim()); if (a && b) return { do: 'sum', a, op, b }; } return null;
}
/** Words that mean the sentence is longer than one literal command. Content that holds them goes to the model. */
const JOIN = /\b(and then|then|and (send|open|delete|play|close|buy|pay|reply|search|click|email|message|tell|check|read|visit)|after that|unless|except|if|aur)\b/;
/** A second order hidden in the words of a search: "play kesariya and turn the volume up". */
const MORE = /\band (?:then )?(turn|set|mute|unmute|pause|resume|start|switch|type|press|write|share|post|order|add|scroll|subscribe|like|comment|call|make it|put|lower|raise|increase|decrease|minimi[sz]e|maximi[sz]e)\b/;
const ASK_BRAIN = /^(how|why|what|when|where|who|which|should|is|are|do not|dont|never|did|does|was|kaise|kyu|kya|mat)\b|\b(dont|do not|never|mat)\b/;

/** A service from the list of web versions, unless the owner has another program or file with exactly that name. */
function service(what: string, x: Ctx): Hit {
  const w = asked(what), s = siteNamed(w.name); if (s && !siteNamed(w.name, true) && (x.files.some((f) => f.names.some((n) => flat(n) === flat(w.name))) || x.apps.some((a) => appNames(a).some((n) => flat(n) === flat(w.name))))) return null; // a name that is only close to a service gives way to something the owner really has
  if (!s || (w.name !== what && x.apps.some((a) => !isApp(s, a) && flat(a) === flat(what)))) return null; // "GitHub Desktop" is a program, not a way to open GitHub
  const sure = !!siteNamed(w.name, true);
  const other = x.apps.some((a) => !isApp(s, a) && appNames(a).some((n) => (sure ? flat(n) === flat(w.name) : pick(w.name, [{ names: [n] }]).kind === 'one'))); if (other && w.how !== 'web') return null;
  const c = choose(s, x, w.how); return one([c.act], 'open', 'instant', c.say);
}
const ownOf = (what: string, x: Ctx): Own | undefined => (x.own?.length ? x.own.find((o) => o.key === keyOf(what)) : undefined);
function opening(what: string, x: Ctx, sites = true): Hit {
  const mine = ownOf(what, x); if (mine) return mine.url ? one([{ do: 'site', id: `own:${mine.key}` }], 'open') : opening(mine.target!, { ...x, own: [] }, sites);
  // "the trip plan, not the old one": what carries that word is out of the choice.
  const but = /^(.+?) (?:and |but )?not (?:the |my )?(.+?)(?: (?:one|file))?$/.exec(what); if (but) { const no = new RegExp(`\\b${but[2]!.replace(/[^\p{L}\p{N} ]/gu, '.')}\\b`, 'i'), files = x.files.filter((f) => !f.names.some((n) => no.test(n))); return files.length < x.files.length ? opening(but[1]!, { ...x, files }, sites) : null; }
  // "the file prices" can only be a file, and so can "prices in Excel": the one of that name that this program opens.
  const said = /^(?:the |my )?file (?:called |named |with the name )?(.+)$/.exec(what), via = /^(?:the |my )?(?:file )?(.+?) (?:in|with) (?:microsoft |ms )?(excel|word|notepad|powerpoint)$/.exec(what);
  if (said || via) { const kind = via && { excel: /\.(xlsx?|csv)$/i, word: /\.docx?$/i, notepad: /\.(txt|md)$/i, powerpoint: /\.pptx?$/i }[via[2] as 'excel'], p = pick((via ?? said)![1]!, x.files.filter((f) => (kind ? kind.test(f.path) : !/[\\/]$/.test(f.path)))); if (p.kind === 'one') return one([{ do: 'path', path: p.item.path }], 'open'); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.path).slice(0, 5) }; if (said) return null; }
  if (/^(?:the |my )?(?:text )?editor$/.test(what) && x.apps.some((a) => /^notepad$/i.test(a))) what = 'notepad'; // "the editor" is Notepad, unless the owner gave that name to something else: their own names were looked at above
  const web = sites && service(what, x); if (web) return web;
  const own = [...x.apps, ...x.files.flatMap((f) => [...f.names, f.path.split(/[\\/]/).pop()!])].some((n) => flat(n) === flat(what)), at = sites && !own ? address(what) : undefined; if (at) return one([ 'site' in at ? { do: 'site', id: at.site.id } : { do: 'open', url: `https://${at.host}/` }], 'open');
  what = what.replace(/^(the|my|a|an|mera|meri|mere) (?!document|new)/, ''); type Row = Named & { act?: Act; hit?: Hit };
  const open = x.open.map((w): Row => ({ names: w.names, act: { do: 'front', app: w.app, name: w.names[0]! } })), seen = new Set(open.flatMap((o) => o.names.map((n) => n.toLowerCase())));
  const apps = x.apps.map((a): Row => ({ names: appNames(a), act: { do: 'app', name: a } })).filter((a) => !a.names.some((n) => seen.has(n.toLowerCase())));
  const uniq = open.filter((o, i) => open.findIndex((p) => p.names[0] === o.names[0]) === i);
  const taken = new Set([...uniq, ...apps].flatMap((r) => r.names.map((n) => n.toLowerCase())));
  const places = PLACES.map((p): Row => ({ names: p.names.filter((n) => !taken.has(n)), hit: rec(p.r, p.a ?? {}) })).filter((p) => p.names.length);
  const files = x.files.map((f): Row => ({ names: [...f.names, ...f.names.flatMap((n) => (/^(the|my|mera|meri|mere) \S/i.test(n) ? [n.replace(/^\S+ /, '')] : []))], // "my resume" is also "My Resume.pdf"
    act: { do: 'path', path: f.path } })).filter((f) => !f.names.some((n) => taken.has(n.toLowerCase())));
  const m = pick(what, [...uniq, ...apps, ...places, ...files]);
  if (m.kind === 'none') { const said = what.split(' ').filter((w) => !/^(?:the|my|of|from|for|in|file|folder|and|with|ka|ki|ke|wala|wali)$/.test(w)), all = said.length > 1 ? x.files.filter((f) => f.names.some((n) => { const l = clean(n).split(/[\s_.-]+/); return said.every((w) => l.includes(w)); })) : []; if (all.length === 1) return one([{ do: 'path', path: all[0]!.path }], 'open'); /* "the prices of last year": the only file that has all these words in its name */ const short = what.replace(/ (app|application|website|site|window|file|folder)$/, ''); return short !== what ? opening(short, x, sites && !/ (window|file|folder)$/.test(what)) : null; }
  if (m.kind === 'many') return { kind: 'which', choices: [...new Set(m.items.map((i) => i.names[0]!))].slice(0, 5) };
  return m.item.hit ?? one([m.item.act!], 'open');
}
/** People by full name, nickname or first name. A first name shared by two people is never guessed. */
const who = (n: string, x: Ctx) => { const list = x.people(n.replace(/^(my|to) /, '')); return pick(n.replace(/^(my|to) /, ''), list.map((c) => ({ names: [...new Set(c.names.flatMap((y) => [y, y.split(' ')[0]!]))], c })), 0.8); };

/** "message Rahul on telegram saying hi", "telegram pe Rahul ko message karo ki hi". WhatsApp when no service is named. Teams only when named. */
function message(t: string): { service: ChatService; to: string; text: string } | null {
  const S = '(whatsapp|telegram|teams)(?: web)?', ON = `(?: (?:on|in|via|over|through) ${S})?`, K = '(?:karo|kar do|kardo|karna|bhejo|bhej do|bhejna|likho)', SAY = 'saying(?: that(?= (?:i|im|ive|ill|we|were|he|she|they|you|my|our|the)\\b))?'; let m: RegExpExecArray | null;
  const of = (to: string, text: string, ...s: (string | undefined)[]) => / (?:on|via|over|through|pe|par) /.test(` ${to} `) ? null : ({ to, text, service: (s.find(Boolean) ?? 'whatsapp') as ChatService });
  if ((m = new RegExp(`^(?:${S} (?:pe|par|me|mein) )?(.+?) ko (?:${S} (?:pe|par|me|mein) )?(?:(whatsapp|telegram|teams)(?: message| msg)?|message|msg|text) ${K} (?:ki|ke|that) (.+)$`).exec(t))) return of(m[2]!, m[5]!, m[1], m[3], m[4]);
  if ((m = new RegExp(`^(?:(?:message|msg|text)|(whatsapp|telegram|teams)) (.+?)${ON} (?:${SAY}|that|ki|:) (.+)$`).exec(t))) return of(m[2]!, m[4]!, m[3], m[1]);
  if ((m = new RegExp(`^send (?:an? )?(?:(whatsapp|telegram|teams) )?(?:message|msg|text) to (.+?)${ON} (?:${SAY}|that) (.+)$`).exec(t))) return of(m[2]!, m[4]!, m[3], m[1]);
  if ((m = new RegExp(`^send (.+?) an? (?:(whatsapp|telegram|teams)(?: message| msg)?|message|msg|text)${ON} (?:${SAY}|that) (.+)$`).exec(t))) return of(m[1]!, m[4]!, m[3], m[2]);
  if ((m = new RegExp(`^tell (.+?) (?:on|in|via|over) ${S} (?:that )(.+)$`).exec(t))) return of(m[1]!, m[3]!, m[2]);
  return null;
}
const RECIPE: Record<string, string> = { youtube: 'youtube.search', amazon: 'amazon.search', google: 'web.search', gmail: 'mail.search' }, SOUND = new Set(['spotify', 'youtubemusic', 'jiosaavn', 'gaana', 'primevideo', 'zee5']);
/** Searching and playing on one of the services. undefined: this is another kind of sentence. null: it is one, but more than an address can do. */
function seek(t: string, raw: string, x: Ctx): Hit | undefined {
  let m: RegExpExecArray | null = null, at = '', q = '', play = false; const R = (re: RegExp, site: number, what: number, p: boolean): boolean => { const k = re.exec(t); if (!k || !siteNamed(asked(k[site]!).name, true)) return false; m = k; at = k[site]!; q = k[what]!; play = p; return true; };
  const inWeb = / (?:on|in) (?:the |my |a )?(?:web ?)?browser$/; const web = inWeb.test(t); t = t.replace(inWeb, '');
  const FIND = '(?:search|look|find)(?: for| up)?', OPEN = '(?:open|go to|launch|start)(?: up)?', AND = '(?:and then|and|then|&)', DO = '(?:search karo|search kar do|search karna|dhundo|dhoondo|khojo|dikhao|dikha do)', RUN = '(?:chalao|chala do|play karo|lagao|laga do|bajao)', KHOL = '(?:kholo|khol do|open karo|khol ke|kholkar)(?: aur| and)?';
  if (!(R(new RegExp(`^${OPEN} (.+?) ${AND} ${FIND} (.+)$`), 1, 2, false) || R(new RegExp(`^${OPEN} (.+?) ${AND} play (.+)$`), 1, 2, true) || R(new RegExp(`^(.+?) ${KHOL} (.+?) ${DO}$`), 1, 2, false) || R(new RegExp(`^(.+?) ${KHOL} (.+?) ${RUN}$`), 1, 2, true)
    || R(/^(?:search|look|find) (?:on|in) (.+?) for (.+)$/, 1, 2, false) || R(new RegExp(`^${FIND} (.+) (?:on|in) (.+?)$`), 2, 1, false) || R(/^search (.+?) for (.+)$/, 1, 2, false) || R(/^(.+?) (?:pe|par|me|mein) (?:search|find) (?:karo|kar do|kar) (.+)$/, 1, 2, false) || R(new RegExp(`^(.+?) (?:pe|par|me|mein) (.+?) ${DO}$`), 1, 2, false)
    || R(/^(?:play|chalao|put on) (.+) (?:on|in) (.+?)$/, 2, 1, true) || R(new RegExp(`^(.+?) (?:pe|par|me|mein) (.+?) ${RUN}$`), 1, 2, true)) || !m) return undefined;
  if (JOIN.test(q) || (MORE.test(q) && !/^(how|what|why|where|when) /.test(q))) return null; const skip = play && /^(?:the |a |my )?(next|previous)(?: (?:song|video|track|one))?$/.exec(q); if (skip) return one([{ do: 'media', what: skip[1] === 'next' ? 'next' : 'prev' }], 'media');
  if (play && /^(it|this|that|(?:some |a |the )?(?:music|songs?|videos?|something))$/.test(q)) return null; const w = asked(at), s = siteNamed(w.name, true)!; q = asSaid(raw, q);
  if (s.id === 'youtube' && play) return { kind: 'do', lane: 'recipe', acts: [{ do: 'use', recipe: 'youtube.search', args: { q } }, { do: 'play', q }], tag: 'youtube.play' };
  if (RECIPE[s.id]) return rec(RECIPE[s.id]!, { q }); if (choose(s, x, web ? 'web' : w.how).act.do !== 'site' || !searchUrl(s, q)) return null; // its program has a search box of its own
  if (play && !SOUND.has(s.id)) return null; return one([{ do: 'site', id: s.id, q }], 'search', 'instant', play ? `I opened the search for "${q}" on ${s.name}. Press play on the one you want.` : undefined);
}
/** "open my music app and play the top song", "open music.example.in and play a song", "play some music on my music app": the page is opened and its own Play button pressed. */
function playOn(t: string, raw: string, x: Ctx): Hit | undefined {
  const a = /^(?:open|go to|launch|start)(?: up)? (.+?) (?:and then|and|then) (?:play|start|put on) (.+?)(?: there| (?:in|on) it)?$/.exec(t), b = a ? null : /^(?:play|put on|chalao) (.+) (?:on|in|from) (.+?)$/.exec(t), h = a || b ? null : /^(.+?) (?:kholo|khol do|khol ke|kholkar|open karo)(?: aur| and)? (.+?) (?:chalao|chala do|play karo|bajao|baja do|lagao|laga do)$/.exec(t) ?? /^(.+?) (?:pe|par|me|mein) (.+?) (?:chalao|chala do|play karo|bajao|baja do|lagao|laga do)$/.exec(t);
  const at = a?.[1] ?? b?.[2] ?? h?.[1], what = a?.[2] ?? b?.[1] ?? h?.[2]; if (!at || !what) return undefined; const mine = ownOf(at, x); if (mine?.target) return seek(`open ${mine.target} and play ${what}`, raw, x) ?? playOn(`open ${mine.target} and play ${what}`, raw, { ...x, own: [] });
  const to = mine ? undefined : address(at), s = to && 'site' in to ? to.site : siteNamed(asked(at).name, true); if (!mine && !(to && 'host' in to) && !(s && SOUND.has(s.id) && ANY_SONG.test(what))) return undefined; if (JOIN.test(what) || MORE.test(what)) return null; const q = ANY_SONG.test(what) ? what : asSaid(raw, what);
  if (mine) return one([{ do: 'site', id: `own:${mine.key}` }, { do: 'playHere', q, name: mine.name, id: `own:${mine.key}`, host: hostOf(mine.url) }], 'play'); if (to && 'host' in to) return one([{ do: 'open', url: `https://${to.host}/` }, { do: 'playHere', q, name: to.host, host: hostOf(`https://${to.host}`) }], 'play');
  const c = choose(s!, x, to ? 'web' : asked(at).how).act; return c.do === 'site' ? one([c, { do: 'playHere', q, name: s!.name, id: s!.id, host: hostOf(s!.url) }], 'play') : undefined; // its program has buttons of its own
}
/** "always use the web version of whatsapp", "whatsapp hamesha browser me kholo", "open spotify automatically". */
function choice(t: string): Hit {
  let m = /^(?:from now on )?(?:always|hamesha) (?:use|open|prefer|start) (.+)$/.exec(t) ?? /^(?:use|open|prefer|start) (.+?) (?:always|from now on|every time|by default)$/.exec(t) ?? /^(?:hamesha )?(.+?) (?:use karo|kholo|khola karo)(?: hamesha)?$/.exec(/\bhamesha\b/.test(t) ? t.replace(/ hamesha /, ' ') : '');
  if (m) { const w = asked(m[1]!), s = siteNamed(w.name, true); return s && w.how ? one([{ do: 'prefer', id: s.id, how: w.how }], 'choice') : null; }
  m = /^(?:open|use|start) (.+?) automatically$/.exec(t) ?? /^(?:choose|decide|pick) (?:by yourself|yourself|automatically) (?:for|with) (.+)$/.exec(t) ?? /^(?:forget|reset|clear) (?:my |the )?(?:choice|preference|setting) (?:for|of|about) (.+)$/.exec(t); const s = m && siteNamed(asked(m[1]!).name, true); return s ? one([{ do: 'prefer', id: s.id, how: 'auto' }], 'choice') : null;
}

/** "google chrome kholo" opens something; only without this ending is "google ..." a search. */
const OPEN_END = / (?:kholo|kholna|khol do|khol|khol dena|open karo|open kar|open kar do|open kardo|open karna|start karo|chalao|chala do|chalu karo|chalu kar do)$/;
const CELL_AT = '(?:cell )?([a-z]{1,3}[1-9]\\d{0,6})', IN = '(?:me|mein|main|par|pe)', PUT_HI = new RegExp(`^(?:(in )?(?:microsoft )?excel (?:sheet )?(?:${IN} |ke )?)?${CELL_AT} ${IN} (.+) (?:likho|likh do|likh|daalo|dalo|daal do|dal do|bharo|bhar do|rakho|rakh do|(?:type|enter|put|write) (?:karo|kar do))$`);
/** Another cell in the words: two orders, and never one text. */
const TWO_CELLS = /\b(?:in|into|aur|and|then|phir) (?:cell )?[a-z]{1,3}[1-9]\d{0,6}\b/;
function single(t: string, raw: string, x: Ctx): Hit {
  let m!: RegExpMatchArray; const R = (re: RegExp): boolean => { const k = t.match(re); if (k) m = k; return !!k; };
  const banned = officeRefuse(t); if (banned) return one([{ do: 'officeBan', why: banned }], 'office');
  const bl = blender(t, raw, x); if (bl !== undefined) return bl; const wk = works(t, raw, x); if (wk !== undefined) return wk;
  const office = officeWords(t, raw, x); if (office) return office;
  const day = everyday(t, x); if (day !== undefined) return day;
  if (R(/^(?:turn |put |set )?(?:the )?volume (?:to |at )?(\w+(?: hundred)?)(?: percent| %|%)?$/) && num(m[1]!) !== undefined && num(m[1]!)! <= 100) return one([{ do: 'volume', level: num(m[1]!)! }], 'volume');
  if (R(/^(?:turn )?(?:the )?(?:volume|sound|awaaz|awaz) (?:thoda |thodi )?(up|down|kam|badhao|badha do|kam karo|kam kar do)(?: karo| a (?:bit|little))?$/) || R(/^(increase|raise|lower|decrease|reduce) (?:the )?(?:volume|sound)$/) || R(/^turn (up|down) (?:the )?(?:volume|sound)$/) || R(/^(?:turn|make) it (up|down|louder|quieter|softer)(?: a (?:bit|little))?$/) || R(/^(louder|quieter|softer)$/)) return one([{ do: 'volume', by: /up|badha|incr|raise|loud/.test(m[1]!) ? 10 : -10 }], 'volume');
  if (R(/^(?:open|launch|start|use) (?:up )?(?:the |my )?calc(?:ulator)?(?: app)? (?:and then|and|then|to) (?:work out |calculate |compute |do |find |type |enter |solve )?(.+?)(?: (?:in|on|with) it| there)?$/) || R(/^(?:work out|calculate|compute|do|solve) (.+?) (?:in|on|with|using) (?:the |my )?calc(?:ulator)?(?: app)?$/) || R(/^(add .+?) (?:in|on|with|using) (?:the |my )?calc(?:ulator)?(?: app)?$/)) { const after = /^(.+?) (?:and then|and|then) (?:copy|paste) (?:it|the (?:answer|result)|that)(?: (?:in|into|to) (.+))?$/.exec(m[1]!), a = sum(after?.[1] ?? m[1]!), to = after?.[2] ? programs(`paste it in ${after[2]}`, raw, x, opening) : undefined; if (after?.[2] && to?.kind !== 'do') return null; if (a && (x.apps.some((n) => /^calculator$/i.test(n)) || x.open.some((w) => w.names.includes('calculator')))) return one([a, ...(after ? [{ do: 'keys', chord: 'ctrl+c' } as Act] : []), ...(to?.kind === 'do' ? to.acts : [])], 'sum'); }
  if (R(/^(mute|unmute)(?: (?:the )?(?:sound|volume|laptop|audio))?$/)) return one([{ do: 'volume', mute: m[1] === 'mute' }], 'volume');
  if (R(/^(pause|resume|play)(?: (?:the )?(?:music|song|video|it|gaana|gana))?$/)) return one([{ do: 'media', what: m[1] === 'pause' ? 'pause' : 'play' }], 'media');
  if (R(/^(gaana|gana|music) (?:band|roko|pause) ?(?:karo|kar do)?$/)) return one([{ do: 'media', what: 'pause' }], 'media');
  if (R(/^(?:play (?:the )?)?(next|previous|skip|agla)(?: (?:this )?(?:song|track|video|gaana))?$/)) return one([{ do: 'media', what: m[1] === 'previous' ? 'prev' : 'next' }], 'media');
  if (R(/^(?:scroll|page) (down|up)(?: (?:a )?(?:bit|little|more))?$/) || R(/^(neeche|niche|upar) (?:jao|karo|scroll karo)$/)) return one([{ do: 'scroll', dy: /up/.test(m[1]!) ? -600 : 600 }], 'scroll');
  if (R(/^(?:scroll|go) all the way (up|down)$/)) return one([{ do: 'keys', chord: m[1] === 'up' ? 'ctrl+home' : 'ctrl+end' }], 'scroll');
  if (R(/^(?:scroll|go) to (?:the )?(top|bottom)(?: of (?:the |this )?page| here)?$/)) return one([{ do: 'keys', chord: m[1] === 'top' ? 'ctrl+home' : 'ctrl+end' }], 'scroll');
  if (R(/^(?:open )?(?:a |another )?new tab(?:by)?$/)) return newTab(x) ?? null;
  if (R(/^wapas (?:jao|chalo)$/)) return one([{ do: 'keys', chord: 'alt+left' }], 'tab');
  if (R(/^(?:go )?(back|forward)$/) || (R(/^(refresh|reload)(?: (?:the |this )?page)?$/) && !/^(notepad|wordpad)\.exe$/i.test(x.open.find((w) => !w.mine)?.app ?? '')) /* there F5 writes the time into the document */) return one([{ do: 'keys', chord: { back: 'alt+left', forward: 'alt+right' }[m[1]!] ?? 'f5' }], 'tab');
  if (R(/^(minimi[sz]e|maximi[sz]e)(?: (?:this|the window|window|it))?$/)) return one([{ do: 'window', what: m[1]!.startsWith('min') ? 'min' : 'max' }], 'window');
  if (R(/^(?:show|go to) (?:the |me the )?desktop$/)) return one([{ do: 'window', what: 'desktop' }], 'window');
  if (R(/^close (?:this |the |current )?(window|this|it)$/)) return one([{ do: 'window', what: 'close' }], 'close');
  if (R(/^close (.+)$/) || R(/^(.+?) band (?:karo|kar do)$/)) {
    // What a browser window shows is one tab of many, so the window itself answers only to the browser's own name.
    const mine = ownOf(m[1]!, x); if (mine) return mine.url ? one([{ do: 'closeSite', id: `own:${mine.key}` }], 'close') : single(`close ${clean(mine.target!)}`, `close ${mine.target}`, { ...x, own: [] });
    const said = m[1]!.replace(/^the /, ''), w = asked(said), wins = x.open.map((o) => ({ ...o, names: BROWSERS.test(o.app) ? windowNames(o.app, '') : o.names })), shut = (id: string): Hit => one([{ do: 'window', what: 'close', windowId: id }], 'close');
    const s = siteNamed(w.name, true) ?? (w.how ? siteNamed(w.name) : undefined), c = s && choose(s, x, w.how).act; if (c?.do === 'front') return shut(x.open.find((o) => o.app === c.app)!.hwnd);
    const p = pick(said, s ? wins.filter((o) => !/^explorer\.exe$/i.test(o.app)) : wins); if (s && !(p.kind === 'one' && p.exact && w.how !== 'web')) return wins.some((o) => BROWSERS.test(o.app)) ? one([{ do: 'closeSite', id: s.id }], 'close') : null;
    // Several windows of one program: the front one, and that is said. The window that shows Jarvis itself is never meant.
    const others = p.kind === 'many' ? p.items.filter((i) => !i.mine) : []; if (others.length && others.every((i) => i.app === others[0]!.app)) return one([{ do: 'window', what: 'close', windowId: others[0]!.hwnd }], 'close', 'instant', others.length > 1 ? `That was the one in front. ${others.length - 1} more of ${others[0]!.names[0]} ${others.length > 2 ? 'are' : 'is'} still open.` : undefined);
    if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.names[0]!) }; return p.kind === 'one' && p.score >= 0.85 ? shut(p.item.hwnd) : null; }
  if (R(/^(?:switch(?:ed)?|change|go)(?: back)? to (?!(?:the )?(?:previous|last|other|next) window$)(.+)$/) || (R(/^(?:wapas )?(.+?) (?:pe|par) (?:wapas )?(?:jao|chalo|wapas jao)$/) && (!!siteNamed(asked(m[1]!).name, true) || pick(m[1]!, x.open).kind === 'one'))) { const p = pick(m[1]!, x.open), web = p.kind === 'one' && p.exact && !asked(m[1]!).how ? null : service(m[1]!, x); if (web) return web; if (p.kind === 'one') return one([{ do: 'focus', windowId: p.item.hwnd }], 'switch'); const same = p.kind === 'many' && p.items.every((i) => i.app === p.items[0]!.app); return same ? one([{ do: 'focus', windowId: (p as { items: { hwnd: string }[] }).items[0]!.hwnd }], 'switch') : opening(m[1]!, x); }
  const p = programs(t, raw, x, opening); if (p !== undefined) return p;
  const msg = message(t); if (msg) {
    const { service, text } = msg; if (JOIN.test(text)) return null; const body = asSaid(raw, text, true).replace(/^(["“'‘])(.+)(["”'’])$/s, (all, a: string, b: string, c: string) => ('"“\'‘'.indexOf(a) === '"”\'’'.indexOf(c) && !/["“”]/.test(b) ? b : all));
    // A saved number is the surest way, and only WhatsApp has an address for it. Otherwise the name in the chat list decides.
    if (service === 'whatsapp') { const p = who(msg.to, x); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.names[0]!) }; if (p.kind === 'one' && p.item.c.phone) return rec('whatsapp.write', { phone: p.item.c.phone, name: p.item.c.names[0]!, text: body }, true); }
    return one([{ do: 'chat', service, name: asSaid(raw, msg.to.replace(/^(my|to) /, '')), text: body }], 'chat'); }
  if (R(/^(?:send an? )?(?:email|mail) (?:to )?(.+?) (?:with )?subject (.+?) (?:saying|body|message) (.+)$/)) { if (JOIN.test(m[3]!)) return null; const p = who(m[1]!, x); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.names[0]!) }; if (p.kind !== 'one' || !p.item.c.email) return null; return rec('mail.compose', { to: p.item.c.email, name: p.item.c.names[0]!, subject: asSaid(raw, m[2]!), body: asSaid(raw, m[3]!, true) }, true); } // capitals and full stops as the owner wrote them
  const on = playOn(t, raw, x); if (on !== undefined) return on;
  const f = seek(t, raw, x); if (f !== undefined) return f;
  const always = choice(t); if (always) return always;
  if (!OPEN_END.test(t) && R(/^google (.+)$/)) return JOIN.test(m[1]!) ? null : rec('web.search', { q: m[1]! });
  /** "... by train" is how he travels, not a part of the place. */
  const way = (to: string, from?: string): Hit => { const k = / (?:(?:by|on|in|via) (?:a |the )?(train|bus|metro|car|bike|cycle|foot)|(walk)ing)$/, by = k.exec(to) ?? (from ? k.exec(from) : null), heard = (p: string): string => { const c = city(p); return c === p ? p : c.toLowerCase(); }; return rec('maps.route', { to: heard(to.replace(k, '')), ...(from ? { from: heard(from.replace(k, '')) } : {}), ...(by ? { by: by[1] ?? by[2]! } : {}) }); };
  // "directions from Paris to Brussels" and "Pune se Mumbai ka rasta": where from comes first, and is no part of the place to go to.
  if (R(/^(?:(?:show|give|get|find) (?:me )?)?(?:the )?(?:directions|navigate|route|way|rasta) from (.+?) to (.+)$/) || R(/^(.+?) se (.+?) (?:tak )?ka (?:rasta|route|raasta)(?: (?:dikhao|dikha do|batao|bata do|kholo))?$/)) return JOIN.test(t) ? null : way(m[2]!, m[1]!);
  if (R(/^(.+?) (?:tak )?ka (?:rasta|route|raasta)(?: (?:dikhao|dikha do|batao|bata do|kholo))?$/)) return JOIN.test(t) ? null : way(m[1]!);
  if (R(/^(?:(?:show|give|get|find) (?:me )?(?:the )?)?(?:directions|navigate|route|rasta) (?:to )?(.+?)(?: from (.+))?$/)) return JOIN.test(t) ? null : way(m[1]!, m[2]);
  if (R(/^(?:click|press|tap)(?: on)? (?:the )?(enter|escape|tab)(?: key)?$/)) return one([{ do: 'keys', chord: m[1]! }], 'key');
  if (R(/^(?:click|press|tap|select)(?: on)? (.+)$/)) return JOIN.test(m[1]!) || / and /.test(m[1]!) ? null : one([{ do: 'press', at: { name: m[1]!.replace(/^the /, '').replace(/ (button|link|tab|icon|menu|option)$/, '') } }], 'click');
  // Notepad has one place to write and no fields: "type meet me in Tokyo at 5" is all text there.
  const page = x.open.find((w) => !w.mine), plainPage = !!page && /^notepad(\.exe)?$/i.test(page.app) && !/\b(?:field|box|cell|line|notepad|word|excel|editor|document|doc|file|note|notes|window|program|app|sheet|tab|page|chat)$/.test(t) && !((to) => !!to && [...x.apps, ...x.open.flatMap((w) => w.names), ...x.files.flatMap((f) => f.names)].some((n) => clean(n) === to || clean(n).startsWith(`${to} `)))(/^type .+ in(?:to)? (?:the |my )?(.+)$/.exec(t)?.[1]);
  if (!plainPage && R(/^type (.+) in(?:to)? (?:the )?(?:cell |field |box )?(.+?)(?: field| box)?$/) && !JOIN.test(t)) { const i = raw.toLowerCase().indexOf('type ') + 5; return one([{ do: 'type', into: { name: m[2]! }, text: raw.slice(i, i + m[1]!.length) }], 'type'); }
  if (R(/^type (?!of\b)(.+)$/)) return JOIN.test(m[1]!) ? null : one([{ do: 'type', text: raw.slice(raw.toLowerCase().search(/\btype\b/) + 4).replace(/^[,:]? /, '').trim() }], 'type');
  if (R(/^(?:i want to |i need to )?(?:open|launch|start|run|bring|fire|take me to) (?:up )?(.+)$/) || R(/^(.+?) (?:kholo|kholna|khol do|khol|khol dena|open karo|open kar|open kar do|open kardo|open karna|start karo|dikhao|dikha do|chalu karo|chalu kar do)$/)) return opening(m[1]!, x);
  if (R(/^(.+?) (?:chalao|chala do|lagao|laga do)$/)) { const s = siteNamed(asked(m[1]!).name, true); return s && s.id !== 'gaana' ? service(m[1]!, x) : /^google /.test(m[1]!) ? opening(m[1]!, x) : null; } // "gaana chalao" asks for a song
  if (R(/^(?:create|show(?: me)?) (.+)$/)) { const h = opening(m[1]!, x); return h?.kind === 'do' ? h : null; }
  return null;
}
/** Word and Excel sentences that name the document work. The screen job finds controls by AutomationId and reads the value back. */
function officeWords(t: string, raw: string, x: Ctx): Hit {
  const front = x.open.find((w) => !w.mine), wordOn = !!front && /^(winword|word)(\.exe)?$/i.test(front.app), excelOn = !!front && /^excel(\.exe)?$/i.test(front.app);
  if (excelOn || /\bexcel\b/.test(t)) { const whole = (s: string): string => s.replace(/(^|\b(?:in|into|to|cell) )([a-z]) (\d{1,4})(?=$| (?:in|of|on) (?:microsoft )?excel$| (?:me|mein|main) )/i, '$1$2$3'); t = whole(t); raw = whole(raw.trim().replace(/[.!]+$/, '')); } // "in a 1" is how A1 is heard now and then
  let m!: RegExpExecArray; const R = (re: RegExp): boolean => { const k = re.exec(t); if (k) m = k; return !!k; };
  if (R(/^(?:in |into )?(?:microsoft )?word[,:]? (?:type|write) (.+)$/) || R(/^(?:type|write) (.+) (?:in|into) (?:microsoft )?word$/) || (wordOn && R(/^(?:type|write) (.+) (?:in|into) (?:the |this )?(?:document|word)$/))) {
    const text = asSaid(raw, m[1]!); return text ? one([{ do: 'office', app: 'word', act: 'type', text }], 'office') : null; }
  if (excelOn && (R(SUM_AT) || R(SUM_HI))) return one([{ do: 'work', what: 'sum', at: (m[1] ?? m[2])!.toUpperCase() }], 'office');
  if (R(/^(?:put|type|write|enter) (.+) (?:in|into) (?:cell )?([a-z]{1,3}[1-9]\d{0,6}) (?:in|of|on) (?:microsoft )?excel$/) || (excelOn && R(/^(?:put|type|write|enter) (.+) (?:in|into) (?:cell )?([a-z]{1,3}[1-9]\d{0,6})$/)) || R(/^(?:in |into )?(?:microsoft )?excel[,:]? (?:put|type|write) (.+) (?:in|into) (?:cell )?([a-z]{1,3}[1-9]\d{0,6})$/)) {
    if (TWO_CELLS.test(m[1]!)) return null; const text = asSaid(raw, m[1]!.replace(/^(?:like|about|maybe) (?=[-+\d.,]+$)/, '')), cell = m[2]!.toUpperCase(); return text ? one([{ do: 'office', app: 'excel', act: 'cell', cell, text }], 'office') : null; }
  if ((excelOn || /\bexcel\b/.test(t)) && R(PUT_HI)) { if (TWO_CELLS.test(m[3]!)) return null; const text = asSaid(raw, m[3]!); return text ? one([{ do: 'office', app: 'excel', act: 'cell', cell: m[2]!.toUpperCase(), text }], 'office') : null; }
  if ((excelOn || /\bexcel\b/.test(t)) && (R(/^(?:go to|select|jump to) (?:cell )?([a-z]{1,3}[1-9]\d{0,6})(?: (?:in|on) (?:microsoft )?excel)?$/) || R(/^(?:in |into )?(?:microsoft )?excel[,:]? (?:go to|select) (?:cell )?([a-z]{1,3}[1-9]\d{0,6})$/)))
    return one([{ do: 'office', app: 'excel', act: 'goto', cell: m[1]!.toUpperCase() }], 'office');
  if (R(/^(?:set |change )?(?:the )?font size (?:to |at )?(\d{1,2}(?:\.\d)?)(?: (?:in|on) (?:microsoft )?(word|excel))?$/) && (m[2] || wordOn || excelOn))
    return one([{ do: 'office', app: (m[2] as 'word' | 'excel') ?? (excelOn ? 'excel' : 'word'), act: 'font', size: m[1]! }], 'office');
  if ((wordOn || excelOn || /\b(word|excel)\b/.test(t)) && R(/^(?:make (?:it|this|the selection) )?bold(?: (?:in|on) (?:microsoft )?(word|excel))?$/))
    return one([{ do: 'office', app: (m[1] as 'word' | 'excel') ?? (excelOn ? 'excel' : 'word'), act: 'bold' }], 'office');
  return null;
}

/** A name in this order has swallowed the next one. On its own here, so that a sentence Jarvis teaches itself does not touch it. */
const cutShort = (h: Hit): boolean => h?.kind === 'do' && swallowed(h.acts);
/** The window that is in front once these steps are done, as far as words can tell: the next part of the same sentence is meant for it, not for what was in front when the sentence began. An entry without names is never picked by name. */
export const later = (acts: Act[], x: Ctx): Ctx => {
  let open = x.open; const put = (app: string): void => { const w = open.find((o) => !o.mine && o.app.toLowerCase() === app); open = [w ?? { hwnd: '', app, names: [] }, ...open.filter((o) => o !== w)]; };
  for (const a of acts) {
    if (a.do === 'focus') { const w = open.find((o) => o.hwnd === a.windowId); if (w) open = [w, ...open.filter((o) => o !== w)]; } else if (a.do === 'front') put(a.app.toLowerCase());
    else if (a.do === 'app') put(`${Object.keys(EXE).find((k) => EXE[k]!.some((n) => appNames(a.name).includes(n))) ?? 'unknown'}.exe`); else if (a.do === 'folder') put('explorer.exe'); else if (a.do === 'path') put(/\.(?:xls[xm]?|csv)$/i.test(a.path) ? 'excel.exe' : /\.docx?$/i.test(a.path) ? 'winword.exe' : 'unknown.exe');
    else if (a.do === 'use' && a.recipe.startsWith('settings.')) put('systemsettings.exe'); else if (['site', 'play', 'playHere', 'open', 'use'].includes(a.do)) put(open.find((o) => !o.mine && BROWSERS.test(o.app))?.app.toLowerCase() ?? 'chrome.exe');
  }
  return open === x.open ? x : { ...x, open };
};
export function instant(raw: string, x: Ctx): Hit {
  if (STOP.test(raw.trim())) return { kind: 'stop' };
  const bare = /^\W*(?:(?:hey|ok|okay|hi)\W+)?jarvis\W+(.+?)\W*$/i.exec(raw)?.[1]; if (bare && siteNamed(bare, true)) return service(clean(bare), x); // "Jarvis, YouTube"
  if (raw.length < 300) { const n = naming(raw, { apps: x.apps, own: x.own, names: appNames }); if (n) return n; } // only as a whole sentence, never as a part of one
  const other = raw.length < 600 && translate(command(raw), raw.trim()); if (other) return other; // before the questions: "how do you say … in Hindi" is one
  const t = command(raw), full = clean(clean(raw).replace(/^((hey|ok|okay|hi) )?jarvis /, '').replace(/^(please|can you|could you) /, '')); if (!t || t.length > 300) return null; const asked = officeQuestion(t, x); if (asked) return asked; if (notPlan(t)) return null;
  const bl = blender(t, raw.trim(), x); if (bl !== undefined) return bl; // a whole sentence with several orders for Blender is one order there
  // "open YouTube in incognito": the private window first, then everything in it.
  const veil = /^(.+?) (?:in|on|with) (?:an? |the )?(?:in ?cognito|ingonito|in ?private|private)(?: (?:mode|window|tab))?$/.exec(t) ?? /^(?:in ?cognito|ingonito)(?: (?:mode|window))? (?:me|mein|pe|par) (.+)$/.exec(t); if (veil && !/^(?:open |start )?(?:google chrome|chrome|edge|microsoft edge|firefox|brave|(?:the |my )?browser)$/.test(veil[1]!)) { const h = instant(veil[1]!, x); return h?.kind === 'do' && h.acts.every((a) => ['open', 'site', 'use', 'play', 'player', 'keys', 'scroll'].includes(a.do)) ? { ...h, acts: [{ do: 'mask' }, ...h.acts] } : null; }
  // The exact words first ("click buy now"), then without polite endings ("open chrome please").
  const h = single(t, raw.trim(), x) ?? (full !== t ? single(full, raw.trim(), x) : null); if (h && !cutShort(h)) return h;
  const cut = officeParts((bare ?? raw).trim(), x); if (cut) { let now = x; const l = cut.map((p) => { const h = single(command(p), p, now); if (h?.kind === 'do') now = later(h.acts, now); return h; }); if (l.every((h) => h?.kind === 'do' && !h.acts.some((a) => a.do === 'finish') && !cutShort(h))) return one(l.flatMap((h) => (h as { acts: Act[] }).acts), 'chain'); }
  // "open notepad and mute": only when every part is a complete instant command by itself.
  const verb = /^(open|launch|start) /.exec(t)?.[0], /** work in a program, one order after the other */ job = /^(?:sort|(?:sought|sword|short|sorted|thought) (?:it|this|the table) by|draw|colou?r|add up|make a) /, work = { test: (p: string): boolean => job.test(p) || officeVerb(p, x) }, joined = (verb || work.test(t)) && (bare ?? raw).includes(',') ? command((bare ?? raw).replace(/\s*,\s*(?:and\s+)?/gi, ' and ')) : t, /** the ear leaves commas out: "open paint draw a house", "sort it by price add up the total". Every part must still be a whole order by itself */ chain = verb || work.test(t) ? joined.replace(/(?<! (?:and|then|to|how|aur)) (?=(?:draw (?:an?|the|me)|sort (?:it|this|the table) by|add up (?:the|all|it)|make an? (?:chart|graph|diagram)|colou?r (?:it|this|the)) )/g, ' and ') : joined, /** a spoken "and" is often heard as "an" */ parts = chain.replace(/ an (?=(?:open|launch|start|play|pause|mute|unmute|scroll|search|go) )/g, ' and ').split(/ (?:and then|then|and|aur) /).map((p, i) => (verb && i && !/^(open|launch|start|close|type|click|press|scroll|mute|unmute|play|pause|volume|switch|go|minimi|maximi|zoom (?:in|out)\b|(?:exit |leave )?full[ -]?screen|make (?:it|this|the video) |(?:next|previous) tab|refresh|reload|skip |rewind|fast[ -]?forward)/.test(p) && !work.test(p) ? verb + p : p)); if (parts.length < 2 || parts.length > 12) return inFront(t, raw.trim(), x) ?? null;
  let now = x; const hs = parts.map((p) => { const h = /^(click|press|tap|select|type|close)/.test(p) ? null : single(p, p, now); if (h?.kind === 'do') now = later(h.acts, now); return h; }); // parts that depend on the screen need a fresh look first
  if (hs.some((y) => y?.kind !== 'do' || y.acts.some((a) => a.do === 'finish') || cutShort(y))) return null; return one(hs.flatMap((y) => (y as { acts: Act[] }).acts), 'chain');
}
/** Sentences worth a screen plan. Everything else belongs to the normal chat brain. */
const PLAN = /^(open|launch|click|press|tap|type|scroll|switch|close|play|fill|select|minimi[sz]e|maximi[sz]e|go (back|to)|message|whatsapp|text|email|mail|reply to)\b|\b(on|in) (the screen|this (page|window|form|app)|youtube|amazon|whatsapp|gmail|chrome|edge|excel|word|notepad|powerpoint|google (docs|sheets|calendar))\b|\b(kholo|khol do|karo|bhejo|likho|chala do|bajao|baja do|laga do|kar do|dikhao)$/;
/** Services whose name is not also an everyday word. */
const TALK = SITES.flatMap((s) => s.names).filter((n) => /^[a-z][a-z ]{3,}$/.test(n) && !/^(mail|email|inbox|my .*|meet|keep|docs|forms|maps|sheets|slides|drive|photos|calendar|google|claude|threads|classroom|translate|messenger|contacts)$/.test(n)).join('|');
const ASK_SITE = new RegExp(`^(?:search|find|look|show|check|see|read|send|tell|like|post|upload|reply|order|watch|play|write|chat|call)\\b.*\\b(?:on|in|from|via|pe|par) (?:the |my )?(?:${TALK})\\b|^send (?:an? )?(?:${TALK}) (?:message|msg)\\b`);
export const PLANISH = { test: (t: string): boolean => PLAN.test(t) || ASK_SITE.test(t) };
/** A "don't" inside the words of a message belongs to the message, not to the order: "message Rahul saying don't be late". */
export const notPlan = (t: string): boolean => { const m = message(t); return ASK_BRAIN.test(m ? `${t.slice(0, t.length - m.text.length)}` : t); };
