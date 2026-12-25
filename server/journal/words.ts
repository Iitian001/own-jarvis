/**
 * What may be written down, and what may be shown to somebody else.
 * asked(): the owner's sentence without the text he had typed, sent or remembered, and without codes. It runs before anything is saved.
 * mask(): only words of a fixed list stay. A list of forbidden words can always be beaten by a name nobody thought of; a list of allowed ones cannot.
 */
import { visible } from '../../shared/index.ts';
import { hideShapes } from '../core/secrets.ts';
import { SITES } from '../fastlane/sites.ts';
import { clean, command } from '../fastlane/text.ts';

export const CUT = '[…]', MOST = 300;
/** Words of everyday orders and of Jarvis's own sentences. Words that are also names (mark, will, rose, grace, bill, hope, joy, sunny) are left out on purpose. */
const WORDS = new Set(`a able about above accept account accounts act action actions active activity add address addresses after afterwards again agent agents ago all allow allowed almost alone already also although alt always am an and another answer answered antivirus any anything anyway apart app appear application appointment appointments apps are around as ask asked asking asks at attach attachment attachments audio automatically available average away
back background backup bad bar battery be became because been before began begin behind being below best better between big bigger bit black blank block blocked blue bluetooth book bookmark both bottom box break brief briefing bright brighter brightness bring broke broken browser build building built busy but button buttons buy by
calculate calculator calendar call called calls came camera can cancel cancelled cannot card cards careful case certain certificate chance change changed changes channel chat chats cheap check checked checker choose chosen clean clear click clicked clipboard clock close closed closes closing code codes colour color column come command commands comment common complete computer connect connected connecting connection contact contacts contents continue control convert cool copied copies copy corner correct could council count countdown course create created ctrl current cursor cut
daily damaged dark darker data database date dates day days decide default delayed delete deleted depends desk desktop details device did didnt difference different digital dim directions disk display do doctor document documents does doesnt doing done dont door double down download downloaded downloads draft drafts drag drag drive drop during
each earlier early easy edge edit eight either eleven else email emails empty end ended ends engine enough enter entry error errors esc escape even evening event events ever every everything exact exactly example except exists exit expired explain explorer export extra
failed fails false far fast faster favourite feature fetch few field fields file files fill filled film filter final find finish finished first fit five fix fixed focus folder folders follow font food for forget forgot form forms forward found four free fresh friday from front full further
game games gave get gets getting give given gives go goal goes going gone good got group
had half hand hands happened happens hard has have havent he headphones hear heard heavy hello help helper her here hidden hide high higher highlight him his history hold home host hotspot hour hours how however hundred
i icon idea ideas if image images important impossible in inbox include increase info inside install installed instead internet into invalid is isnt issue it item items its itself
job jobs join joke jump just
keep keeps kept key keyboard keys kind know known
language laptop large last late lately later latest launch leave left length less let letter letters level light like limit line lines link links list listen little live load loaded loading local lock locked log long longer look looked looking looks loose lost lot loud louder low lower lunch
machine made mail mails main make makes many map maps match matches maximise maximize maximum me mean meaning means meant measure meeting meetings member memory menu message messages microphone middle might million mine minimise minimize minimum minus minute minutes miss missed missing mission missions mode model models moment monday money month months more morning most mouse move moved movie movies much multiply music must mute muted my myself
name named names near need needed needs network never new newer news next nice night nine no nobody none noon normal not note notebook notepad notes nothing notification notifications now number numbers
of off offer office often ok okay old older on once one ones online only onto open opened opening opens option options or order orders original other others our out outside over own owner
page pages paper part parts pass password passwords past paste path pause paused pay percent permission person phone photo photos pick picture pictures piece place plain plan play played player playing playlist plays please plug plus point points post power prepare present presentation press pressed previous price prices print printer private probably problem produced program programs project projects protected protocol protocols provider public pull put
question questions quick quickly quiet quieter quit
rather reach reached read reading ready real really reason receive recent recently recipient record red refresh refuse refused reload remember remind reminder reminders remove removed rename repeat replace reply report request resize response rest restart restore result results return right ring room row rows rule rules run running runs
safe said same save saved saving say saying says schedule scratch screen screens screenshot script scroll search searching second seconds section security see seem seems seen select send sending sent sentence separate server service set sets setting settings seven several shall she shop shopping short shorten shorter shortcut should show showing shows shut shuffle side sign signed silent simple since single site sites six size skill skills skip sleep slide slides slow slower small smaller snap so some somebody someone something song songs sort sound source space speak speaker speakers special speech speed split sports spreadsheet staff start started starting starts state station stay steps step still stop stopped stops store storage story strange stuck studio such summarise summarize summary sunday sure swap switch switched switches system
tab table tabs take taken takes talk task tasks tell tells temperature ten terminal test tested text than thank thanks that thats the their them then there these they thing things think thinking third this those though thousand three through thursday ticket time timed timeout timer times title to today todays together told tomorrow tomorrows tonight too took tool tools top total touch touched toward track traffic train translate trash tried trouble true try trying tube tuesday turn turned turns twelve twenty twice two type typed typing
unable under understand understood undo undone unfinished unknown unless unlock unmute until unusual up update updated updates upload upper us usage usb use used user uses using usual
value version very video videos view voice volume
wait waited waiting wake walk wall wallpaper want wanted wants warm was watch watched watching way we weather web website websites wednesday week weekday weekend weekly weeks well went were what whatever whats when where whether which while white who whole whose why wide wifi window windows wish with within without word words work worked working works world worse would write writer writing written wrong wrote
year years yellow yes yesterday yet you your yours yourself zero zoom
aaj abhi accha acha agla agli agar alag aur awaaz awaz baad baje band batao bata bandh bhai bhejo bhi bolo bol chahiye chalao chala chalu chal do dikhao dikha dhundo dhoondo ek gaana gana gaane galat gaya gayi ghanta hai hain haan hatao hata hua hui ho hoga hoon hu isko iska isme jaldi jao ja kal karo kar karna karke kam karke ke kharab khol kholo kholna khol ka ki ko kitna kitne kitni koi krdo kro kya kyu kyun kaise kahan kaun kab lagao laga lao le lo likho likh likhna mat me mein mera mere meri mujhe na naam naya nahi nahin neeche niche padho pe par pehla pichla pichli phir rakho rakh roko ruko sab samay sabhi se sunao suno sun tak thoda tum tumhara upar uska usko usme wala wali waqt wapas woh wo ye yeh yahan zyada jyada zara
आज कल अभी और एक करो कर दो दिखाओ खोलो खोल बंद चालू चलाओ गाना आवाज़ आवाज कम ज्यादा ज़्यादा बढ़ाओ घटाओ लिखो भेजो बोलो बताओ क्या क्यों कैसे कहाँ कब मेरा मेरी मेरे मुझे को का की के में से पर है हैं हुआ गलत नहीं हाँ रुको मौसम समय संगीत अगला पिछला ऊपर नीचे कृपया यूट्यूब व्हाट्सएप`.split(/\s+/));
/** Programs and services everybody knows. The names of all others stay on the laptop. */
const PUBLIC = new Set([...SITES.flatMap((s) => s.name.split(/[^\p{L}\p{N}]+/u)), ...'jarvis windows microsoft google chrome edge firefox brave opera mozilla notepad paint calculator calc word excel powerpoint outlook onenote access teams skype vlc media player visual studio code vscode vs explorer photoshop illustrator premiere acrobat adobe reader steam obs blender git node python pycharm intellij android eclipse postman docker terminal powershell cmd winrar notion obsidian todo snipping snip clock camera photos store control panel task manager spotify whatsapp telegram youtube gmail wikipedia enter ctrl alt shift tab esc escape space win delete backspace english hindi hinglish pdf sql sqlite ai api id url http https html css js ts json npm usb wifi pc tv ok mp3 mp4 csv'.split(' ')].map((w) => w.toLowerCase()).filter((w) => w.length > 1));
const FILE = 'pdf|docx?|xlsx?|pptx?|txt|md|csv|jpe?g|png|gif|webp|heic|mp[34]|wav|mkv|mov|avi|zip|rar|7z|exe|msi|lnk|epub|html?|json|js|ts|tsx|py|java|c|cpp|cs|rs|go|php|sql|sqlite|db|log|ini|bat|ps1|key|pem|psd|ai|svg|ics|eml|msg|bak|url|one';

const SECRET = /(?<!\b(?:vs|studio|source|qr|bar|zip|my|the|this) )\bcode\b|\b(?:pass ?wor[dt]s?|pass ?codes?|pass ?phrases?|pin|otp|cvv|cvc|secret|token|api ?key|private key)\b|(?:पासवर्ड|ओटीपी|पिन)/iu;
/** Looks like something a machine or a careful person made up: capitals, digits and signs in one word. */
const odd = (w: string): boolean => w.length >= 8 && !/[/\\]/.test(w) && !new RegExp(`\\.(?:${FILE})$`, 'i').test(w) && !w.includes('@') && ((/\d/.test(w) && /[a-z]/.test(w) && (/[A-Z]/.test(w.slice(1)) || /[!#$%^&*_=+~?-]/.test(w))) || (w.length >= 16 && /\d/.test(w) && /\p{L}/u.test(w)) || (w.match(/\d(?=\p{L})|\p{L}(?=\d)/gu)?.length ?? 0) > 3 || (/[!#$%^&*_=+~]/.test(w) && /\p{L}/u.test(w)));
function codes(t: string): string {
  const s = t.replace(/\bhttps?:\/\/\S+/gi, (u) => { try { const x = new URL(u); return `${x.protocol}//${x.host}${x.pathname.length > 1 || x.search ? '/…' : ''}`; } catch { return CUT; } });
  let out = s.replace(/(?<![\w.])\+?\d[\d ()-]{6,}\d(?!\w)/g, '[number]').replace(/^\W*\d[\d\s-]{2,9}\W*$/, '[number]').replace(/\S+/g, (w) => (/^https?:/i.test(w) ? w : odd(w.replace(/[.,;:!?"')]+$/, '')) ? '[hidden]' : w));
  out = out.replace(/\b(log ?in|sign ?in|unlock)\b(.*?)\bwith\s+.+$/i, '$1$2with [hidden]');
  const m = SECRET.exec(out) ?? (/\bcode\b\s*(?:is|=|:|hai)/i.exec(out)); if (!m) return out; const at = m.index + m[0].length, rest = out.slice(at);
  const is = /^(.{0,40}?)(\s(?:is|hai|to be|as|से|है)\s+|\s*[=:]\s*)(.+)$/iu.exec(rest); if (is) return `${out.slice(0, at)}${words(is[1]!)}${is[2]}[hidden]`; return out.slice(0, at) + words(rest);
}
/** After the word "password" only these stay: people make passwords of everyday words. */
const PLAIN = new Set('a an and are ask at can cannot cant change changed check copy create do does dont field fill find for forget forgot forgotten from generate generator get good help how i in into is it make manager me my need new of on old open or page please reset save saved screen settings should show site strong the this to update used what where which why window with work works you your'.split(' '));
const words = (t: string): string => t.replace(/\S+/g, (w) => { const k = clean(w).replace(/[^\p{L}\p{M}]/gu, ''); return !/\d/.test(w) && (PLAIN.has(k) || PUBLIC.has(k)) ? w : /[\p{L}\p{N}]/u.test(w) ? '[hidden]' : w; });

const TAIL = /[\s,]+(?:and|then|and then|aur|phir)\s+((?:save|copy|send|press|select)(?: (?:it|this|that|enter|all))*)(\s+as\s+.+)?$/iu;
const cut = (content: string): string => { const t = TAIL.exec(content); return `${CUT}${t ? ` and ${t[1]}${t[2] ? ` as ${CUT}` : ''}` : ''}`; };
const TYPE = /(^|[,.]\s*|^in [\p{L}\p{N}. ]{2,24}? |\b(?:and|then|to|jarvis|please|now|aur)\s+)(?:(type(?: in)?|dictate|paste|insert|enter)\s+(?!(?:it|this|that|into|in|key|full|full-screen|fullscreen|the (?:same|copied)|kar|karo)\b)|(write(?: down)?|jot down|note down)\s+(?!(?:an?|the|me|my|some|it|this|that|into|to|new|about)\b))(.+)$/iu;
const SAYING = /(?<!\b(?:open|new|an?|the|this|my) )\b(saying|that says|which says|that reads|with (?:the )?(?:text|words|message|subject|body|title)|(?:remember|note|remind (?:him|her|them)|tell (?:him|her|them|everyone)|yaad rakh(?:o|na)?|likh(?:o|na|do| do)|bol(?:o|na| do)|keh(?:na| do)|batao|bata do)(?: that| ki| ke)?)\b[:,]?\s+(?!(?:me|us|my name|kya|the time)\b)(\S.*)$/iu;
const MESSAGE = /^((?:send )?(?:an? )?(?:message|msg|dm|text|whatsapp|telegram|sms|tell|reply|email|mail|e-mail)(?: to| back to)?)\s+(?!(?:me|us|kholo|khol|open|dikhao|band|close|web|app|from|about|settings|show|check|on|par|pe|now|is|for)\b)(\S+)\s+(?!(?:kholo|khol|dikhao|band|open|web)\b)(\S.*)$/iu;
const KO = /\b(ko)\s+((?:(?:whats ?app|telegram|sms|mail)\s+(?:par|pe|pr|karo)?\s*)?(?:message|msg|text|bolo|bol do|likho|bhejo|batao|mail|whatsapp)(?:\s+(?:karo|kar do|kardo|bhejo|likho|karna))?)(?:\s+(?:ki|ke|that))?\s+(\S.*)$/iu;
/** "send Rohan I am late", "send happy birthday to Rohan": who gets it stays, the words do not. */
const SEND = /(^|,\s*|\b(?:and|then)\s+)send\s+(?!(?:an?|the|it|this|that|these|those|him|her|them|me|my|all|email|mail|message|whatsapp|to|now)\b)(?:(.+)(\s+to\s+\S.*)|(\S+)\s+(\S.*))$/iu, SEND_THEM = /(^|,\s*|\b(?:and|then)\s+)(send\s+(?:him|her|them)|tweet|comment|post(?:\s+(?:on|to|in)\s+[^\s:]+)?:?)\s+(?!(?:an?|the|it|this|that|these|those|my|on|to|in|office)\b)(\S.*)$/iu;
const LETTER = /\b((?:email|mail|message|msg|letter|reply|note|post|comment|text|status)(?:\s+(?:to|for|on|in)\s+[^\s:]+(?:\s+(?!that\b)[^\s:]+)?)?)(\s+that|\s*:)\s+(\S.*)$/iu, FORM = /\b(fill\b.*?\bwith)\s+(\S.*)$/iu, QUOTED = /(["“])[^"“”]+(["”])/gu, WRITES = /\b(?:send|write|type|tweet|post|comment|reply|say|tell|message|text|email|mail|paste|enter|fill|likho|bolo|bhejo|note|remember)\b/iu;
const LIKHO = /^(.+?)\s+(likho|likh do|type karo|type kar do|लिखो)\b/iu;

/** The owner's sentence as it may be written down: what he wanted, not the text itself. */
export function asked(raw: string, redact: (s: string) => string = hideShapes): string {
  let t = visible(redact(raw)).trim(); const line = t.split('\n'); if (line.length > 1) t = `${line[0]!.trim()} ${CUT}`; t = t.replace(/\s+/g, ' ');
  const bare = t.replace(/^(?:hey |ok |okay )?jarvis[,.!]?\s+/i, '').replace(/^(?:please|can you|could you|will you)\s+/i, ''); if (bare !== t && /^\S/.test(bare)) t = bare;
  if (WRITES.test(t)) t = t.replace(QUOTED, `$1${CUT}$2`).replace(FORM, `$1 ${CUT}`);
  t = t.replace(SEND, (_, a: string, _what: string | undefined, to: string | undefined, who: string | undefined) => `${a}send ${to ? `${CUT}${to}` : `${who!} ${CUT}`}`).replace(SEND_THEM, `$1$2 ${CUT}`).replace(LETTER, `$1$2 ${CUT}`);
  t = t.replace(KO, (_, ko: string, how: string) => `${ko} ${how.trim()} ${CUT}`); if (!t.includes(CUT)) t = t.replace(MESSAGE, (_, how: string, who: string) => `${how} ${who} ${CUT}`);
  t = t.replace(SAYING, (_, how: string, what: string) => `${how} ${what === CUT ? CUT : cut(what)}`).replace(TYPE, (_, a: string, how: string | undefined, write: string | undefined, what: string) => `${a}${how ?? write} ${cut(what)}`).replace(LIKHO, (all, what: string, how: string) => (what.includes(CUT) || /\b(?:me|mein|में)$/iu.test(what) ? all : `${CUT} ${how}`));
  t = codes(t); return t.length > MOST ? `${t.slice(0, MOST)} ${CUT}` : t;
}
export const keyOf = (text: string): string => clean(command(text)).slice(0, 200);
/** Nothing was left out, so the sentence itself can be tested. */
export const whole = (text: string): boolean => !/\[(?:…|hidden|number)\]/.test(text);
const letters = (s: string): string[] => (s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? []).map((w) => w.replace(/['’]/g, ''));
export const saidWords = (text: string): Set<string> => new Set(letters(text));
export const programsIn = (text: string): string[] => { const t = ` ${letters(text).join(' ')} `; return [...new Set(APPS.filter((a) => t.includes(` ${a.toLowerCase()} `)))].slice(0, 8); };
const APPS = [...SITES.map((s) => s.name), 'Notepad', 'Paint', 'Calculator', 'Chrome', 'Edge', 'Firefox', 'Word', 'Excel', 'PowerPoint', 'File Explorer', 'Settings', 'VS Code', 'Visual Studio Code', 'Teams', 'VLC'].filter((a) => a.length > 1 && !/^(X|Google)\b/.test(a));

/** Only words of the list, words in `mine` and small numbers stay. Everything else becomes a mark. */
export function mask(text: string, o: { mine?: Set<string>; /** names of this computer and its owner: never, also when they are everyday words */ never?: Set<string> } = {}): string {
  let first = true; const known = (w: string): boolean => o.mine?.has(w) || WORDS.has(w) || PUBLIC.has(w);
  const one = visible(hideShapes(text)).replace(/\b(?:HTTP|status)[ :]+(\d{3})\b/gi, 'HTTP_$1').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ' [address] ').replace(/\b(?:https?|file|wss?):\/\/[^\s"'<>)]+/gi, (u) => { const h = /^(https?:\/\/)(127\.0\.0\.1|localhost)\b/i.exec(u); return h ? ' [this laptop] ' : ' [address] '; })
    .replace(/(["'(]?)(?:\\\\|\b[A-Za-z]:[\\/]|~[\\/]|(?<![\w:/.…])\/(?=[\w.-]+\/))[^"'()\n:*?<>|]*/g, '$1[path]').replace(new RegExp(`(?:"[^"\\n]*|[\\p{L}\\p{M}\\p{N}_.()-]+)\\.(?:${FILE})(?![\\p{L}\\p{N}])"?`, 'giu'), '[file]').replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[address]').replace(/\b(?:[\w-]+\.)+(?:com|in|org|net|io|co|app|dev|edu|gov|me|info|xyz|de|uk|us)\b/gi, '[address]');
  return one.replace(/\[(?:…|\w+(?: \w+)?)\]|0x[0-9a-f]+|\p{L}[\p{L}\p{M}\p{N}'’_]*|\d{1,2}:\d\d(?!\d)|\d[\d.,:]*|[.!?]/giu, (w) => {
    if (w[0] === '[') { first = false; return w; } if (/^[.!?]$/.test(w)) { first = true; return w; } if (/^0x/i.test(w)) return w;
    if (/^\d/.test(w)) { first = false; const d = w.replace(/\D/g, ''); return o.mine?.has(w) || /^\d{1,2}:\d\d$/.test(w) || d.length < 3 || w === '100' ? w : /[.,:]$/.test(w) ? `[number]${w.at(-1)}` : '[number]'; }
    const k = w.toLowerCase().normalize('NFKC').replace(/['’]/g, ''), start = first; first = false; if (o.never?.has(k)) return CUT; if (PUBLIC.has(k) || o.mine?.has(k)) return w;
    if (/^[A-Z]{2,}(?:_[A-Z0-9]+)+$|^E[A-Z]{4,12}$|^(?:[A-Z][a-z]+)*(?:Error|Exception)$/.test(w)) return w; return known(k) && (start || w === 'I' || /^I['’]/.test(w) || w === w.toLowerCase() || w === w.toUpperCase()) ? w : CUT;
  }).replace(/(?:\d{1,2}[ -]){3,}\d{1,2}/g, '[number]').replace(/\[…\](?:[\s,'’-]*\[…\])+/g, CUT).replace(/[ \t]+/g, ' ').trim();
}
/** A reason in Jarvis's own words. What stood on the screen, in a mail or on a page is not one of them. */
export const reasonOf = (text: string, said: string): string => { const t = mask(text.replace(/\s+/g, ' ').slice(0, 600), { mine: new Set([...saidWords(said), 'will']) }); return t.length > 260 ? `${t.slice(0, 259)}…` : t; };
