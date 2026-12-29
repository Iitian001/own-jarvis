/** "Cut the first 5 seconds of my latest video": simple orders understood without a model, in English and simple Hinglish. Every piece of the sentence has to be clear; anything else is left to the model. */
import { clean } from '../fastlane/text.ts';
import { clock } from './sheet.ts';

export type Wish = {
  /** which video: words of its name or a path; 'latest'; 'it' for the one of this chat; a number for "my last three videos" */ which: string | number;
  head?: number; tail?: number; /** only this stretch stays */ keep?: [number, number]; /** this stretch goes */ drop?: [number, number];
  shape?: 'tall' | 'square' | 'wide'; small?: true; silence?: true; speed?: number; mute?: true; join?: true; title?: { text: string; at: 'start' | 'end' };
};
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4, five: 5, paanch: 5, panch: 5, six: 6, seven: 7, saat: 7, eight: 8, nine: 9, ten: 10, das: 10, fifteen: 15, twenty: 20, bees: 20, thirty: 30, 'half a': 0.5 };
const N = String.raw`(\d+(?:\.\d+)?|half a|${Object.keys(NUM).filter((x) => x !== 'half a').join('|')})`, SEC = String.raw`(?:seconds?|secs?|sec|s)`, MIN = String.raw`(?:minutes?|mins?|min)`;
/** "0:10", "1:02:03", "90 seconds", "2 minutes", "12" (seconds). */
const T = String.raw`((?:\d+:)?\d{1,2}:\d{2}(?:\.\d+)?|(?:second |minute )?\d+(?:\.\d+)?(?: ?(?:${SEC}|${MIN}))?)`;
const num = (s: string): number => NUM[s] ?? Number(s);
function time(s: string): number { if (s.includes(':')) return s.split(':').reduce((a, x) => a * 60 + Number(x), 0); const v = Number.parseFloat(s.replace(/^\D+/, '')); return /^minute|m(?:in\w*)?$/.test(s) ? v * 60 : v; }
const VIDEO = String.raw`(?:videos?|recordings?|clips?|films?|reels?|movies?)`, CUT = String.raw`(?:cut(?: off| out| away)?|remove|trim(?: off)?|delete|take(?: out| off| away)?|drop|chop(?: off)?)`;
/** A place on the screen, or how a video there looks or is doing, is never the name of a file: "mute the left video" means what is playing there. */
const PLACE = /\b(?:left|right|top|bottom|upper|lower|middle|cent(?:er|re)|big(?:ger|gest)?|small(?:er|est)?|large(?:r|st)?|little|tiny|playing|paused|running|current(?:ly)?|open|this|that|these|those|one|other|full ?screen|(?:back|fore)ground|front|back|behind|corner|side|half|window|tab|screen|baa?ye?in?|baa?ya[an]?|daa?ye?in?|daa?ya[an]?|[uo]o?par|nee?che|bee?ch|peeche|piche|aage|saamne|samne|bad[aei]|ch?hot[aei]|chal|chalu|ruk[aei]|ruki|band|ye|yeh|wo|woh|is|us|dusr[aei]|doosr[aei]|wal[aei]|waal[aei])\b|बा[एय]|दा[एय]|ऊपर|नीचे|बीच|पीछे|बड़|छोट|वाल|चल/u;
/** "my latest video", "the rocket video", "the video called rocket", "rocket.mp4", "it". */
function which(s: string): string | undefined {
  const t = s.trim().replace(/^(?:of|from|in|on|to|for)\s+/, ''); if (/^(?:it|this|that|this one|that one|isko|usko|ise|use|iska|uska|(?:this|that|the) (?:same )?(?:video|recording|clip|reel))$/.test(t)) return 'it';
  if (new RegExp(`^(?:(?:my|the|meri|mera|mere)\\s+)*(?:latest|newest|last|most recent)\\s+${VIDEO}$`).test(t)) return 'latest';
  const file = /^(?:(?:my|the|video|file)\s+)*(\S.*\.(?:mp4|mkv|mov|webm|avi|wmv))$/.exec(t); if (file) return file[1]!; const called = new RegExp(`^(?:(?:my|the|a)\\s+)*${VIDEO}\\s+(?:called|named)\\s+(.{1,80})$`).exec(t); if (called) return called[1]!;
  const name = new RegExp(`^(?:(?:my|the|meri|mera)\\s+)+(.{2,60})\\s+${VIDEO}$`).exec(t); return name && !/\b(?:youtube|whatsapp|first|second|other|every|all|new|and|music|song)\b|^(?:last|latest)\b/.test(name[1]!) && !PLACE.test(name[1]!) ? name[1]! : undefined;
}
type Rule = [RegExp, (m: RegExpExecArray) => Partial<Wish> | undefined, /** where the words for the video stand */ (m: RegExpExecArray) => string | undefined];
const at = (i: number) => (m: RegExpExecArray): string | undefined => m[i], FOR = String.raw`(?:\s+(?:for|in|to)\s+(?:an?\s+|my\s+)?(?:instagram|insta|reels?|shorts?|youtube shorts?|tiktok|status|stories|story|phones?|whatsapp|facebook|instagram reels?|insta reels?|whatsapp status))?`;
/** "Make it smaller" alone can mean a window or a letter, so there the purpose has to be said. */
const RULES: Rule[] = [
  [new RegExp(`^${CUT}\\s+(?:the\\s+)?(first|last)\\s+${N}\\s*(${SEC}|${MIN})(?:\\s+(.+))?$`), (m) => ({ [m[1] === 'first' ? 'head' : 'tail']: num(m[2]!) * (/^m/.test(m[3]!) ? 60 : 1) }), at(4)],
  [new RegExp(`^(.+?)\\s+(?:ke|ka|ki|se)\\s+(pehle|shuru ke|start ke|aakhri|akhri|last ke|last)\\s+${N}\\s*(${SEC}|${MIN})\\s+(?:kaat do|kat do|kaato|hata do|hatao|cut karo|cut kar do|nikal do)$`), (m) => ({ [/^(?:aa?khri|last)/.test(m[2]!) ? 'tail' : 'head']: num(m[3]!) * (/^m/.test(m[4]!) ? 60 : 1) }), at(1)],
  [new RegExp(`^(?:keep|save)\\s+only\\s+(?:the\\s+(?:part|piece)\\s+)?(?:from\\s+)?${T}\\s+(?:to|until|till|and)\\s+${T}(?:\\s+(.+))?$`), (m) => ({ keep: [time(m[1]!), time(m[2]!)] }), at(3)],
  [new RegExp(`^(?:remove|delete|take out|cut out)\\s+(?:the\\s+(?:part|piece)\\s+)?(?:from\\s+)?${T}\\s+(?:to|until|till)\\s+${T}(?:\\s+(.+))?$`), (m) => ({ drop: [time(m[1]!), time(m[2]!)] }), at(3)],
  [new RegExp(`^(?:make|turn|convert|change)\\s+(.+?)\\s+(?:(?:into|to|in)\\s+)?(?:an?\\s+)?(upright|vertical|portrait|square|wide|horizontal|landscape|9:16|16:9|1:1)(?:\\s+(?:video|format|one))?${FOR}$`), (m) => ({ shape: /square|1:1/.test(m[2]!) ? 'square' : /wide|horiz|land|16:9/.test(m[2]!) ? 'wide' : 'tall' }), at(1)],
  [/^(isko|usko|(?:meri|mera) .+?)(?: ko)? (upright|vertical|square|wide) (?:kar do|karo|bana do|banao)$/, (m) => ({ shape: m[2] === 'square' ? 'square' : m[2] === 'wide' ? 'wide' : 'tall' }), at(1)],
  [/^(?:make|export|save|compress|shrink)\s+(.+?)(?:\s+(?:smaller|small|lighter))?(?:\s+(?:for|to send on|to send in)\s+(?:whatsapp|a message|mail|e-?mail|sending))?$/, (m) => ((/ (?:smaller|small|lighter)\b/.test(m[0]) && (/ (?:for|to send)\b/.test(m[0]) || which(m[1]!) !== 'it')) || /^(?:compress|shrink)/.test(m[0]) || (/^export/.test(m[0]) && /whatsapp$/.test(m[0])) ? { small: true } : undefined), at(1)],
  [new RegExp(`^(?:${CUT})\\s+(?:all\\s+)?(?:the\\s+)?(?:silences?|pauses|quiet parts|silent parts|gaps)(?:\\s+(?:out))?(?:\\s+(?:of|from|in)\\s+(.+))?$`), () => ({ silence: true }), at(1)],
  [/^(?:speed up|speed)\s+(.+?)(?:\s+(?:by|to|up))*\s+(\d+(?:\.\d+)?)\s*(?:x|times)$/, (m) => ({ speed: Number(m[2]) }), at(1)],
  [/^(?:make|play)\s+(.+?)\s+(\d+(?:\.\d+)?|two|three|four)\s*(?:x|times)\s+(faster|slower)$/, (m) => ({ speed: m[3] === 'slower' ? 1 / num(m[2]!) : num(m[2]!) }), at(1)],
  // "Mute" alone, or with "it", is about what is playing now, also right after a video was made. So the file has to be named.
  [/^mute\s+(.+)$/, (m) => (which(m[1]!) === 'latest' || /\.\w{3,4}$|\b(?:called|named)\b/.test(m[1]!) ? { mute: true } : undefined), at(1)],
  [/^(?:take|remove|delete) (?:out )?the (?:sound|audio) (?:out )?(?:of|from)\s+(.+)$/, () => ({ mute: true }), at(1)],
];
/** The text for a title must stay as it was written, so this one reads the sentence itself. */
const TEXT = /^(?:please\s+|jarvis,?\s+|can you\s+|could you\s+)*(?:add|put|write|show)\s+(?:the\s+)?(?:text|title|words|line)\s+["“'‘]?(.{1,120}?)["”'’]?\s+(?:at|in|on|to)\s+the\s+(start|beginning|end)(?:\s+(?:of|in|on)\s+(.+?))?[.!]?$/i;
const POLITE = /^(?:(?:hey|ok|okay|hi|please|jarvis|can you|could you|now|just|then|and|also|bhai|zara)[\s,]+)+|(?:[\s,]+(?:please|now|for me|jarvis|bhai|too|as well))+$/g;
/** `recent`: this chat has a video that Jarvis made or looked at a moment ago, so "it" means something. */
export function hear(text: string, recent: boolean): Wish | undefined {
  const raw = text.normalize('NFKC').replace(/\s+/g, ' ').trim(); if (!raw || raw.length > 300 || /\?$/.test(raw)) return undefined; const done = (w: Partial<Wish>, said: string | undefined): Wish | undefined => { const x = said ?? (recent ? 'it' : undefined); return x === undefined || (x === 'it' && !recent) || !Object.keys(w).length ? undefined : ({ ...w, which: x } as Wish); };
  const t = TEXT.exec(raw); if (t && !/["“”]/.test(t[1]!)) { const w = t[3] ? which(clean(t[3])) : undefined; return t[3] && !w ? undefined : done({ title: { text: t[1]!.trim(), at: /end/i.test(t[2]!) ? 'end' : 'start' } }, w); }
  const all = raw.toLowerCase().replace(/[’']/g, '').replace(/[!;]+|[.,](?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim().replace(POLITE, ''), join = new RegExp(`^(?:join|merge|combine|put together)\\s+(?:my\\s+|the\\s+|these\\s+)*(?:latest|last|newest)\\s+${N}\\s+${VIDEO}(?:\\s+(?:together|into one(?:\\s+video)?))?$`).exec(all); if (join) { const n = num(join[1]!); return Number.isInteger(n) && n >= 2 && n <= 20 ? { which: n, join: true } : undefined; }
  // "Cut the first 5 seconds of my latest video and make it upright": every piece has to be one of the rules, or nothing is done here.
  let out: Partial<Wish> = {}, said: string | undefined; for (const piece of all.split(/\s+(?:and then|then|and|aur|phir)\s+(?=(?:cut|remove|trim|delete|take|drop|chop|keep|make|turn|convert|change|export|compress|shrink|speed|mute|isko|usko)\b)/)) {
    const p = piece.replace(POLITE, ''); let hit: Partial<Wish> | undefined; for (const [re, w, who] of RULES) { const m = re.exec(p); if (!m) continue; const x = w(m); if (!x) continue; const s = who(m)?.trim(), v = s ? which(s) : undefined; if (s && !v) continue; if (v && v !== 'it') { if (said && said !== v) return undefined; said = v; } hit = x; break; }
    if (!hit || Object.keys(hit).some((k) => k in out)) return undefined; out = { ...out, ...hit };
  }
  if (out.keep && (out.drop || out.head || out.tail || out.keep[1] <= out.keep[0])) return undefined; if (out.drop && (out.head || out.tail || out.drop[1] <= out.drop[0])) return undefined; if (out.speed !== undefined && (out.speed < 0.25 || out.speed > 16)) return undefined; return done(out, said);
}
/** "Make a 25 second reel from this recording": somebody has to choose the moments, so a rule cannot do it. */
export const needsThought = (text: string): boolean => { const t = text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().replace(POLITE, ''); return !/\?$|\b(?:calls?|chat|meeting)\b/.test(t) && (/^(?:make|create)\s+(?:me\s+)?an?\s+(?:[\p{L}\d-]+\s+){0,5}(?:reel|slideshow|intro|video)\b/u.test(t) || /^(?:turn|make|edit)\s.{1,60}\sinto an?\s+(?:[\p{L}\d-]+\s+){0,3}(?:reel|short|video)\b/u.test(t) || /^.{0,60}\b(?:reel|intro|video)\s+bana(?:o| do| dena)$/u.test(t)); };
/** The wish as a plan, or a sentence that says why not. `v`: the files that were meant, with their length. */
export function planOf(w: Wish, v: { path: string; seconds: number }[]): Record<string, unknown> | string {
  const one = v[0]!, base = { ...(w.silence ? { silence: 'cut' } : {}), ...(w.speed ? { speed: w.speed } : {}), ...(w.mute ? { volume: 0 } : {}), ...(w.shape || w.join ? { fit: 'whole' } : {}) }, clip = (from: number, to: number) => ({ type: 'video', file: one.path, ...(from ? { from } : {}), ...(to < one.seconds ? { to } : {}), ...base });
  const top = { ...(w.shape ? { shape: w.shape } : {}), ...(w.small ? { quality: 'small', maxMb: one.seconds > 240 ? 100 : 16 } : {}) }; if (w.join) return { ...top, clips: v.map((x) => ({ type: 'video', file: x.path, ...base })), loudness: 'even' };
  const from = w.keep?.[0] ?? w.head ?? 0, to = Math.min(w.keep?.[1] ?? one.seconds - (w.tail ?? 0), one.seconds); if (to - from < 0.2 || (w.drop && w.drop[0] >= one.seconds)) return `The video is only ${clock(one.seconds)} long, so I did nothing.`;
  let clips = [clip(from, to)]; if (w.drop) { clips = [...(w.drop[0] > 0 ? [clip(0, w.drop[0])] : []), ...(w.drop[1] < one.seconds - 0.1 ? [clip(w.drop[1], one.seconds)] : [])]; if (!clips.length) return 'Then nothing of the video would be left, so I did nothing.'; }
  const end = clips.reduce((a, c) => a + ((c as { to?: number }).to ?? one.seconds) - ((c as { from?: number }).from ?? 0), 0) / (w.speed ?? 1);
  return { ...top, clips, ...(w.title ? { titles: [{ text: w.title.text.replace(/\*/g, '∗'), size: 'big', place: w.title.at === 'start' ? 'top' : 'middle', at: w.title.at === 'start' ? 0 : Math.max(0, end - 3), for: Math.min(3.5, end) }] } : {}) };
}
/** What was done, for the ear. */
export function tell(w: Wish): string {
  const l = [w.head !== undefined && `the first ${w.head} seconds are gone`, w.tail !== undefined && `the last ${w.tail} seconds are gone`, w.keep && `only ${clock(w.keep[0])} to ${clock(w.keep[1])} is in it`, w.drop && `${clock(w.drop[0])} to ${clock(w.drop[1])} is gone`, w.shape && `it is ${w.shape === 'tall' ? 'upright' : w.shape}, with all of the picture in it`, w.speed && `it runs ${w.speed >= 1 ? `${w.speed} times faster` : `${Math.round((1 / w.speed) * 100) / 100} times slower`}, without its sound`, w.mute && 'it has no sound', w.join && 'they are joined, the oldest first', w.title && `the text is at the ${w.title.at}`].filter(Boolean) as string[]; const s = l.join(', '); return s ? `${s[0]!.toUpperCase()}${s.slice(1)}.` : '';
}
