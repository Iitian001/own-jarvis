/**
 * The instant lane: whole-sentence rules, no model. A rule must explain EVERY word, otherwise the sentence goes on to the model.
 * English plus common Hinglish word order ("YouTube kholo", "volume kam karo").
 */
import type { Step } from '../screen/types.ts';
import type { Args } from './recipes.ts';
import { clean, command, pick, type Named } from './text.ts';

/** What the instant lane may do. Screen steps go through the screen gate; volume, media and timer are ordinary tools. */
export type Act = Step | { do: 'use'; recipe: string; args: Args } | { do: 'finish' } | { do: 'volume'; level?: number; by?: number; mute?: boolean } | { do: 'media'; what: 'play' | 'pause' | 'toggle' | 'next' | 'prev' } | { do: 'front'; app: string; name: string } | /** two numbers and one sign, worked out in the Calculator */ { do: 'sum'; a: string; op: '+' | '-' | '*' | '/'; b: string };
export type Contact = Named & { phone?: string; email?: string };
export type Ctx = {
  /** Start menu names */ apps: string[];
  /** open windows, front first */ open: { hwnd: string; app: string; names: string[] }[];
  /** what the owner saved about a person; asked only when a sentence needs it */ people(name: string): Contact[];
  files: (Named & { path: string })[];
};
export type Hit = { kind: 'do'; lane: 'instant' | 'recipe'; acts: Act[]; tag: string; say?: string } | { kind: 'which'; choices: string[] } | { kind: 'stop' } | null;

const PLACES: (Named & { r: string; a?: Args })[] = [
  { names: ['gmail', 'my mail', 'my email', 'mail', 'email', 'inbox'], r: 'mail.open' }, { names: ['whatsapp web'], r: 'whatsapp.open' }, { names: ['youtube', 'you tube'], r: 'youtube.home' }, { names: ['a new document', 'new document', 'a new google doc', 'new google doc'], r: 'docs.new' }, { names: ['new google sheet', 'a new google sheet'], r: 'sheets.new' },
  ...Object.entries({ bluetooth: ['bluetooth settings', 'bluetooth'], 'network-wifi': ['wifi settings', 'wi-fi settings', 'wifi'], display: ['display settings', 'brightness settings'], sound: ['sound settings'], windowsupdate: ['windows update', 'windows updates', 'for windows updates', 'for updates', 'update settings'], printers: ['printer settings', 'printers'], batterysaver: ['battery settings'], appsfeatures: ['installed apps', 'apps settings'], nightlight: ['night light settings'] }).map(([page, names]) => ({ names, r: 'settings.page', a: { page } })),
];
/** Everyday names for programs whose Start menu name is longer. Used only when that program is installed. */
const NICK: [RegExp, string[]][] = [
  [/^google chrome$/i, ['chrome', 'google chrome', 'browser']], [/^microsoft edge$/i, ['edge', 'microsoft edge']], [/^(firefox|mozilla firefox)$/i, ['firefox']], [/^file explorer$/i, ['explorer', 'file explorer', 'files', 'my computer', 'this pc']],
  [/^(microsoft )?word( \d+)?$/i, ['word', 'ms word', 'microsoft word']], [/^(microsoft )?excel( \d+)?$/i, ['excel', 'ms excel', 'microsoft excel']], [/^(microsoft )?powerpoint( \d+)?$/i, ['powerpoint', 'ppt', 'power point']], [/^(microsoft )?outlook( \d+| \((new|classic)\)| classic)?$/i, ['outlook']], [/^visual studio code$/i, ['vs code', 'vscode', 'visual studio code']],
  [/^calculator$/i, ['calculator', 'calc']], [/^notepad$/i, ['notepad', 'note pad']], [/^whatsapp( beta)?$/i, ['whatsapp', 'whats app']], [/^microsoft teams( classic| \([\w ]+\))?$/i, ['teams', 'microsoft teams']], [/^zoom( workplace| meetings)?$/i, ['zoom']], [/^(windows )?settings$/i, ['settings', 'windows settings']], [/^vlc( media player)?$/i, ['vlc']], [/^(photos|microsoft photos)$/i, ['photos']], [/^snipping tool$/i, ['snipping tool', 'snip']],
];
const EXE: Record<string, string[]> = { chrome: ['chrome', 'google chrome', 'browser'], msedge: ['edge', 'microsoft edge'], firefox: ['firefox'], winword: ['word', 'ms word', 'microsoft word'], excel: ['excel', 'ms excel'], powerpnt: ['powerpoint', 'ppt'], code: ['vs code', 'vscode', 'visual studio code'], explorer: ['explorer', 'file explorer', 'files'], notepad: ['notepad', 'note pad'], calculatorapp: ['calculator', 'calc'], whatsapp: ['whatsapp'], 'whatsapp.root': ['whatsapp'], 'ms-teams': ['teams'], olk: ['outlook'], outlook: ['outlook'], systemsettings: ['settings'], testapp: ['practice window'] };
export const appNames = (name: string): string[] => NICK.find(([r]) => r.test(name))?.[1] ?? [name];
/** Names a person would use for an open window: the program, and the last part of its title ("notes.txt - Notepad"). */
export const windowNames = (app: string, title: string): string[] => { const e = app.toLowerCase().replace(/\.exe$/, ''), tail = title.split(/ [-–—|] /).pop() ?? ''; return [...new Set([...(EXE[e] ?? (e === 'applicationframehost' ? [] : [e])), ...appNames(tail)].filter((n) => n && n.length < 60))]; };

export const STOP = /^\W*(jarvis\W+)?(stop|halt|freeze|abort|cancel|wait|hold on|ruko|ruk jao|bas|no no)\W*(jarvis|now|it|that|this|please|everything)?\W*$/i;
/** While something runs, a short phrase that contains a stop word also stops. A false stop is cheap. */
export const STOPPISH = /\b(stop|halt|freeze|abort|ruko|ruk jao)\b/i;
const one = (acts: Act[], tag: string, lane: 'instant' | 'recipe' = 'instant', say?: string): Hit => ({ kind: 'do', lane, acts, tag, ...(say ? { say } : {}) });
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
const JOIN = /\b(and then|then|and (send|open|delete|play|close|buy|pay|reply|search|click|email|message|tell)|after that|unless|except|if|aur)\b/;
const ASK_BRAIN = /^(how|why|what|when|where|who|which|should|is|are|do not|dont|never|did|does|was|kaise|kyu|kya|mat)\b|\b(dont|do not|never|mat)\b/;

function opening(what: string, x: Ctx): Hit {
  what = what.replace(/^(the|my|a|an) (?!document|new)/, ''); type Row = Named & { act?: Act; hit?: Hit };
  const open = x.open.map((w): Row => ({ names: w.names, act: { do: 'front', app: w.app, name: w.names[0]! } })), seen = new Set(open.flatMap((o) => o.names.map((n) => n.toLowerCase())));
  const apps = x.apps.map((a): Row => ({ names: appNames(a), act: { do: 'app', name: a } })).filter((a) => !a.names.some((n) => seen.has(n.toLowerCase())));
  const uniq = open.filter((o, i) => open.findIndex((p) => p.names[0] === o.names[0]) === i);
  const taken = new Set([...uniq, ...apps].flatMap((r) => r.names.map((n) => n.toLowerCase())));
  const places = PLACES.map((p): Row => ({ names: p.names.filter((n) => !taken.has(n)), hit: rec(p.r, p.a ?? {}) })).filter((p) => p.names.length);
  const files = x.files.map((f): Row => ({ names: f.names, act: { do: 'path', path: f.path } })).filter((f) => !f.names.some((n) => taken.has(n.toLowerCase())));
  const m = pick(what, [...uniq, ...apps, ...places, ...files]);
  if (m.kind === 'none') { const short = what.replace(/ (app|application|website|site|window|file)$/, ''); return short !== what ? opening(short, x) : null; }
  if (m.kind === 'many') return { kind: 'which', choices: [...new Set(m.items.map((i) => i.names[0]!))].slice(0, 5) };
  return m.item.hit ?? one([m.item.act!], 'open');
}
/** People by full name, nickname or first name. A first name shared by two people is never guessed. */
const who = (n: string, x: Ctx) => { const list = x.people(n.replace(/^(my|to) /, '')); return pick(n.replace(/^(my|to) /, ''), list.map((c) => ({ names: [...new Set(c.names.flatMap((y) => [y, y.split(' ')[0]!]))], c })), 0.8); };

function single(t: string, raw: string, x: Ctx): Hit {
  let m!: RegExpMatchArray; const R = (re: RegExp): boolean => { const k = t.match(re); if (k) m = k; return !!k; };
  if (R(/^(?:turn |put |set )?(?:the )?volume (?:to |at )?(\w+(?: hundred)?)(?: percent| %|%)?$/) && num(m[1]!) !== undefined && num(m[1]!)! <= 100) return one([{ do: 'volume', level: num(m[1]!)! }], 'volume');
  if (R(/^(?:turn )?(?:the )?(?:volume|sound|awaaz|awaz) (?:thoda |thodi )?(up|down|kam|badhao|badha do|kam karo|kam kar do)(?: karo| a (?:bit|little))?$/) || R(/^(increase|raise|lower|decrease|reduce) (?:the )?(?:volume|sound)$/) || R(/^turn (up|down) (?:the )?(?:volume|sound)$/) || R(/^(?:turn|make) it (up|down|louder|quieter|softer)(?: a (?:bit|little))?$/) || R(/^(louder|quieter|softer)$/)) return one([{ do: 'volume', by: /up|badha|incr|raise|loud/.test(m[1]!) ? 10 : -10 }], 'volume');
  if (R(/^(?:open|launch|start|use) (?:up )?(?:the |my )?calc(?:ulator)?(?: app)? (?:and then|and|then|to) (?:work out |calculate |compute |do |find |type |enter |solve )?(.+?)(?: (?:in|on|with) it| there)?$/) || R(/^(?:work out|calculate|compute|do|solve) (.+?) (?:in|on|with|using) (?:the |my )?calc(?:ulator)?(?: app)?$/) || R(/^(add .+?) (?:in|on|with|using) (?:the |my )?calc(?:ulator)?(?: app)?$/)) { const a = sum(m[1]!); if (a && (x.apps.some((n) => /^calculator$/i.test(n)) || x.open.some((w) => w.names.includes('calculator')))) return one([a], 'sum'); }
  if (R(/^(mute|unmute)(?: (?:the )?(?:sound|volume|laptop|audio))?$/)) return one([{ do: 'volume', mute: m[1] === 'mute' }], 'volume');
  if (R(/^(pause|resume|play)(?: (?:the )?(?:music|song|video|it|gaana|gana))?$/)) return one([{ do: 'media', what: m[1] === 'pause' ? 'pause' : 'play' }], 'media');
  if (R(/^(gaana|gana|music) (?:band|roko|pause) ?(?:karo|kar do)?$/)) return one([{ do: 'media', what: 'pause' }], 'media');
  if (R(/^(?:play (?:the )?)?(next|previous|skip|agla)(?: (?:this )?(?:song|track|video|gaana))?$/)) return one([{ do: 'media', what: m[1] === 'previous' ? 'prev' : 'next' }], 'media');
  if (R(/^(?:scroll|page) (down|up)(?: (?:a )?(?:bit|little|more))?$/) || R(/^(neeche|niche|upar) (?:jao|karo|scroll karo)$/)) return one([{ do: 'scroll', dy: /up/.test(m[1]!) ? -600 : 600 }], 'scroll');
  if (R(/^(?:scroll|go) all the way (up|down)$/)) return one([{ do: 'keys', chord: m[1] === 'up' ? 'ctrl+home' : 'ctrl+end' }], 'scroll');
  if (R(/^(?:scroll|go) to (?:the )?(top|bottom)$/)) return one([{ do: 'keys', chord: m[1] === 'top' ? 'ctrl+home' : 'ctrl+end' }], 'scroll');
  if (R(/^(?:open )?(?:a |another )?new tab$/)) return one([{ do: 'keys', chord: 'ctrl+t' }], 'tab');
  if (R(/^(?:go )?(back|forward)$/) || R(/^(refresh|reload)(?: (?:the |this )?page)?$/)) return one([{ do: 'keys', chord: { back: 'alt+left', forward: 'alt+right' }[m[1]!] ?? 'f5' }], 'tab');
  if (R(/^(minimi[sz]e|maximi[sz]e)(?: (?:this|the window|window|it))?$/)) return one([{ do: 'window', what: m[1]!.startsWith('min') ? 'min' : 'max' }], 'window');
  if (R(/^(?:show|go to) (?:the |me the )?desktop$/)) return one([{ do: 'window', what: 'desktop' }], 'window');
  if (R(/^close (?:this |the |current )?(window|this|it)$/)) return one([{ do: 'window', what: 'close' }], 'close');
  if (R(/^close (.+)$/) || R(/^(.+?) band (?:karo|kar do)$/)) { const p = pick(m[1]!.replace(/^the /, ''), x.open); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.names[0]!) }; return p.kind === 'one' && p.score >= 0.85 ? one([{ do: 'window', what: 'close', windowId: p.item.hwnd }], 'close') : null; }
  if (R(/^(?:switch|change|go) to (.+)$/)) { const p = pick(m[1]!, x.open); if (p.kind === 'one') return one([{ do: 'focus', windowId: p.item.hwnd }], 'switch'); const same = p.kind === 'many' && p.items.every((i) => i.app === p.items[0]!.app); return same ? one([{ do: 'focus', windowId: (p as { items: { hwnd: string }[] }).items[0]!.hwnd }], 'switch') : opening(m[1]!, x); }
  if (R(/^(?:message|whatsapp|text) (.+?) (?:on whatsapp )?(?:saying|that|ki|:) (.+)$/) || R(/^send (?:a )?(?:whatsapp )?message to (.+?) (?:on whatsapp )?(?:saying|that) (.+)$/) || R(/^send (.+?) an? (?:whatsapp|message)(?: message)? (?:saying|that) (.+)$/) || R(/^(.+?) ko (?:whatsapp|message) (?:karo|bhejo) ki (.+)$/)) {
    const text = m[2]!; if (JOIN.test(text)) return null; const p = who(m[1]!, x); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.names[0]!) }; if (p.kind !== 'one' || !p.item.c.phone) return null;
    const w = text.split(' '), i = raw.toLowerCase().lastIndexOf(w.slice(0, 2).join(' ')); return rec('whatsapp.write', { phone: p.item.c.phone, name: p.item.c.names[0]!, text: (i >= 0 ? raw.slice(i) : text).trim() }, true); }
  if (R(/^(?:send an? )?(?:email|mail) (?:to )?(.+?) (?:with )?subject (.+?) (?:saying|body|message) (.+)$/)) { if (JOIN.test(m[3]!)) return null; const p = who(m[1]!, x); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.names[0]!) }; if (p.kind !== 'one' || !p.item.c.email) return null; return rec('mail.compose', { to: p.item.c.email, name: p.item.c.names[0]!, subject: m[2]!, body: m[3]! }, true); }
  if (R(/^(?:play|chalao) (.+?) on youtube$/) || R(/^youtube (?:pe|par) (.+?) (?:chalao|play karo|lagao)$/)) return JOIN.test(m[1]!) ? null : rec('youtube.search', { q: m[1]! });
  if (R(/^(?:search|find|look)(?: for)? (.+?) (?:on|in) (youtube|amazon|google|gmail|my mail)$/) || R(/^search (youtube|amazon|google|gmail) for (.+)$/) || R(/^(youtube|amazon|google) (?:pe|par) (.+?) (?:search karo|dhundo|khojo)$/)) { const f = /^(youtube|amazon|google|gmail|my mail)$/, [site, q] = f.test(m[1]!) ? [m[1]!, m[2]!] : [m[2]!, m[1]!]; if (JOIN.test(q)) return null; return rec({ youtube: 'youtube.search', amazon: 'amazon.search', google: 'web.search' }[site] ?? 'mail.search', { q }); }
  if (R(/^google (.+)$/)) return JOIN.test(m[1]!) ? null : rec('web.search', { q: m[1]! });
  if (R(/^(?:directions|navigate|route|rasta) (?:to )?(.+?)(?: from (.+))?$/)) return JOIN.test(t) ? null : rec('maps.route', { to: m[1]!, ...(m[2] ? { from: m[2] } : {}) });
  if (R(/^(?:click|press|tap)(?: on)? (?:the )?(enter|escape|tab)(?: key)?$/)) return one([{ do: 'keys', chord: m[1]! }], 'key');
  if (R(/^(?:click|press|tap|select)(?: on)? (.+)$/)) return JOIN.test(m[1]!) || / and /.test(m[1]!) ? null : one([{ do: 'press', at: { name: m[1]!.replace(/^the /, '').replace(/ (button|link|tab|icon|menu|option)$/, '') } }], 'click');
  if (R(/^type (.+) in(?:to)? (?:the )?(?:cell |field |box )?(.+?)(?: field| box)?$/) && !JOIN.test(t)) { const i = raw.toLowerCase().indexOf('type ') + 5; return one([{ do: 'type', into: { name: m[2]! }, text: raw.slice(i, i + m[1]!.length) }], 'type'); }
  if (R(/^type (.+)$/)) return JOIN.test(m[1]!) ? null : one([{ do: 'type', text: raw.slice(raw.toLowerCase().indexOf('type ') + 5).trim() }], 'type');
  if (R(/^(?:i want to |i need to )?(?:open|launch|start|run|bring|fire|take me to) (?:up )?(.+)$/) || R(/^(.+?) (?:kholo|kholna|khol do|open karo|start karo|dikhao|chalu karo)$/)) return opening(m[1]!, x);
  if (R(/^(?:create|show(?: me)?) (.+)$/)) { const h = opening(m[1]!, x); return h?.kind === 'do' ? h : null; }
  return null;
}
export function instant(raw: string, x: Ctx): Hit {
  if (STOP.test(raw.trim())) return { kind: 'stop' };
  const t = command(raw), full = clean(clean(raw).replace(/^((hey|ok|okay|hi) )?jarvis /, '').replace(/^(please|can you|could you) /, '')); if (!t || t.length > 300 || ASK_BRAIN.test(t)) return null;
  // The exact words first ("click buy now"), then without polite endings ("open chrome please").
  const h = single(t, raw.trim(), x) ?? (full !== t ? single(full, raw.trim(), x) : null); if (h) return h;
  // "open notepad and mute": only when every part is a complete instant command by itself.
  const verb = /^(open|launch|start) /.exec(t)?.[0], parts = t.split(/ (?:and then|then|and|aur) /).map((p, i) => (verb && i && !/^(open|launch|start|close|type|click|press|scroll|mute|unmute|play|pause|volume|switch|go|minimi|maximi)/.test(p) ? verb + p : p)); if (parts.length < 2 || parts.length > 4) return null;
  const hs = parts.map((p) => (/^(click|press|tap|select|type|close)/.test(p) ? null : single(p, p, x))); // parts that depend on the screen need a fresh look first
  if (hs.some((y) => y?.kind !== 'do' || y.acts.some((a) => a.do === 'finish'))) return null; return one(hs.flatMap((y) => (y as { acts: Act[] }).acts), 'chain');
}
/** Sentences worth a screen plan. Everything else belongs to the normal chat brain. */
export const PLANISH = /^(open|launch|click|press|tap|type|scroll|switch|close|play|fill|select|minimi[sz]e|maximi[sz]e|go (back|to)|message|whatsapp|text|email|mail|reply to)\b|\b(on|in) (the screen|this (page|window|form|app)|youtube|amazon|whatsapp|gmail|chrome|edge|excel|word|notepad|powerpoint|google (docs|sheets|calendar))\b|\b(kholo|khol do|karo|bhejo|likho)$/;
export const notPlan = (t: string): boolean => ASK_BRAIN.test(t);
