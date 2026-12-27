/**
 * The other way to pick, without any model and in no time: every word of the sentence is a thing (sound, page, tab …), a direction (up, next, left …), or a word that says nothing (please, zara, thing).
 * What is left, in any order, must be exactly the things and directions of one command. One word that is not known, and nothing is picked: the grammar's own rule, that every word must be explained, with the order left free.
 */
import { clean, sim } from '../fastlane/text.ts';

const say = (s: string): string[] => s.split(' ');
const WORDS: Record<string, string[]> = {
  '': say('a an the this that these my me i you we it its is are to of for on in at and please just can could would will want need let lets get give take make put go bring move keep do little bit more some again now then right-now thing one zara thoda thodi thode zyada si sa se ko ka ki ke mein me par pe na yaar bhai kar karo kardo karke kare de do dena dedo dikha dikhao dikhana wala wali wale ye yeh is iss isko mujhe mera meri le lo leke aur ek ekdum jao chalo chal ja abhi hai kuch laga lagao lagana very really way notch tiny while second minute moment please show'),
  SOUND: say('volume volumes sound sounds audio awaaz awaz aawaz awaj speaker speakers'), SONG: say('song songs music track tune gaana gana gaane gane sangeet'), VIDEO: say('video videos movie film clip scene'), PAGE: say('page pages site website'), TEXT: say('text letters letter font writing words'), TAB: say('tab tabs'), WIN: say('window windows'), SCREEN: say('screen display'), LIGHT: say('brightness light roshni ujala'), DESK: say('desktop'),
  UP: say('up upar uppar higher increase raise badha badhao badhana badhado above'), DOWN: say('down neeche niche lower decrease reduce kam below ghatao ghata further'), LOUD: say('loud louder tez'), QUIET: say('quiet quieter softer dheere dheeme dheemi dhire'), BIG: say('big bigger large larger bada badi enlarge'), SMALL: say('small smaller chhota chota chhoti choti shrink'), BRIGHT: say('bright brighter'), DARK: say('dark darker dim dimmer'),
  FULL: say('full whole entire poora poori pura puri fullscreen maximum max'), NEXT: say('next agla agli agle another dusra dusri skip change'), PREV: say('previous pichla pichli pichhla pichhli pichhle pichle before pehle'), BACK: say('back wapas phir dobara'), LEFT: say('left baayi baaye bayi baye'), RIGHT: say('right daayi daaye dayi daye'), HALF: say('half side taraf'),
  NEW: say('new naya nayi nai fresh empty'), OPEN: say('open khol kholo kholna kholdo'), CLOSED: say('closed'), STOP: say('pause stop hold rok roko ruko freeze'), START: say('play resume start continue shuru chalu chala chalao bajao baja'), MUTE: say('mute silent silence chup'), UNMUTE: say('unmute'), AHEAD: say('ahead forward aage'), BEHIND: say('rewind peeche piche pichhe'), TOP: say('top beginning'), END: say('bottom end aakhri last'), NORMAL: say('normal usual'), HIDE: say('hide minimize minimise'), ZOOM: say('zoom'), SCROLL: say('scroll'), OUT: say('out'), IN: [],
};
const RULES: Record<string, string> = {
  'vol.up': 'SOUND+UP SOUND+LOUD LOUD SOUND+BIG', 'vol.down': 'SOUND+DOWN SOUND+QUIET QUIET SONG+QUIET SONG+DOWN SOUND+SMALL', 'vol.max': 'SOUND+FULL SOUND+FULL+UP', 'vol.mute': 'MUTE SOUND+STOP SOUND+MUTE', 'vol.unmute': 'UNMUTE SOUND+BACK SOUND+START SOUND+BACK+START',
  'media.pause': 'SONG+STOP VIDEO+STOP', 'media.play': 'SONG+START SONG+BACK+START VIDEO+START', 'media.next': 'SONG+NEXT NEXT+SONG+START', 'media.prev': 'SONG+PREV SONG+PREV+BACK SONG+BACK',
  'player.full': 'VIDEO+FULL VIDEO+FULL+SCREEN FULL+SCREEN', 'player.window': 'FULL+SCREEN+OUT FULL+SCREEN+BACK FULL+SCREEN+NORMAL FULL+SCREEN+BACK+NORMAL VIDEO+SMALL VIDEO+NORMAL VIDEO+SMALL+BACK VIDEO+BACK+NORMAL VIDEO+SMALL+BACK+NORMAL', 'player.ahead': 'VIDEO+AHEAD AHEAD', 'player.back': 'VIDEO+BEHIND BEHIND VIDEO+BACK', 'player.start': 'VIDEO+START+TOP VIDEO+BACK+START VIDEO+START+TOP+BACK',
  'scroll.down': 'PAGE+DOWN DOWN SCROLL+DOWN SCROLL+DOWN+PAGE', 'scroll.up': 'PAGE+UP UP SCROLL+UP SCROLL+UP+PAGE', 'scroll.top': 'PAGE+TOP TOP PAGE+TOP+BACK TOP+UP PAGE+TOP+UP', 'scroll.bottom': 'PAGE+END END+DOWN PAGE+END+DOWN SCROLL+END',
  'page.back': 'PAGE+PREV PAGE+BACK PAGE+PREV+BACK', 'zoom.in': 'TEXT+BIG PAGE+BIG TEXT+PAGE+BIG ZOOM+BIG ZOOM+UP TEXT+ZOOM+BIG', 'zoom.out': 'TEXT+SMALL PAGE+SMALL TEXT+PAGE+SMALL ZOOM+SMALL ZOOM+DOWN', 'zoom.reset': 'PAGE+NORMAL ZOOM+NORMAL PAGE+NORMAL+BACK TEXT+NORMAL ZOOM+NORMAL+BACK',
  'tab.new': 'TAB+NEW TAB+NEW+OPEN TAB+OPEN', 'tab.next': 'TAB+NEXT TAB+AHEAD TAB+RIGHT', 'tab.prev': 'TAB+PREV TAB+LEFT TAB+BACK TAB+PREV+BACK', 'tab.reopen': 'TAB+CLOSED TAB+CLOSED+BACK TAB+CLOSED+OPEN TAB+CLOSED+BACK+OPEN',
  'win.min': 'WIN+HIDE WIN+SMALL WIN+DOWN', 'win.max': 'WIN+FULL WIN+BIG WIN+FULL+BIG WIN+FULL+SCREEN WIN+BIG+SCREEN', 'win.left': 'WIN+LEFT WIN+LEFT+HALF WIN+LEFT+HALF+SCREEN WIN+LEFT+SCREEN', 'win.right': 'WIN+RIGHT WIN+RIGHT+HALF WIN+RIGHT+HALF+SCREEN WIN+RIGHT+SCREEN', 'win.desktop': 'DESK DESK+BACK', 'win.other': 'WIN+PREV WIN+PREV+BACK WIN+NEXT WIN+BACK',
  'bright.up': 'LIGHT+UP LIGHT+BRIGHT SCREEN+BRIGHT SCREEN+LIGHT+UP LIGHT+BIG', 'bright.down': 'LIGHT+DOWN SCREEN+DARK LIGHT+DARK SCREEN+LIGHT+DOWN LIGHT+SMALL',
};
const OF = new Map(Object.entries(WORDS).flatMap(([k, w]) => w.map((x) => [x, k] as const))), LONG = [...OF.keys()].filter((w) => w.length >= 5), key = (s: string[]): string => [...new Set(s)].filter(Boolean).sort().join('+'), RULE = new Map(Object.entries(RULES).flatMap(([id, l]) => l.split(' ').map((r) => [key(r.split('+')), id] as const)));
/** A longer word one letter off counts as the word it is near to; two that are equally near count as none. */
const concept = (w: string): string | undefined => { const k = OF.get(w); if (k !== undefined || w.length < 5) return k; const near = LONG.filter((x) => sim(x, w) >= 0.8), of = new Set(near.map((x) => OF.get(x)!)); return of.size === 1 ? [...of][0] : undefined; };
/** The one command these words stand for, or nothing. */
export function byWords(said: string): string | undefined { const w = clean(said).split(' '); if (w.length > 14) return undefined; const all = w.map(concept); return all.some((x) => x === undefined) ? undefined : RULE.get(key(all as string[])); }

/** What a person puts around the name of a button. */
const AROUND = new Set(say('click press tap select choose hit push dabao daba dabana do karo kar click on the a an that this which where who me show to of for in is it i my at one ones thing thingy button link tab icon menu option box field arrow wala wali wale pe par ko ka ki ke se wo woh jo please zara na blue red green yellow grey gray black white orange little big small up go with and khol kholo kholna dikhao dikha page here yaha yahan'));
/** Everyday Hindi words for what stands on buttons in English. */
const HINDI: Record<string, string> = { naya: 'new', nayi: 'new', agla: 'next', agli: 'next', agle: 'next', pichla: 'previous', pichli: 'previous', pichle: 'previous', wapas: 'back', photo: 'picture', tasveer: 'picture', madad: 'help', khojo: 'search', dhundo: 'search', awaaz: 'sound', gaana: 'song', naam: 'name', bhasha: 'language', hatao: 'remove', bhejo: 'send', bhejne: 'send', band: 'close' };
/** What people call the usual pictures on buttons, and the words such a button carries. Only general ones, not of one site. */
const PICTURES: [said: RegExp, name: RegExp][] = [
  [/\b(gear|cog|cogwheel)\b/, /\b(settings|options|preferences)\b/], [/\b(mic|microphone|bolne)\b/, /\b(voice|microphone|dictate)\b/], [/\bfunnel\b/, /\bfilters?\b/], [/\b(magnifier|magnifying|lens)\b/, /^search\b/], [/\b(hamburger|three lines|teen line)\b/, /\b(menu|guide|navigation)\b/],
  [/\b(nine|9) dots\b/, /\bapps\b/], [/\b(three|3|teen) dots\b/, /\b(more( actions| options)?|action menu|menu)\b/], [/\b(thumbs? up|angutha upar|anguthe upar)\b/, /^i?\s?like\b/], [/\b(thumbs? down|angutha neeche|anguthe neeche)\b/, /^dislike\b/], [/\bbell\b/, /\b(notifications?|alerts?)\b/],
  [/\bheart\b/, /^(like|love|unlike|favou?rites?)$/], [/\b(pencil|pen)\b/, /\b(edit|draw|rename)\b/], [/\b(house|ghar)\b/, /^home\b/], [/\b(c c|cc|captions?|subtitles?)\b/, /\b(subtitles|captions?)\b/], [/\bfloppy\b/, /^save\b/], [/\bprinter\b/, /^print\b/], [/\b(paper ?clip|clip)\b/, /\battach\w*/],
  [/\bplus\b/, /^(zoom in|plus|new|add|create)\b/], [/\bminus\b/, /^(zoom out|minus)\b/], [/\b(car|gaadi)\b/, /^driv(e|ing)\b/], [/\b(bike|bicycle|cycle)\b/, /^cycling\b|^bicycling\b/], [/\b(on foot|paidal|walk)\b/, /^walk(ing)?\b/], [/\b(plane|flight)\b/, /^flights?\b/], [/\b(bus|train)\b/, /^(public )?transi?t\b/],
  [/\b(moon|dark|night)\b/, /^dark\b/], [/\b(sun|bright|day)\b/, /^light\b/],
];
/** The one button whose picture was named, or nothing. The rest of the sentence must be small words, so "the picture of my car" is not the car button. */
function byPicture(t: string, names: string[]): number | undefined {
  for (const [said, name] of PICTURES) { const rest = t.replace(said, ' '); if (rest === t || rest.split(' ').filter((x) => x && !AROUND.has(x) && !/^(icon|picture|sign|symbol|map|mode|look|at|top|bottom|left|right|upar|neeche)$/.test(x)).length) continue; const fit = names.flatMap((n, i) => (name.test(clean(n)) ? [i] : [])); if (fit.length === 1) return fit[0]; } return undefined;
}
/** The one control whose name holds every word that says something, each heard nearly right. Two such controls, or no word that says something: nothing. Where in the list; `many` when more than one fits. */
export function buttonByWords(said: string, names: string[]): number | 'many' | undefined {
  const w = clean(said).split(' ').filter((x) => !AROUND.has(x)).map((x) => HINDI[x] ?? x); if (!w.length || w.length > 6 || w.join('').length < 3) return undefined;
  const fit = names.flatMap((n, i) => { const p = clean(n).split(/[^\p{L}\p{N}]+/u).filter(Boolean); return w.every((x) => p.some((y) => x === y || (Math.min(x.length, y.length) >= 4 && (sim(x, y) >= 0.75 || (x.length >= 5 && y.startsWith(x)))))) ? [i] : []; }); return fit.length === 1 ? fit[0] : fit.length ? 'many' : byPicture(clean(said), names);
}
