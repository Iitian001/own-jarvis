/** "Make a doomsday poster in Paint": understood without a model, in English and simple Hinglish. Anything that is not clearly that, is left to others. */
import { asSaid, command } from '../fastlane/text.ts';
import { LAYOUTS, MOODS, type Layout, type Mood } from './scene.ts';

export type Wish = { count: number; title?: string; second?: string; layout?: Layout; /** one after the other: "one meteor and one storm" */ layouts?: Layout[]; mood?: Mood; /** the owner's own picture: its name, or '' for the newest one */ picture?: string };
export const MOST = 6;
const POSTER = /\b(posters?)\b|पोस्टर/, PAINT = /\b(in|on|with|using|inside|into|me|mein|mai|main|par|pe|se)\s+(the\s+)?((ms|microsoft|windows|real)\s+)*paint\b|\b((ms|microsoft|windows)\s+)*paint\s+(me|mein|mai|main|par|pe|se|ke andar)\b|पेंट (में|पर)/, MAKE = /\b(make|create|draw|design|paint|do|give me|i want|i need|banao|bana|banade|banado|banana|banaiye|chahiye)\b|बनाओ|बना दो|चाहिए/;
const NOT = /\b(don'?t|dont|do not|never|not|mat|nahi|na)\b|^(how|why|what|when|where|who|which|can i|should|is|are|did|does|kaise|kya|kyu|kyon)\b/, MORE = /\b(and|then|aur|phir|fir)\s+(then\s+)?(send|mail|e-?mail|share|post|print|open|close|upload|delete|play|message|whatsapp|bhej|bhejo|kholo|download|search|tell|save it (in|to|as|on))/;
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, ek: 1, two: 2, do: 2, couple: 2, three: 3, teen: 3, few: 3, some: 3, several: 3, kuch: 3, four: 4, char: 4, chaar: 4, five: 5, paanch: 5, panch: 5, six: 6, chhe: 6 };
const SCENE: [Layout, RegExp][] = [['meteor', /\b(meteors?|asteroids?|comets?|falling stars?|sky fell)\b/], ['storm', /\b(storms?|lightning|thunder\w*|tornado(es)?|toofan)\b/], ['eclipse', /\b(eclipses?|black sun|sun went out|dark sun|grahan)\b/], ['sunrise', /\b(sunrise|sunset|burning sky|last sun|suraj)\b/]];
const TONE: [Mood, RegExp][] = [['fire', /\b(fire|fiery|burning|red|orange|aag|laal)\b/], ['toxic', /\b(toxic|green|acid|poison\w*|hara)\b/], ['ice', /\b(ice|icy|frozen|cold|blue|snow|neela|baraf)\b/], ['night', /\b(night|purple|pink|violet|raat)\b/], ['ash', /\b(ash|ashes|gr[ae]y|dusty?)\b/]];
/** What a poster may be about when nothing else is said. Any other subject is not ours: ruins on a birthday poster help nobody. */
const FILL = /\b(please|jarvis|make|create|draw|design|paint|give|want|need|me|i|a|an|the|my|for|of|us|some|new|big|nice|cool|good|great|beautiful|awesome|random|different|real|microsoft|ms|windows|app|in|on|with|using|inside|into|about|related|to|inspired|by|from|same|theme|themed|style|styled|and|city|ruined|ruins|doomsday|dooms|day|apocalyp\w+|end|world|armageddon|judge?ment|post|disaster|last|sky|mein|mai|main|par|pe|se|ka|ki|ke|ek|do|teen|char|chaar|paanch|panch|chhe|kuch|wala|wale|wali|bana|banao|banado|banade|banana|banaiye|chahiye|dena|karo|kar|andar|kayamat|qayamat|duniya|khatam|hone|one|two|three|four|five|six|few|couple|several|posters?|coming|colou?rs?|mood|it|that|looks?|like|dark|scary|now|just|can|you|could|would|go|ahead|then|also|too|lets?|let|him|have)\b|पोस्टर|पेंट|में|पर|बनाओ|बना|दो|एक|चाहिए|का|की|के|[\d.,!'-]/g;
const Q = `["'\u2018\u2019\u201c\u201d]`, strip = (s: string): string => s.trim().replace(new RegExp(`^${Q}+|${Q}+$`, 'g'), '').replace(/[\s.,;:]+$/, '').replace(/\s+/g, ' ').trim();
/** A title for a poster: one line, no signs that tell nothing, short enough to be read from across the room. */
export const titled = (s: string): string => strip([...s.normalize('NFC')].filter((c) => !/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Extended_Pictographic}]/u.test(c)).join('')).slice(0, 60).trim();
export const sceneIn = (s: string): Layout | undefined => { const x = s.toLowerCase(); return SCENE.find(([, r]) => r.test(x))?.[0]; };
export const toneIn = (s: string): Mood | undefined => { const x = s.toLowerCase(); return TONE.find(([, r]) => r.test(x))?.[0]; };

export function hear(text: string): Wish | undefined {
  let raw = text.normalize('NFKC').replace(/\s+/g, ' ').trim(); if (raw.length > 300) return undefined;
  // "Open Paint and make a doomsday poster": the program stands in front.
  const first = /^((?:(?:hey|please|jarvis|can you|could you)[\s,]+)*)(?:(?:open|start|use|launch)\s+(?:(?:the|ms|microsoft)\s+)*paint|(?:(?:ms|microsoft)\s+)?paint\s+(?:kholo|khol ke|open karo))\s*,?\s*(?:and then|and|then|to|aur|phir)?\s+(.+)$/i.exec(raw); if (first && !/\bpaint\b/i.test(first[2]!)) raw = first[1]! + first[2]!.replace(/\bposters?\b/i, '$& in Paint');
  if (!raw || raw.length > 300 || !/poster|पोस्टर/i.test(raw)) return undefined;
  let head = raw, title = '', second = ''; const cut = (re: RegExp): string => { const m = re.exec(head); if (!m) return ''; head = (head.slice(0, m.index) + ' ' + (m[2] ?? '')).trim(); return titled(m[1]!); };
  // The second line first, because it stands behind the title.
  second = cut(new RegExp(`[,;]?\\s*(?:\\b(?:and|with|aur)\\s+)?(?:(?:the|a|with|and)\\s+)*(?:second line|subtitle|small line|line below|tagline|doosri line|dusri line)(?:\\s+(?:is|says|saying|reads|ho|hai))?\\s*:?\\s+(${Q}?.+)$`, 'i')) || '';
  const colon = /^([^:]*poster[^:]*?):\s*(.+)$/i.exec(head);
  if (colon) { head = colon[1]!; title = titled(colon[2]!); }
  else title = cut(new RegExp(`[,;]?\\s*\\b(?:(?:with|and|having|jiska|jis ka)\\s+)?(?:the\\s+)?(?:title|heading|words|text|naam)(?:\\s+(?:is|says|saying|reads|should be|ho|hai))?\\s+(.+?)((?:\\s+\\b(?:in|on|with|using) (?:(?:ms|microsoft) )?paint)?)$`, 'i')) || cut(new RegExp(`\\b(?:titled|called|named|saying|that says|jisme likha ho)\\s+(.+?)((?:\\s+\\b(?:in|on|with|using) (?:(?:ms|microsoft) )?paint)?)$`, 'i')) || cut(new RegExp(`(?:\\s)["\u201c]([^"\u201c\u201d]{2,60})["\u201d](.*)$`));
  if (colon && !title) return undefined; if (/\b(and|then|aur)\s+(then\s+)?(send|mail|e-?mail|share|post|print|upload|whatsapp|bhejo?)\s+(it|this|that|them)\b/i.test(`${title} | ${second}`)) return undefined; title = title.replace(/\s+(ho|hona chahiye)$/i, '');
  const key = command(head); if (!POSTER.test(key) || !PAINT.test(key) || !MAKE.test(key) || NOT.test(key) || MORE.test(key)) return undefined;
  let rest = key, picture: string | undefined;
  const pic = /\b(?:from|using|with|out of|on)\s+(?:(?:my|the|a|that|this|own|last|latest|newest)\s+)*(?:own\s+)?(?:picture|photo|image|pic|wallpaper)s?\b\s*(?:called|named|of)?\s*(.*?)(?=\s+(?:in|on|with|using)\s+(?:the\s+)?(?:(?:ms|microsoft|windows)\s+)?paint\b|$)/.exec(key) ?? /\b(?:meri|mere|apni|us|is)\s+(?:photo|picture|tasveer|image)\s*(.*?)\s*(?:se|par|pe)\b/.exec(key);
  if (pic) { rest = key.replace(pic[0], ' '); const n = pic[1]!.replace(/^(you (just )?(downloaded|saved|found)|i (just )?(downloaded|saved)|that .*|from (the )?internet|jarvis (downloaded|saved))$/, '').trim(); if (n.length > 80) return undefined; picture = n ? asSaid(raw, n) : ''; }
  const layout = sceneIn(rest) ?? sceneIn(title), mood = toneIn(rest) ?? toneIn(title); let left = rest; for (const [, r] of [...SCENE, ...TONE]) left = left.replace(new RegExp(r, 'g'), ' ');
  if (left.replace(FILL, ' ').trim()) return undefined; // about something else
  const n = /(\d+)\s+(?:\S+\s+){0,3}?posters?\b/.exec(rest)?.[1], w = /\b(ek|one|two|do|couple|three|teen|few|some|several|kuch|four|char|chaar|five|paanch|panch|six|chhe)\b(?=\s+(?:\S+\s+){0,4}?poster)/.exec(rest)?.[1], count = n ? +n : w ? COUNT[w]! : /\bposters\b/.test(rest) ? 3 : 1; if (count < 1) return undefined;
  const scenes = count > 1 ? SCENE.map(([l, r]) => [l, r.exec(rest)?.index ?? -1] as const).filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1]).map((x) => x[0]) : [];
  return { count, ...(title ? { title } : {}), ...(second ? { second } : {}), ...(layout ? { layout } : {}), ...(scenes.length > 1 ? { layouts: scenes } : {}), ...(mood ? { mood } : {}), ...(picture !== undefined ? { picture } : {}) };
}
/** Titles of our own, one for each scene and then some more. */
const OWN: Record<Layout, [string, string][]> = {
  sunrise: [['THE LAST SUNRISE', 'Nobody set an alarm'], ['ONE MORE MORNING', 'Then the light goes out'], ['THE SUN STAYED LOW', 'And then it did not']], meteor: [['WHEN THE SKY FELL', 'One night. One city.'], ['NO TOMORROW', 'Look up. Then run.'], ['STONES FROM ABOVE', 'There was no second warning']],
  storm: [['STORM WITHOUT END', 'Keep your umbrella'], ['AFTER THE THUNDER', 'Only the wind stayed'], ['THE LONG STORM', 'Day one of all of them']], eclipse: [['THE DAY THE SUN WENT OUT', 'Look up one last time'], ['TOTAL DARK', 'Bring your own light'], ['NOON WITHOUT LIGHT', 'The birds went quiet first']],
};
export const ownTitle = (l: Layout, n: number): { title: string; second: string } => { const [title, second] = OWN[l][Math.abs(n) % OWN[l].length]!; return { title, second }; };
export { LAYOUTS, MOODS };
