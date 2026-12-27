// Text side of the wake word, plus the "was that really the user?" checks. Pure functions.
const lev = (a: string, b: string) => {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let p = d[0]!; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]!; d[j] = Math.min(t + 1, d[j - 1]! + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
  return d[b.length]!;
};
const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
const ALIAS: Record<string, string[]> = { jarvis: ['jarvis', 'jarvus', 'jervis', 'jarves', 'jarviss', 'javis', 'jarvi', 'jarvish', 'charvis', 'garvis', 'jarvas', 'jarvis\'', 'jarvey', 'jarvie'] };
/** Real words that are close to the name in sound or spelling. They never count, even when the acoustic model fired. */
const DECOY = /^(?:travis|charges?|service|harvest|java|jar|mavis|davis|elvis|chavez|janice|janis|james|jack|john|jane|joe|jim|just)$/;
const LEAD = /^(?:hey|hi|ok|okay|yo|hello|a|hay|he|good|morning|evening|afternoon|and|so|well|um|uh|please)$/;

export const hasDecoy = (text: string) => words(text).some(w => DECOY.test(w));

/** Does this text say our name anywhere? */
export const names = (text: string, name = 'jarvis') => words(text).some((w) => (ALIAS[name] ?? [name]).includes(w.replace(/'s$/, '')));

/** After these the name belongs to the sentence: "write: this is a test from Jarvis". */
const TOWARDS = /^(?:from|by|for|with|to|of|about|called|named|and|my|is|am|se|ka|ki|ke|ko)$/;
export interface Wake { hit: boolean; command: string }
/** `acoustic`: the browser's "Hey Jarvis" model fired during this utterance, so a mangled spelling is accepted. */
export function wake(text: string, name = 'jarvis', acoustic = false): Wake {
  const ws = [...text.matchAll(/[\p{L}\p{N}']+/gu)].map(m => ({ w: m[0].toLowerCase().replace(/'s$/, ''), at: m.index!, end: m.index! + m[0].length }));
  const alias = ALIAS[name] ?? [name];
  const isName = (w: string) => alias.includes(w) || (!ALIAS[name] && w.length > 4 && lev(w, name) <= 1);
  const rest = (from: number) => text.slice(from).replace(/^[\s,.!?:;-]+/, '').trim();
  for (let i = 0; i < Math.min(ws.length, 4); i++) { // the name must open the sentence
    if (isName(ws[i]!.w)) return { hit: true, command: rest(ws[i]!.end) };
    if (!LEAD.test(ws[i]!.w)) break;
  }
  const last = ws.at(-1); // "what time is it, Jarvis?"
  if (last && ws.length > 2 && isName(last.w)) return { hit: true, command: TOWARDS.test(ws.at(-2)!.w) ? text.trim() : text.slice(0, last.at).replace(/[\s,]+$/, '').trim() };
  if (acoustic) {
    if (!ws.length) return { hit: false, command: '' };
    const said = ws.findLast(x => isName(x.w)); if (said) return { hit: true, command: rest(said.end) }; // name after other talk in the same breath
    const k = LEAD.test(ws[0]!.w) ? 1 : 0, a = ws[k], b = ws[k + 1];
    if (!a) return { hit: true, command: '' };                       // only "Hey" came through
    if (DECOY.test(a.w)) return { hit: false, command: '' };
    if (k && a.w[0] === name[0]) return { hit: true, command: rest(a.end) }; // "Hey jobys": the small model's favourite mistake
    if (a.w.length > 7 && lev(a.w, 'hey' + name) <= 3) return { hit: true, command: rest(a.end) }; // heard as one word: "Hagearvis"
    if (lev(a.w, name) <= 3) return { hit: true, command: rest(a.end) };
    if (b && a.w.length > 2 && a.w.length + b.w.length > 7 && lev(a.w + b.w, 'hey' + name) <= 3) return { hit: true, command: rest(b.end) }; // "Hage Arvis"
    if (b && lev(a.w + b.w, name) <= 3) return { hit: true, command: rest(b.end) }; // "job is", "jar of us"
  }
  return { hit: false, command: '' };
}

/** Is this just our own recent speech leaking back through the speakers? */
export function isEcho(heard: string, spoken: string): boolean {
  const h = words(heard); if (!h.length) return true;
  const s = ' ' + words(spoken).join(' ') + ' ';
  if (h.length <= 2) return s.includes(' ' + h.join(' ') + ' ');
  let hit = 0; for (let i = 0; i < h.length - 1; i++) if (s.includes(` ${h[i]} ${h[i + 1]} `)) hit++;
  return hit / (h.length - 1) >= 0.6;
}
export const STOP = /^(?:(?:please|ok|okay|hey|no|jarvis)[\s,.]+)*(?:stop|top talking|quiet|be quiet|silence|shut up|enough|that's enough|that is enough|cancel|cancel that|never ?mind|pause|hold on|wait)(?:[\s,]+(?:talking|speaking|it|that|there|please|now|jarvis|sir|everything|all))*[\s.!]*$/i;
export const BACKCHANNEL = /^(?:(?:mm+|m+h+m+|uh[\s-]*huh|hmm+|ah+|oh|yeah|yep|yes|ok|okay|right|sure|cool|nice|wow|got it|i see)[\s,.!-]*)+$/i;
/** The words themselves say more is coming ("remind me to", "and um"): wait a little longer whatever the turn model thinks. */
export const UNFINISHED = /(?:^|[\s,])(?:and|or|but|because|so|if|when|that|which|to|the|a|an|my|your|of|for|with|in|on|at|from|by|about|than|um+|uh+|er+|erm)[\s,.…-]*$/i;
/** Whole sentences that end in such a word all the same: "undo that", "what is that", "turn the wifi on", "zoom in". */
const ENDS = /(?:^|[\s,])(?:(?:undo|open|close|play|pause|read|save|delete|show|hide|copy|do|repeat|skip|explain|cancel|send|download|translate|what is|what's|who is|who's)(?: me)? that|(?:turn|switch)(?: \S+){1,3} on|(?:zoom|log|sign) in|go on)[\s.!?]*$/i;
export const unfinished = (s: string): boolean => UNFINISHED.test(s) && !ENDS.test(s);
/** Short orders that are whole and harmless, and can be taken back. They are done at the first pause. Never a yes, never anything that sends, buys or deletes, and nothing that could go on ("open that ..."). */
export const WHOLE = /^(?:please[\s,]+)?(?:undo(?:[\s,]+(?:that|it|this))?|put (?:everything|it all) back|scroll (?:up|down)|zoom (?:in|out)|go back|volume (?:up|down))(?:[\s,]+please)?[\s.!]*$/i;
/** "Stop everything": also end work that is running quietly. */
export const STOP_ALL = /\b(?:everything|all)\b/i;
export const MUTE = /^(?:please[\s,]+)?(?:stop listening|go to sleep|mute(?: yourself)?|turn (?:off|yourself off))[\s.!]*$/i;
/** Answers to "Is that OK?". Whole sentence only, so "yes but first..." is never an OK. The small listener sometimes adds an "ah" at the end. */
export const YES = /^(?:(?:yes|yeah|yep|sure|ok|okay|go ahead|do it|allow it|please do|confirmed?)(?:[\s,]+(?:please|jarvis|sir|do it|go ahead))*)(?:[\s,.]+(?:ah|uh|um|oh))?[\s.!]*$/i;
export const NO = /^(?:(?:no|nope|don't|do not|don't do it|do not do it)(?:[\s,]+(?:thanks|thank you|please|jarvis|do that|do it|don't))*)(?:[\s,.]+(?:ah|uh|um|oh))?[\s.!]*$/i;
