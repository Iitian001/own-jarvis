/**
 * "Download 3 pictures of a burning sky", "doomsday ki 3 photo download karo": understood without a model.
 * A sentence that is not fully understood goes on to the thinking part. The owner's words become search words, nothing else.
 */
import { command } from '../fastlane/text.ts';

export type Want = { about: string; pictures: number; videos: number; shape?: 'wide' | 'tall'; /** sources the owner does not want this time */ without?: ('NASA' | 'Wikimedia Commons')[] };
export type Wish = ({ do: 'get'; open: boolean } & Want) | { do: 'more'; count: number } | { do: 'url'; url: string; open: boolean } | { do: 'forbidden'; site: string } | { do: 'open'; what: 'folder' | 'files' };
export const MOST = { pictures: 10, videos: 3 };

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, few: 3, some: 3, several: 4, ek: 1, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, kuch: 3, kuchh: 3, thode: 3, thodi: 3, एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, कुछ: 3 };
const PIC = 'pictures?|pics?|photos?|photographs?|images?|wallpapers?|backgrounds?|tasveer(?:en|ein)?|tasvir(?:en|ein)?|फोटो|फ़ोटो|तस्वीर(?:ें)?|इमेज', VID = 'videos?|clips?|vids?|वीडियो', COUNT = `\\d{1,3}|${Object.keys(NUM).join('|')}|do`;
const NOUN = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PIC}|${VID})(?![\\p{L}\\p{N}])`, 'gu'), isVideo = (w: string): boolean => new RegExp(`^(?:${VID})$`, 'u').test(w);
const HINDI = '(?:download|डाउनलोड)(?: (?:karo|kar do|kardo|karke do|karke dedo|kar dijiye|kar dena|krdo|kr do|kar|karna|करो|कर दो|कर दीजिए))?';
/** Words that say how, not what. */
const EMPTY = /(?<![\p{L}\p{N}])(?:random|any|some|kuch|koi|bhi|nice|good|best|great|cool|beautiful|free|hd|4k|uhd|high (?:quality|resolution)|new|different|related|inspired|themed?|style|kind of|type of|sort of|the same|same|acchi|achhi|badhiya|like|things?|stuff|se judi|se related|jaisi|jaise|wali|wale)(?![\p{L}\p{N}])/gu;
/** This is about something the owner has, or somebody said, so a free picture from the internet would be the wrong thing. */
const OWN = /(?<![\p{L}])(?:my|mine|this|that|these|those|it|them|him|her|his|whatsapp|gmail|e-?mails?|drive|phone|mobile|camera|attachments?|chat|messages?|page|website|tab|usne|uski|uska|unki|meri|mera|mere|isko|yeh|ye|woh|app|software|driver|update)(?![\p{L}])/u;

/** Sites that forbid downloading. A plain no is better than a trick. */
const CLOSED: [RegExp, string, RegExp][] = [
  [/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com)$/, 'YouTube', /\b(?:youtube|you tube|yt)\b/], [/(^|\.)(instagram\.com|cdninstagram\.com)$/, 'Instagram', /\b(?:instagram|insta)\b/], [/(^|\.)(facebook\.com|fb\.watch|fbcdn\.net|fb\.com)$/, 'Facebook', /\bfacebook\b/], [/(^|\.)(tiktok\.com|tiktokcdn\.com)$/, 'TikTok', /\btiktok\b/],
  [/(^|\.)(x\.com|twitter\.com|twimg\.com|t\.co)$/, 'X', /\btwitter\b/], [/(^|\.)(vimeo\.com|vimeocdn\.com)$/, 'Vimeo', /\bvimeo\b/], [/(^|\.)(dailymotion\.com|dmcdn\.net)$/, 'Dailymotion', /\bdailymotion\b/], [/(^|\.)(netflix\.com|nflxvideo\.net)$/, 'Netflix', /\bnetflix\b/], [/(^|\.)(primevideo\.com)$/, 'Prime Video', /\bprime video\b/],
  [/(^|\.)(hotstar\.com|jiohotstar\.com|jiocinema\.com)$/, 'Hotstar', /\b(?:jio ?)?hotstar\b|\bjio ?cinema\b/], [/(^|\.)(spotify\.com|scdn\.co)$/, 'Spotify', /\bspotify\b/], [/(^|\.)(pinterest\.[a-z.]+|pinimg\.com)$/, 'Pinterest', /\bpinterest\b/], [/(^|\.)(twitch\.tv|ttvnw\.net)$/, 'Twitch', /\btwitch\b/], [/(^|\.)(gettyimages\.[a-z.]+|shutterstock\.com|istockphoto\.com|stock\.adobe\.com)$/, 'That picture shop', /\b(?:getty|shutterstock|istock)\b/],
];
export const closedSite = (host: string): string | undefined => CLOSED.find(([h]) => h.test(host.toLowerCase().replace(/\.$/, '')))?.[1];
export const closedSay = (site: string): string => `${site} does not allow downloading, so I do not do it. I can look for free pictures or videos of the same thing: say for example "download a video of a thunderstorm".`;

/** The end of the world as a mood of our own: sky, fire, storm, ruins. Never searched under that word, because then films and games come. */
export const DOOM = /(?<![\p{L}])(?:dooms? ?day|doom|apocalyp\p{L}*|post-?apocalyp\p{L}*|armageddon|end ?times|end of (?:the |our )?(?:world|earth|days)|world(?:s)? end(?:ing)?|judge?ment day|qayamat|kayamat|pralaya?|mahapralay|duniya k[aei] (?:ant|end|khatma)|दुनिया क[ाेी] अंत|प्रलय|कयामत|क़यामत|डूम्सडे)(?![\p{L}])/u;
export const FILM = /(?<![\p{L}])(?:films?|movies?|avengers|marvel|mcu|dc|trailer|teaser|scenes?|poster|game)(?![\p{L}])/u;
const HINGLISH: [RegExp, string][] = [[/jalt[aei] h?u?[aei]? ?(?:aasman|asman|aasmaan)|jalt[aei] (?:aasman|asman|aasmaan)/g, 'burning sky'], [/\b(?:aasman|asman|aasmaan)\b/g, 'sky'], [/\b(?:toofan|tufan|tufaan|aandhi)\b/g, 'storm'], [/\bbijli\b/g, 'lightning'], [/\b(?:baarish|barish)\b/g, 'rain'], [/\b(?:pahad|pahaad|pahado)\b/g, 'mountains'], [/\b(?:samundar|samudra)\b/g, 'ocean'], [/\b(?:suraj|surya)\b/g, 'sun'], [/\b(?:chaand|chand)\b/g, 'moon'], [/\b(?:sitare|taare)\b/g, 'stars'], [/\baag\b/g, 'fire'], [/\bbarf\b/g, 'snow'], [/\bjwalamukhi\b/g, 'volcano'], [/\b(?:ulka|ulkapind)\b/g, 'meteor'], [/\bphool\b/g, 'flowers'], [/\b(?:kutta|kutte)\b/g, 'dog'], [/\bbilli\b/g, 'cat'], [/\bsher\b/g, 'lion'], [/\b(?:jangal|jungle)\b/g, 'jungle'], [/\b(?:nadi)\b/g, 'river'], [/\b(?:gaon)\b/g, 'village'], [/जलत[ाेी] (?:हुआ |हुए |हुई )?आसमान/g, 'burning sky'], [/आसमान/g, 'sky'], [/तू[फ]़?ान/g, 'storm'], [/बिजली/g, 'lightning'], [/ज्वालामुखी/g, 'volcano'], [/उल्का(?:पिंड)?/g, 'meteor']];
export const english = (s: string): string => HINGLISH.reduce((t, [r, w]) => t.replace(r, w), s);

const SEE = '(?:open|show|play)(?: me)?(?: them| it| those| the (?:files|pictures|photos|images|videos?|results?))?(?: to me)?', TAIL_SEE = new RegExp(`(?: and(?: then)?|,)? ${SEE}$| (?:aur|phir)(?: unhe| use| mujhe)? (?:kholo|khol do|open karo|open kar do|dikhao|dikha do)$`, 'u');
const FROM = /(?:^| )(?:from|on|off|via|through) (?:the )?(?:internet|web|net|google|online|world wide web)(?= |$)|(?:^| )(?:internet|net|google|web) (?:se|par se)(?= |$)|(?:^| )online(?= |$)|(?:^| )(?:mere liye|mujhe|for me)(?= |$)/gu;
/** A second order behind "and", "then" or a comma: "... and open Spotify", "... aur volume 30 karo". Then the sentence is about more than a download, and nothing of it may be lost. */
const ORDER = /(?:[,;]\s*|[.!]\s+|(?<![\p{L}\p{N}])(?:and|then|also|aur|phir|fir)\s+)(?=(?:(?:and|then|also|please|aur|phir|fir)\s+)*(?:open|start|launch|run|close|quit|exit|play|pause|resume|mute|unmute|set|turn|switch|make|create|draw|design|paint|build|write|type|send|e-?mail|mail|message|whatsapp|text|share|post|tweet|call|remind|tell|say|ask|search|google|look|find|go|put|keep|save|move|copy|paste|delete|remove|rename|print|upload|use|add|lock|take|show|see|check|read|edit|increase|decrease|raise|lower|minimi[sz]e|maximi[sz]e|restart|shut)(?![\p{L}\p{N}]))/giu;
const HINDI_ORDER = /(?<![\p{L}])(?:kholo|khol do|chalao|chala do|chalu karo|band karo|band kar do|bajao|baja do|bhejo|bhej do|banao|bana do|likho|likh do|lagao|laga do|yaad dilao|खोलो|खोल दो|चलाओ|बजाओ|भेजो|बनाओ|लिखो|बंद करो)(?![\p{L}])/u;
const FOLDER = '(?:save|keep|put) (?:them|it|those)?(?: all)? ?(?:in|into|to) (?:my |the )?(?:pictures?|videos?|photos?|images?) folder', DONE = new RegExp(`^(?:(?:and|then|also|please|aur|phir|fir) )*(?:${FOLDER}|(?:${FOLDER} (?:and |then )+)?${SEE})$`, 'u');
const another = (raw: string): boolean => { const l = raw.normalize('NFKC'); return [...l.matchAll(ORDER)].some((m) => !DONE.test(command(l.slice(m.index).replace(/^[\s,;.!]+/, '')))); };
/** The name of a site says where from only after "from" or "on", before "se", or right before the thing: "from YouTube", "YouTube se", "a YouTube video". */
const source = (s: string, w: RegExp): boolean => new RegExp(`(?:^| )(?:from|on|off|via|through) (?:the |my )?(?:${w.source})|(?:${w.source}) (?:se|par|pe|ka|ki|ke|(?:${PIC}|${VID}|songs?|music|reels?|shorts?|movies?|films?|gaan[ae]))(?= |$)`, 'u').test(s);
const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** One part of the sentence with exactly one noun: how many, of what. */
function part(s: string): { n: number; video: boolean; about: string; shape?: 'wide' } | undefined {
  const m = [...s.matchAll(NOUN)]; if (m.length !== 1) return undefined; const w = m[0]![0], before = tidy(s.slice(0, m[0]!.index)), after = tidy(s.slice(m[0]!.index + w.length));
  let left = before.split(' ').filter(Boolean), n: number | undefined; const num = (x: string | undefined): number | undefined => (x === undefined ? undefined : /^\d{1,3}$/.test(x) ? Number(x) : x === 'do' ? 2 : NUM[x]);
  if (left[0] === 'a' && num(left[1]) && left[1] !== 'a') left = left.slice(1); // "a few", "a couple"
  if (num(left[0]) !== undefined) { n = num(left[0]); left = left.slice(1); if (left[0] === 'of' || left[0] === 'more') left = left.slice(1); } else if (num(left.at(-1)) !== undefined) { n = num(left.at(-1)); left = left.slice(0, -1); } // "doomsday ki 3 photo"
  if (left.some((x) => /^\d+$/.test(x)) && n === undefined) return undefined;
  const plural = /(?:s|en|ein|ें)$/u.test(w), a = tidy(left.join(' ').replace(/(?: |^)(?:ki|ke|ka|की|के|का|wali|wale|se)$/u, '')), b = tidy(after.replace(/^(?:of|about|with|from|for|on|showing|related to|inspired (?:by|from)|based on|in the style of|like)(?: |$)/u, '').replace(/ (?:ki|ke|ka|की|के|का)$/u, ''));
  if (after && b === after && !/ (?:ki|ke|ka)$/.test(after) && !a) return undefined; // "video editor": the noun belongs to another word
  if (after && b === after && a && !/^(?:hd|4k)$/.test(after)) return undefined;
  return { n: n ?? (plural ? (isVideo(w) ? 2 : 3) : 1), video: isVideo(w), about: tidy(`${a} ${b}`), ...(/^(?:wallpaper|background)/.test(w) ? { shape: 'wide' as const } : {}) };
}
export const topic = (s: string): string => tidy(tidy(english(s).replace(EMPTY, ' ')).replace(/ type$/, '').replace(/(?<![\p{L}])(?:inspired|related|based)(?: (?:by|from|to|on))?(?![\p{L}])/gu, ' ').replace(/^(?:(?:a|an|the|of|about|by|from|to|with|on|for)(?: |$))+/u, '').replace(/(?: (?:a|an|the|of|about|by|from|to|with|on|for|ki|ke|ka))+$/u, ''));

const ADDRESS = /\bhttps?:\/\/[^\s<>"'`]+|(?<![\w@./-])(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,24}\/[^\s<>"'`]+/i;
/** What may stand around an address. With any other word ("do not download ...", "... and mail it to Priya") the sentence is about more than this, and goes on. */
const PLAIN = new RegExp(`^(?:(?:(?:i want|i would like|id like) (?:you )?to|download|डाउनलोड|save|get|me|this|that|the|a|an|it|one|direct|file|link|address|url|from|at|here|is|iss|se|ko|ye|yeh|isko|ise|wala|wali|karo|kar|do|kardo|karke|dedo|dijiye|dena|krdo|करो|कर|दो|इसे|यह|${PIC}|${VID}|["'“”()<>\\[\\]:-]+)(?: |$))+(?:(?:and|aur|then|phir)(?: then)? (?:(?:open|show|play)(?: me)?(?: it| that)?|(?:use |ise )?(?:kholo|khol do|dikhao|dikha do)))?$`, 'u');
/** Later, or again and again: a plan for the thinking part. */
const LATER = /(?<![\p{L}])(?:tomorrow|tonight|today|later|every|daily|weekly|kal|aaj|roz|at \d|after \d|in \d+ (?:min|hour|day)\p{L}*)(?![\p{L}])/u;
/** "... but not from NASA or Wikipedia", "nasa aur wikipedia se nahi". */
const LIB = '(?:nasa|wikipedia|wikimedia(?: commons)?|wiki)', NOT_FROM = new RegExp(`(?: but| lekin)?,? (?:not (?:from|on|off)|without|except(?: from)?) (${LIB}(?:(?:,| or| and| nor| aur| ya)+ (?:from )?${LIB})?)(?= |$)| (?:lekin )?(${LIB}(?: (?:aur|ya|and|or) ${LIB})?) (?:se )?(?:nahi|nahin|mat)(?= |$)`);
const ON_PAGE = /^(?:first|second|third|fourth|fifth|sixth|last|this|that|these|those|here|same|current|left|right|big|main|top|bottom|middle|\d(?:st|nd|rd|th)|pehl[aie]|pahl[aie]|dusr[aie]|doosr[aie]|teesr[aie]|tisr[aie]|akhri|aakhri|yeh|ye|woh|wo|is|us|yahan|wali|wala)(?: (?:one|on|here|this|that|page|the|screen|wali|wala|left|right))*$/;
export function hear(raw: string): Wish | undefined {
  let t = command(raw); if (!t || t.length > 2300) return undefined; const no = NOT_FROM.exec(t), bad = no?.[1] ?? no?.[2]; if (no) t = tidy(t.replace(no[0], ' ')); const without: Want['without'] = [...(/nasa/.test(bad ?? '') ? ['NASA' as const] : []), ...(/wiki/.test(bad ?? '') ? ['Wikimedia Commons' as const] : [])]; const asks = /(?:^|[^\p{L}])(?:download|डाउनलोड)(?![\p{L}])/u.test(t);
  const at = asks ? ADDRESS.exec(raw)?.[0]?.replace(/[.,;:!?)\]}>]+$/, '') : undefined; if (at) { const rest = command(raw.replace(at, ' ')); if (!PLAIN.test(rest)) return undefined; return { do: 'url', url: /^https?:/i.test(at) ? at : `https://${at}`, open: / (?:and|aur|then) .*(?:open|show|play|kholo|khol do|dikhao|dikha do)/.test(` ${rest}`) }; }
  if (t.length > 200) return undefined;
  if (new RegExp(`^${SEE.replace('open|show', 'open|show|see|view|play')}$|^(?:unhe |use |mujhe )?(?:kholo|khol do|dikhao|dikha do)$`, 'u').test(t) && !/^(?:open|show|see|view|play|show me)$/.test(t)) return { do: 'open', what: 'files' };
  if (/^(?:open|show(?: me)?) (?:the |my )?(?:last|latest|newest) download$|^(?:last|aakhri) download (?:kholo|dikhao)$/.test(t)) return { do: 'open', what: 'files' }; // right after one of mine; otherwise the browser's last one is meant
  if (/^(?:open|show)(?: me)? (?:the |my )?(?:downloads?|download(?:ed)? (?:pictures?|photos?|images?|videos?)|pictures?|jarvis)? ?folder$|^(?:folder|woh folder) (?:kholo|dikhao)$/.test(t) && !/downloads folder|pictures folder/.test(t)) return { do: 'open', what: 'folder' };
  let s = '';
  const front = /^(?:(?:i want|i would like|id like) (?:you )?to |go (?:and |ahead and )?|try (?:jarvis )?to |find and |search (?:for )?and |look for and )?(?:download|get me|fetch(?: me)?|bring me) (.+)$/u.exec(t), back = new RegExp(`^(.+?)(?: ko)? ${HINDI}((?: (?:aur|phir) .*)?)$`, 'u').exec(t);
  if (front) s = front[1]!; else if (back) { if (back[2] && !TAIL_SEE.test(back[2])) return undefined; s = back[1]!; } else return undefined;
  if (another(raw) || HINDI_ORDER.test(s.replace(TAIL_SEE, ''))) return undefined;
  const open = TAIL_SEE.test(front ? s : t); s = tidy(s.replace(front ? TAIL_SEE : /$^/, '').replace(/^me /, ''));
  if (!asks && !/ of | about /.test(s)) return undefined; // "get me ..." alone is too little
  const shut = asks ? CLOSED.find(([, , w]) => source(s, w)) : undefined; if (shut) return { do: 'forbidden', site: shut[1] };
  s = tidy(s.replace(FROM, ' ').replace(/^(?:(?:few|some|a few|kuch) )?(?:things?|stuff)(?: like)? /, ''));
  // "in hd", "into my pictures folder": that is what happens anyway. Two nouns without "and" between them, as in "images, videos": the comma is gone by now.
  s = tidy(s.replace(/(?: and (?:save|keep|put) (?:them|it))? (?:in|into|to) (?:my |the )?(?:pictures?|videos?|photos?|images?) folder$/, '').replace(/ in (?:full )?(?:hd|4k|(?:high|good|best) (?:quality|resolution))$/, '')).replace(new RegExp(`(?<=(?:^| )(?:${PIC}|${VID})) (?=(?:any |(?:${PIC}|${VID})(?: |$)))`, 'gu'), ' , ');
  const more = new RegExp(`^(?:me )?(?:(?:aur )?(${COUNT})(?: aur| more)|(${COUNT}) more|some more|more|aur)(?: (?:of (?:them|those)|${PIC}))?$`, 'u').exec(s) ?? new RegExp(`^aur (${COUNT})(?: (?:${PIC}))?$`, 'u').exec(s); if (more) { const w = more[1] ?? more[2]; return { do: 'more', count: w === undefined ? 3 : /^\d/.test(w) ? Number(w) : w === 'do' ? 2 : NUM[w]! }; }
  if (![...s.matchAll(NOUN)].length || OWN.test(s) || LATER.test(s)) return undefined;
  // "some doomsday pictures and a video of ruins": cut at "and", but words without a noun belong to the part before: "pictures of fire and ice".
  const parts: string[] = []; for (const x of s.split(/ (?:and|or|aur|ya|plus|&|और|,) /u)) { if (parts.length && ![...x.matchAll(NOUN)].length) parts[parts.length - 1] += ` and ${x}`; else parts.push(x); }
  let shape: 'wide' | 'tall' | undefined; if (/(?<![\p{L}])(?:vertical|portrait|tall)(?![\p{L}])/u.test(s)) shape = 'tall'; else if (/(?<![\p{L}])(?:landscape shape|horizontal|wide)(?![\p{L}])/u.test(s)) shape = 'wide';
  let pictures = 0, videos = 0, told = false; /* "images and video, any random video or image of ...": said twice, counted once */ const abouts = new Set<string>(); for (const [i, x] of parts.entries()) { const again: boolean = i > 0 && !abouts.size && (told ||= x.startsWith('any ')), p = part(shape ? tidy(x.replace(/(?<![\p{L}])(?:vertical|portrait|tall|landscape shape|horizontal|wide)(?![\p{L}])/gu, ' ')) : x); if (!p) return undefined; if (again) { /* counted before */ } else if (p.video) videos += p.n; else pictures += p.n; shape ??= p.shape; const a = topic(p.about); if (a) abouts.add(a); }
  if (abouts.size !== 1) return undefined; const about = [...abouts][0]!; if (ON_PAGE.test(about)) return undefined; /* "the second picture" is one on the page in front */ if (about.length < 3 || about.split(' ').length > 8 || pictures + videos < 1) return undefined; return { do: 'get', about, pictures, videos, open, ...(without.length ? { without } : {}), ...(shape ? { shape } : {}) };
}
