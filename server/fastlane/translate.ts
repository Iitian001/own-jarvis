/** "translate good morning to Hindi", "how do you say thank you in French", "good night ko Tamil me translate karo": Google Translate with the words and the language already filled in. */
import type { Hit } from './grammar.ts';
import { asSaid } from './text.ts';

const CODE: Record<string, string> = { hindi: 'hi', english: 'en', marathi: 'mr', gujarati: 'gu', punjabi: 'pa', bengali: 'bn', bangla: 'bn', tamil: 'ta', telugu: 'te', kannada: 'kn', malayalam: 'ml', urdu: 'ur', sanskrit: 'sa', odia: 'or', assamese: 'as', nepali: 'ne', spanish: 'es', french: 'fr', german: 'de', italian: 'it', portuguese: 'pt', dutch: 'nl', russian: 'ru', japanese: 'ja', korean: 'ko', chinese: 'zh-CN', arabic: 'ar', turkish: 'tr', polish: 'pl', swedish: 'sv', danish: 'da', norwegian: 'no', finnish: 'fi', greek: 'el', hebrew: 'iw', thai: 'th', vietnamese: 'vi', indonesian: 'id', ukrainian: 'uk', persian: 'fa', swahili: 'sw' };
const LANG = `(${Object.keys(CODE).join('|')})`, RULES = [`(?:translate|say) (.+) (?:to|into|in) ${LANG}`, `how (?:do|would|can) (?:you|i|we) say (.+) in ${LANG}`, `(.+?) ko ${LANG} (?:me|mein) (?:translate (?:karo|kar do|karna)|badlo|badal do|kya (?:bolte|kehte|kahte) (?:hai|hain)|kaise (?:bolte|kehte|kahte) (?:hai|hain))`].map((r) => new RegExp(`^${r}$`));
/** undefined: another kind of sentence, or words like "this", which first need a look at the page. */
export function translate(t: string, raw: string): Hit | undefined {
  const m = RULES.map((r) => r.exec(t)).find(Boolean); if (!m || /^(?:it|this|that|these|those|ye|yeh|isko|is|(?:the|this|that|my) (?:page|text|word|sentence|mail|email|message|document|file|website|selection|article))(?: |$)/.test(m[1]!) || /\band (?:then )?(?:open|play|send|tell|email|message|copy|save|read)\b/.test(m[1]!)) return undefined;
  const q = asSaid(raw, m[1]!).replace(/^["“'‘](.+)["”'’]$/, '$1'), name = m[2]!.charAt(0).toUpperCase() + m[2]!.slice(1);
  return { kind: 'do', lane: 'instant', tag: 'translate', say: `Here it is in ${name}.`, acts: [{ do: 'open', url: `https://translate.google.com/?sl=auto&tl=${CODE[m[2]!]}&text=${encodeURIComponent(q)}&op=translate`, built: true }] };
}
