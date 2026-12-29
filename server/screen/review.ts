/** Review rules. Pure code: facts in, verdict out. The rule is "known harmless, or ask", never "looks dangerous, or go". */
import type { ActionKind, Fact, GateAction, Verdict } from '../../shared/index.ts';
import { appNames } from '../fastlane/grammar.ts';
import { harmlessProgram, programId } from './programs.ts';
import { BROWSERS, OWN_APP, type By, type Easel, type Program, type Step } from './types.ts';

export type Policy = { ownerText: string; by: By; ownPort: number; /** the owner ordered one press, and the picker found which button (see Who) */ picked?: boolean; /** the key goes to a private browser window */ veiled?: boolean; /** how many letters of the owner's own words may still go out without a second look */ ownLeft?: number; /** the name of a file or folder in a folder window was just opened for writing by our own step */ naming?: boolean; /** our own painter is at work */ easel?: Easel; /** our own last key marked text in this window (Ctrl+A, Shift+End), so the next letter or Delete takes it away */ marked?: boolean; /** An editor (Notepad, WordPad) is in front. whose: the document is Jarvis's own (begun in this conversation, and nothing in it changed since its last step there), empty, or the owner's (everything else, also what cannot be read). here: this step goes into that document. fresh: empty and, by the window's title, new. tabs: it is the Notepad whose window shows tabs of its own (Windows 11) */ paper?: { whose: 'mine' | 'empty' | 'other'; here: boolean; fresh?: boolean; tabs?: boolean } };
/** Programs Jarvis never operates: password stores, permission prompts, security tools, other computers, shells. */
export const BLOCKED = /^(windowsterminal|wt|conhost|openconsole|cmd|powershell|pwsh|bash|wsl|mintty|putty|kitty|alacritty|wezterm(-gui)?|ghostty|hyper|tabby|warp|powershell_ise|conemu\w*|cmder|mobaxterm\w*|securecrt|xshell|termius|git-(bash|cmd)|mstsc|msrdc|anydesk|teamviewer|1password|bitwarden|keepass(xc)?|lastpass|dashlane|nordpass|protonpass|credentialuibroker|consent|securityhealth\w*|sechealthui|regedit|mmc|taskmgr|gpedit|secpol|diskpart|lockapp|logonui)(\.exe)?$/i;
/** Off limits, also when Windows shows the program inside its frame for Store apps. */
export const offLimits = (w: { app: string; title: string; program?: Program }): boolean => BLOCKED.test(w.app) || /sechealthui|credentialdialog/i.test(w.program?.pkg ?? '') || (/^applicationframehost(\.exe)?$/i.test(w.app) && /^windows security$/i.test(w.title));
/** Places where Enter runs whatever was typed. */
const LAUNCH = /^(searchhost|searchapp|searchui|startmenuexperiencehost|shellexperiencehost|powertoys\.\w+)(\.exe)?$/i;
/** A terminal may have the focus inside these, and one click can run something. */
const CODE = /^(code( - insiders)?|codium|vscodium|cursor|windsurf|kiro|trae|antigravity|positron|devenv|eclipse|studio\d*|pycharm\w*|idea\w*|webstorm\w*|rider\w*|clion\w*|goland\w*|phpstorm\w*|rubymine\w*|rustrover\w*|datagrip\w*|dataspell\w*|sublime_text|notepad\+\+|atom|zed|rstudio|spyder|jupyter\w*|matlab|idle\w*|pythonw?[\d.]*|arduino\w*)(\.exe)?$/i;
/** Moving around in a code editor. Everything else there may start something: F5 runs the program in most of them. */
const CODE_KEYS = /^(tab|shift\+tab|esc|(shift\+)?(up|down|left|right|home|end|pageup|pagedown)|ctrl\+(shift\+)?(home|end))$/;
/** Programs that change the computer itself, or start others. Their buttons always ask one by one and can never be trusted. */
const SYSTEM = /^(explorer|systemsettings|control|rundll32|msiexec|\w*(setup|install)\w*|unins\w*|optionalfeatures|netplwiz|msconfig|resmon|perfmon|cleanmgr|dfrgui|winget\w*|windowspackagemanager\w*|systemproperties\w*)(\.exe)?$/i, SYSTEM_PKG = /immersivecontrolpanel|windowsstore|desktopappinstaller/i, SYSTEM_TITLE = /^(settings|microsoft store|app installer)$/i;
/** The frame Windows puts around Store apps. Without the package we cannot tell which app is inside. */
const FRAME = /^applicationframehost(\.exe)?$/i;
/** Start menu names of programs that run commands or change the system. The owner may open them; a plan may not without asking. */
const RUNS = /\b(command prompt|cmd|terminal|power ?shell|pwsh|bash|wsl|ubuntu|debian|registry|regedit|run|task manager|services|component services|group policy|computer management|disk management|diskpart|task scheduler|remote desktop|recovery|uninstall\w*|remove|reset|developer|x64|x86|git|node(\.js)?|python|idle)\b/i;
/** Well-known programs that only open. A plan may open these, and any program the owner named. */
const PLAIN_APPS = /^(calculator|character map|notepad|paint|ms paint|google chrome|microsoft edge|(mozilla )?firefox|(microsoft )?(word|excel|powerpoint|onenote|outlook|teams)( \(new\)| \(classic\)| \d+)?|file explorer|(windows )?settings|control panel|(microsoft )?photos|clock|calendar|mail|weather|whatsapp|spotify|vlc media player|media player|windows media player|snipping tool|sticky notes|wordpad)$/i;
/** Endings nobody says: "zoom" is Zoom Workplace, but it is not Zoom Cleaner. */
const ENDING = /( (workplace|desktop|app|client|player|reader|launcher|browser|x64|64-bit|v?\d[\d.]*|\([^)]*\)))+$/i;
/** Programs that keep what is typed on this computer. */
const LOCAL = /^(notepad|wordpad|winword|excel|powerpnt|mspaint|testapp)$/i;
/** A folder window or the desktop, not the Run box, the address bar or the search box. */
export const inFolder = (f: Fact & { class?: string }): boolean => /^explorer(\.exe)?$/i.test(f.app) && /^(cabinetwclass|progman|workerw)$/i.test(f.class ?? '') && !/address|search/i.test(f.name);
/** A new name that does not turn a paper into something Windows would start. */
export const fileName = (s: string): boolean => /^[^\\/:*?"<>|\r\n\t]{1,200}$/.test(s) && !/\.(exe|com|scr|bat|cmd|lnk|url|pif|js|jse|vbs|vbe|wsf|wsh|hta|ps1|msi|msc|reg|cpl|jar|dll|appref-ms|settingcontent-ms|library-ms|scf|inf|chm)[. ]*$/i.test(s);
/** The owner asked for it in their own words of this turn, and did not say "don't". */
const wants = (re: RegExp, words: string): boolean => re.test(words) && !/\b(don'?t|dont|do not|never|without|not|mat|nahi|na)\b|n[’']t\b/i.test(words);
const SAVE = /\b(save|saved|bachao|bacha lo|bacha do)\b|सेव/i, PASTE = /\b(paste|copy|chipka\w*)\b|पेस्ट|कॉपी/i;
/** A new document under an ordinary name in an ordinary place. Never something Windows could start, and never the places where programs keep theirs. Replacing a file is another window, and that asks. */
const plainSave = (as = ''): boolean => {
  const n = as.trim().replace(/^"(.*)"$/, '$1'); if (!n || n.includes('…')) return false;
  return /^([a-z]:\\([^\\/:*?"<>|.][^\\/:*?"<>|]*\\)*)?[^\\/:*?"<>|.]+(\.(txt|md|csv|rtf|docx|xlsx|pptx|png|jpe?g|bmp|gif|pdf))?$/i.test(n) && !/\\(startup|appdata|programdata|windows|program files[^\\]*|xlstart|templates)(\\|$)/i.test(n);
};
export { BROWSERS, OWN_APP };
/** Window title of our own page in the usual browsers. The address decides when it is known; this covers the rest. */
export const OWN_TITLE = /^Jarvis( and \d+ more pages?)?( [-–—|] .*)?$/i;
type Red = 'buy' | 'delete' | 'send' | 'system';
// Extra words only sharpen the question and its risk. Missing a word means "unclear", which also asks.
const RED: [Red, RegExp][] = [
  ['buy', /\b(buy|pay|purchase|order|check ?out|subscribe|donate|transfer|withdraw|bid|book|swap|stake|sell|trade)\b|bezahl|kaufen|zahlen|pagar|comprar|acheter|payer|भुगतान|खरीद|支付|购买/i],
  ['delete', /\b(delete|remove|erase|discard|don[’']?t save|trash|bin|wipe|reset|uninstall|deactivate|format(?! (painter|cells|as table|shape|picture|text))|revoke|unsubscribe|cancel \w+|leave|block)\b|lösch|entfern|eliminar|borrar|supprimer|हटा|删除/i],
  ['send', /\b(send|post|publish|share|tweet|retweet|invite|submit|apply|sign|accept|agree|upload|merge(?! (cells|across|shapes|(&|and) center))|deploy|approve|authori[sz]e|allow|grant|forward|call|go live|rsvp|confirm|vote)\b|senden|enviar|envoyer|भेज|发送/i],
  ['system', /\b(install|restart|shut ?down|log ?out|sign ?out|turn off|disable|update and)\b/i]];
/** The whole label must match. Everything here only looks, moves around, or edits something not yet submitted. "Cancel" is not here: it may cancel a booking. */
const SAFE = /^(back|forward|close|dismiss|not now|search|find|menu|main menu|more|more options|show (more|less|all|details)|hide|details|expand|collapse|previous|prev|next page|previous page|refresh|reload|zoom (in|out)|play|pause|mute|unmute|full ?screen|compose|compose (an? )?(new )?(e-?mail|mail|message)|new (e-?mail|mail|message)|write (an? )?(new )?(e-?mail|mail|message)|new tab|new note|new document|filter|sort|sort by|bold|italic|underline|undo|redo|copy|help|home|inbox|drafts?|save draft|preview|minimi[sz]e|maximi[sz]e|zurück|schließen|suchen|menü|cerrar|buscar|atrás|fermer|rechercher|खोजें|बंद करें|关闭|搜索)$/i;
/** Says yes to something that stands elsewhere on the screen, so the word alone tells nothing. */
const GENERIC = /^(ok(ay)?|yes|no|y|continue|next|proceed|go|go ahead|done|finish|complete|start|begin|run|apply|save|save changes|open|cancel|retry|try again|got it|i understand|sure|keep|select|choose|use|on|off|enter|ja|nein|weiter|sí|si|oui|suivant|haan|हाँ|ठीक है)$/i;
const generic = (l: string): boolean => GENERIC.test(l) || !/\p{L}{2}/u.test(l);
/** Words that keep a button out of "always allow": money, sending, deleting, access, starting things. Asked about every time even when the rules above do not know the word. */
const NEVER = /\b(run|start|launch|execute|enable|disable|turn|switch|unlock|lock|password|passcode|pin|log ?in|sign ?in|account|security|permission|admin\w*|renew|upgrade|premium|trial|plan|price|cart|basket|money|bank|card|wallet|reply|message|mail|comment|like|follow|join|connect|sync|export|import|move|replace|overwrite|clear|empty|close all|archive|restore|update|bhej\w*|kharid\w*|hata\w*|wyslij|zaplac|usun|kup|invia|paga|elimina|compra|enviar|apagar|verzenden|betalen|verwijder\w*|kopen|skicka|betala|radera)\b/i;
/** With the setting `asks.few` the owner's own order needs no question. Not with these words on it: something may be lost, sent, paid for, opened up or started. */
const LOSES = /\b(replace|overwrite|clear|empty|close all|quit|exit|discard|restore|revert|roll ?back|merge|run|launch|execute|unlock|password|passcode|pin|log ?in|sign ?in|account|security|permission|admin\w*|renew|upgrade|premium|trial|plan|price|money|bank|card|wallet|reply|message|mail|comment|import|bhej\w*|kharid\w*|hata\w*|mita\w*|wyslij|zaplac|usun|kup|invia|paga|elimina|compra|enviar|apagar|bestell\w*|verzenden|betalen|verwijder\w*|kopen|skicka|betala|radera|destroy|purge|terminat\w*|drop|flush|kill|expire|forget|unpair|unlink|disconnect|detach|factory|eject|end|finish|finali[sz]e|hand in|turn in|top ?up|recharge|funds?|tip|redeem|claim|reserv\w*|rent|hire|lease|enrol\w*|register|check in|request|ride|liquidate|mint|reorder|get (it|this)|offer|deal|refund|notify|broadcast|e-?mail (everyone|everybody|all|them|to)|ping|ring|dial|video|chat|answer|admit|present|record\w*|report|react|heart|swipe|match|public|publicly|release|push|roll ?out|ship|production|escalate|schedule|reboot|power|shut|stop|trust|pair|link|key|token|owner|member|collaborator|visibility|sharing|arm|disarm|alarm|door|gate|garage)\b/i; // opens something up or switches it
const keeps = (labels: string[]): boolean => labels.length > 0 && !labels.some((l) => generic(l) || LOSES.test(l) || l.length > 140 || !/^[\x20-\x7e]+$/.test(l));
/** Shortcuts that take something away, close, start or leave in some program. Single letters are none of ours: on a web page one of them can delete a mail. */
const KEY_FREE = /^ctrl\+(shift\+)?([abcfghijmptuvxyz\d]|plus|minus|up|down|left|right|home|end)$|^shift\+f\d$|^f(6|7|9|10)$/;
const NAV = /^(link|a|tab|page tab|treeitem|tree item|gridcell|option|list item|listitem|item|row|menu|menubar|combo ?box|combo|listbox|list|slider|scroll ?bar|spin ?button|spinner|heading|label|text|h[1-3]|table cell|summary|headeritem)$/i;
/** Our own look uses the same clean-up, so hidden characters cannot make two labels look alike. */
/** One line, whatever the program on screen put into it: a name can never look like a line of the question or of the control list. */
export const one = (s: string, max = 200): string => { const x = s.replace(/[\s\u0085]+/g, ' ').trim(); return x.length > max ? x.slice(0, max) + '…' : x; };
/** Longer text keeps its lines, but every line after the first stands further in. */
export const block = (s: string): string => s.replace(/\r\n?|[\u0085\u2028\u2029\v\f]/g, '\n').replaceAll('\n', '\n    ');
export const norm = (s: string): string => s.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();
/**
 * With the setting `asks.few`: does this step go without a question? The owner's own order does where the review marked it `free`.
 * A step a model picked: a list of dangerous words is never complete, so the word alone is not enough. In a program that only edits documents on this computer, Undo is there. Everywhere else the owner must have said the name of the button, or ordered this one press in other words (`picked`). On a web page too, because a page can write its buttons to mislead a model.
 */
export const freely = (v: Verdict, s: Step, f: Seen, p: Policy): boolean => {
  if (v.level !== 'ask' || v.kind !== 'unclear' || !v.free) return false; if (p.by === 'owner') return true;
  if (!v.trust || s.do !== 'press' || s.count === 2 || s.button === 'right') return false; const name = norm(f.name);
  const app = f.app.replace(/\.exe$/i, '');
  return (f.lane === 'desktop' && !f.url && (LOCAL.test(app) || (!!p.picked && !BROWSERS.test(app)))) || (/\p{L}{3}/u.test(name) && ownWords(p.ownerText, name));
};
const ask = (kind: ActionKind, why: string, more: { group?: boolean; trust?: boolean; free?: boolean } = {}): Verdict => ({ level: 'ask', kind, why, ...more });
const GO: Verdict = { level: 'go' };
export const host = (u?: string): string => { try { return new URL(u!).hostname; } catch { return ''; } };
const red = (s: string): Red | undefined => RED.find(([, r]) => r.test(s))?.[0];
const askRed = (r: Red, why: string): Verdict => ask(r === 'system' ? 'unclear' : r, r === 'system' ? `${why} changes this computer` : why);
const plain = (u: string): string => { let s = u; try { s = decodeURIComponent(u.replace(/%(?![\da-f]{2})/gi, '')); } catch { /* keep */ } return s.replace(/[-_/=?&.+]+/g, ' '); };
/** What an address would do by being opened, as far as its words show. Links and typed addresses follow the same rule. */
const doing = (u: string): Red | undefined => (/[?&](action|do|op|cmd|token|confirm)=|\/(confirm|delete|remove|unsubscribe|logout|checkout|pay)\b/i.test(u) ? red(plain(u)) : undefined);
/** The file behind an address when it can run on Windows, or is packed and can hold such a one. Looked for in the path and in every value behind the question mark, since many download links are "get?file=setup.exe". Not ".com": that is how sites end. */
const PROGRAM = /([^\\/?#&=]*\.(?:exe|msi|msix|msixbundle|appx|appinstaller|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|scr|pif|cpl|lnk|url|reg|jar|chm|scf|application|gadget|inf|dll|(zip|rar|7z|tar|gz|tgz|cab|iso|img|vhdx?)))[\s./]*$/i;
const plainly = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };
export const runnable = (u: string): { file: string; packed: boolean } | undefined => {
  let x: URL; try { x = new URL(u); } catch { return undefined; } if (/^(www\.)?(github|gitlab)\.com$/.test(x.hostname) && /\/(blob|tree)\//.test(x.pathname)) return undefined; // the page about a file
  for (const p of [plainly(x.pathname), ...[...x.searchParams].filter(([k]) => !/^(q|query|s|search|search_query|keywords?|term)$/i.test(k) /* words to look for: "node.js" */).flatMap(([, v]) => [v, v.split(/[?#]/)[0]!])]) { const m = PROGRAM.exec(p); if (m) return { file: m[1]!, packed: !!m[2] }; } return undefined;
};
const brings = (u: string, what: string): Verdict | undefined => { const f = runnable(u); return f && ask('unclear', `${what} downloads "${norm(f.file).slice(0, 80)}", ${f.packed ? 'a packed file that can hold a program' : 'a file that can run on this computer'}`); };
/** The owner "said" a value only when it stands alone in their words: bob@x.io is not in annabob@x.io. */
/** The same mail address as the ear writes it down: "sam at example dot com". Letter for letter the same words in the same order, or it was not said. */
const spokenMail = (words: string, v: string): boolean => { if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(v)) return false; const e = v.toLowerCase().replace(/[+]/g, '\\+').replace(/\./g, '(?:\\s*\\.\\s*|\\s+dot\\s+)').replace('@', '(?:\\s*@\\s*|\\s+at(?:\\s+the\\s+rate(?:\\s+of)?)?\\s+)'); return new RegExp(`(?<![\\p{L}\\p{N}._+-])(?<!\\bdot\\s)${e}(?![\\p{L}\\p{N}_-])(?!\\.[\\p{L}\\p{N}])(?!\\s+dot\\s)`, 'iu').test(words.toLowerCase()); };
export const said = (words: string, v: string): boolean => { if (spokenMail(words, v)) return true; const e = v.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return new RegExp(`(^|[\\s"'(<,;:]|https?://)${e}(?=$|[\\s"')>,;:!?/]|\\.(\\s|$))`, 'i').test(words.toLowerCase()); };
/** Words of the owner, standing alone. "te" from "write" is not one: from pieces like that a model could spell anything. */
export const ownWords = (words: string, text: string): boolean => { const t = text.trim(); return !!t && t.length < 2000 && new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])${t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![\\p{L}\\p{N}\\p{M}])`, 'iu').test(words); };
/** On this computer or in this home: a router, a printer, a program with a page. */
const nearby = (h: string): boolean => /^(localhost|.*\.(localhost|local|lan|home|internal|intranet|corp|home\.arpa))$/i.test(h) || !/[.:]/.test(h) || /^(0|10|127)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^169\.254\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || /^\[(::|f[cde])/i.test(h);
export const secretText = (s: string): boolean => {
  const d = s.replace(/[ -]/g, ''); if (/^\d{13,19}$/.test(d)) { let n = 0; [...d].reverse().forEach((c, i) => { let v = +c; if (i % 2 && (v *= 2) > 9) v -= 9; n += v; }); if (n % 10 === 0) return true; }
  return /\bsk-[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|\bgh[pousr]_\w{20,}|\bAKIA[0-9A-Z]{16}\b/.test(s);
};
/** Tab, arrows, copy, find, undo and moving between tabs. Everything else asks. */
/** Keys that write into a text, or take something out of it. In Notepad F5 puts the time there, over marked text too, and Shift+Tab takes the indent of a line away. */
const WRITES = /^(ctrl\+[vx]|(ctrl\+)?(backspace|delete)|(shift\+)?(enter|tab)|space|f5)$/;
const KEYS = /^(tab|shift\+tab|esc|f5|f11|(shift\+)?(up|down|left|right|home|end|pageup|pagedown)|ctrl\+(shift\+)?(home|end)|ctrl\+[acfz]|ctrl\+t|ctrl\+tab|ctrl\+shift\+tab|alt\+(left|right)|ctrl\+(plus|minus|0))$/;
/** A video page of YouTube, by its real address. */
export const VIDEO = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{6,20}(&|#|$)/;
/** The player's own letters there: full screen, its sound, ten seconds back and ahead. A letter is a shortcut of whatever page it lands on, so each one passes only for the owner's own sentence about exactly that, on that address, and never while a text field has the cursor: there a letter is a letter. Everybody else, and every other letter, is asked about as before. */
const PLAYER: Record<string, RegExp> = { f: /\bfull[ -]?screen(er)?\b/i, m: /\b(un)?muted?\b|\bnewt\b|\b(awaaz|awaz|aawaz|sound|audio)\b/i, j: /\b(back|backwards?|rewind|peeche|piche|pichhe)\b/i, l: /\b(ahead|forward(ed)?|skip(ped)?|aage)\b/i, 0: /\b(restart|beginning|from the (start|top)|start of|(shuru|shuruat|start) se)\b|\bstart\b.*\bover\b/i };
const MASKED = /\b(in ?cognito|ingonito|in ?private|private)\b/i;
const REOPEN = /\b(reopen|re-open|restore|bring)\b.*\btab\b|\bundo clos(e|ing)\b.*\btab\b|\btab\b.*\b(just closed|wapas|phir se)\b/i;
const playerKey = (k: string, f: Seen, p: Policy): boolean => p.by === 'owner' && f.lane === 'desktop' && !f.editable && !f.secret && VIDEO.test(f.url ?? '') && Object.hasOwn(PLAYER, k) && wants(PLAYER[k]!, p.ownerText);
const ALIAS: Record<string, string> = { control: 'ctrl', cmd: 'win', command: 'win', meta: 'win', super: 'win', option: 'alt', return: 'enter', escape: 'esc', ' ': 'space', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right' };
export const chord = (s: string): string => { const k = s.trim().toLowerCase().replace(/(^|\+)\+$/, '$1plus').split('+').map((x) => x.trim() || 'plus').map((x) => ALIAS[x] ?? x); const mods = ['ctrl', 'alt', 'shift', 'win']; return [...mods.filter((m) => k.includes(m)), ...k.filter((x) => !mods.includes(x))].join('+'); };

type Seen = Fact & { program?: Program; class?: string; within?: boolean; saveAs?: string; value?: string; automationId?: string; deep?: boolean; unread?: boolean; ticked?: boolean };
export const OFFICE = /^(winword|excel|powerpnt)$/i;
/** Fields of Excel that only say where to go. */
export const goes = (f: { automationId?: string; name: string }): boolean => /^(NameBox|Box)$/i.test(f.automationId ?? '') || /^(name box|namenfeld)$/i.test(f.name);
/** Excel works out what begins like this, and a formula can fetch from the internet. A plain number with a sign is none. */
const formula = (s: string): boolean => s.split(/[\r\n]+/).some((l) => /^\s*[=+\-@]/.test(l) && !/^\s*[+-]?\s*[\d.,\s]*\d[\d.,\s]*%?\s*$/.test(l));
/** The text of a slide, known by its name. In the comments beside it the same keys post something that other people see: there, and wherever the name says nothing, they go on asking. */
const onSlide = (f: Seen, p: Policy, desk: boolean, app: string): boolean => {
  if (!desk || p.by !== 'owner' || p.marked || !/^powerpnt$/i.test(app) || f.url || f.search || f.secret || !f.editable) return false;
  const all = [f.name, ...f.labels, f.automationId ?? '', f.class ?? ''].join(' | '); return /\b(title|subtitle|placeholder|text ?box|slide|outline)\b/i.test(f.name) && !/comment|reply|repl(y|ies)|mention|conversation|chat|message|search|note/i.test(all);
};
const MACRO = /\b(macros?|visual basic|vba|run macro|record macro)\b/i;
const OFFICE_ENTER = /^(NameBox|Box|FormulaBar|FontSize)$/;
/** A line that only shows something, whatever words a stranger put into its name: a video in YouTube's results, a chat in the list of WhatsApp Web or Telegram Web. Page and link are judged by their real addresses. */
const shows = (f: Seen): boolean => {
  if (f.lane !== 'desktop' || !/^https:/.test(f.url ?? '')) return false; const h = host(f.url);
  if (h === 'www.youtube.com') return f.role === 'link' && /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{6,20}(&|$)/.test(f.href ?? '');
  if (h === 'web.telegram.org') return f.role === 'link' && /^https:\/\/web\.telegram\.org\/[ak]\/#(-?\d+(_\d+)?|@\w+)$/.test(f.href ?? '');
  return h === 'web.whatsapp.com' && (f.role === 'row' || (f.role === 'button' && norm(f.name) === 'Use here')); // "WhatsApp is open in another window"
};
/** The owner asked for a song, and our own code found the button for it on the page: "Play Kesariya". Nothing in its names may hint at money, sending, deleting or access. */
const plays = (f: Seen, words: string): boolean => { const all = f.labels.map(norm).filter(Boolean); return wants(/\b(play|put on|start|chala\w*|baja\w*|laga\w*)\b/i, words) && all.length > 0 && !red(all.join(' | ')) && /^(shuffle play|play\b|▶)/i.test(all[0]!) && !all.some((l) => l.length > 140 || NEVER.test(l) || /[₹$€£¥]|\b(rs|inr|usd|coins?|credits?|tokens?|bet|win|cash)\b/i.test(l)); };
/** The player's own button of the video in front, for the owner's own sentence about exactly that. "Pause" and "Play" alone are known to do no harm (SAFE); YouTube writes its key behind them. Needed where two videos are to be seen: the media keys of Windows go to whichever played last. */
const pauses = (f: Seen, p: Policy): boolean => { const all = f.labels.map(norm).filter(Boolean), k = /^(pause|play)(?: \(k\)| keyboard shortcut k)?$/i, w = k.exec(all[0] ?? '')?.[1]?.toLowerCase(); return p.by === 'owner' && f.lane === 'desktop' && f.role === 'button' && VIDEO.test(f.url ?? '') && !!w && all.every((l) => k.test(l)) && wants(w === 'pause' ? /\b(paused?|stop|roko|ruko|rok do)\b/i : /\b(play|resume|continue|unpause|chalao|chala do)\b/i, p.ownerText); };
/** The names the buttons of a video player have, on whatever site. The whole name, never a part of it: "Play now for $5" is none. */
export type PlayerWord = 'play' | 'pause' | 'mute' | 'unmute' | 'full' | 'window';
const PLAYER_NAMES: [PlayerWord, RegExp][] = [['play', /^(play|play video|resume)$/i], ['pause', /^pause( video)?$/i], ['mute', /^mute$/i], ['unmute', /^unmute$/i], ['full', /^((enter|go) )?full ?-?screen$/i], ['window', /^((exit|leave) full ?-?screen|non-full ?-?screen)$/i]];
export const playerName = (name: string): PlayerWord | undefined => { const n = norm(name).replace(/ ?\([a-z]\)$/i, ''); return PLAYER_NAMES.find(([, re]) => re.test(n))?.[0]; };
const SAYS: Record<PlayerWord, RegExp> = { play: /\b(play|resume|continue|start|watch|unpause|run|chal\w*|baja\w*)\b/i, pause: /\b(paused?|stop|hold|roko|ruko|rok do)\b/i, mute: PLAYER.m!, unmute: PLAYER.m!, full: PLAYER.f!, window: PLAYER.f! };
/** The same buttons on another site than YouTube, for the owner's own sentence about exactly that: no field, nothing that sends a form, every name of it a known one. */
const plainPlayer = (f: Seen, p: Policy): boolean => { const w = f.labels.map(norm).filter(Boolean).map((l) => (/\)$/.test(l) ? undefined : playerName(l))); return p.by === 'owner' && f.lane === 'desktop' && f.role === 'button' && /^https:/.test(f.url ?? '') && !!w[0] && w.every((x) => x === w[0]) && wants(SAYS[w[0]], p.ownerText); };
/** What pressing this control would do. Same answer whether it is reached by name, by pixel, by Enter or by Space. */
export function pressing(f: Seen): Verdict {
  const desk = f.lane === 'desktop', app = f.app.replace(/\.exe$/i, ''), web = !desk || !!f.url;
  if (f.secret) return GO; // putting the cursor in a field; typing into it is judged separately
  const all = f.labels.map(norm).filter(Boolean), byWord = red(all.join(' | ')), what = `"${all[0] ?? 'a button with no name'}"`;
  if (f.editable) return byWord === 'buy' || byWord === 'delete' ? askRed(byWord, what) : web && all.length && all.some((l) => GENERIC.test(l)) ? ask('unclear', `${what} says it is a text field, but has the name of a button`) : GO; // a page can call any button a text field
  if (desk && (LAUNCH.test(app) || (/^explorer$/i.test(app) && /^run$/i.test(f.title)))) return ask('shell', `${what}: anything chosen here may start a program`);
  if (desk && CODE.test(app) && f.role !== 'tab' && !f.expands) return ask('shell', `${what}: a button in a code editor may run something`);
  if (f.opaque) return ask('unclear', 'I cannot tell what is at this spot');
  const r = byWord ?? (f.href ? red(plain(f.href)) : undefined), sys = desk && (SYSTEM.test(app) || CODE.test(app) || SYSTEM_PKG.test(f.program?.pkg ?? '') || (FRAME.test(app) && SYSTEM_TITLE.test(f.title)));
  if (f.submits === 'search' && !r) return GO;
  if (f.submits) return r ? askRed(r, `${what} submits a form`) : ask('unclear', `${what} submits a form`);
  if (f.href !== undefined && /^https?:/.test(f.href)) { // a real address: follows it
    const inUrl = doing(f.href); // long titles such as "Reply to all posts" are reading material
    if (byWord === 'buy' || byWord === 'delete' || (byWord && all.every((l) => l.split(' ').length <= 3)) || inUrl) return askRed(byWord ?? inUrl!, `link ${what}`);
    return brings(f.href, `link ${what}`) ?? GO; // where it leads is checked by the gate, as an address
  }
  if (r) return askRed(r, what);
  if (desk && harmlessProgram(f.program)) return GO;
  const blank = all.some(generic), one = { group: !sys && all.length > 0, free: keeps(all), trust: !sys && (!desk || !!programId(f.program)) && all.length > 0 && !blank && !all.some((l) => NEVER.test(l)) && all.every((l) => /^[\x20-\x7e]+$/.test(l)) };
  if (f.expands && !(web && blank)) return GO;
  if (/^(check ?box|checkbox|radio( button)?|switch|toggle button)$/i.test(f.role)) return f.inForm ? GO : ask('unclear', `${what} switches something at once`, { group: one.group, free: keeps(all) });
  if (f.role === 'link') return ask('unclear', `${what}: I cannot see where this link leads`, { free: keeps(all) });
  // In a web page anything can call itself a tab or a list line. Through the desktop we only hear what it is called.
  if (NAV.test(f.role) && !(web && (f.claimed || blank || (desk && f.role === 'tab')))) return GO;
  if (all.length && all.every((l) => SAFE.test(l))) return GO;
  return all.length ? ask('unclear', `${what}: I do not know what this does`, one) : ask('unclear', 'a button with no name');
}

/** What our painter may touch in the real Paint: tools, colours, the size of the picture, and its own two files. The rest of Paint asks as always. */
const PAINT_BUTTON = /^(line|rectangle|oval|polygon|text|colou?r picker|(shape )?(outline|fill)|no outline|solid (fill|colou?r)|colou?r ?[12]\b.*|edit colou?rs|font family|font size|richedit control|bold|transparent|pixels|using .+ on canvas|open)$/i, PAINT_KEY = /^(ctrl\+[aeosz]|f12|esc|ctrl\+page(up|down))$/;
/** The name of the picture in a title of Paint, without the sign for "not saved yet", the ending and the word Paint. */
export const pictureIn = (title: string): string => title.replace(/\s+[-–]\s+[^-–]*$/, '').replace(/^[\s*•●]+|[\s*•●]+$/g, '').replace(/\.(?:png|jpe?g|bmp|gif|tiff?)$/i, '').toLowerCase();
const realPaint = (g?: Program): boolean => { const pkg = g?.pkg?.toLowerCase(), path = g?.path?.toLowerCase().replaceAll('/', '\\') ?? ''; return pkg ? pkg === 'microsoft.paint_8wekyb3d8bbwe' : /^[a-z]:\\windows\\system32\\mspaint\.exe$/.test(path); };
function painting(a: Step, f: Seen & { ticket?: { windowId?: string } }, e: Easel): boolean {
  if (f.secret || f.lane !== 'desktop' || !realPaint(f.program)) return false; if (a.do === 'press' && f.role === 'menuitem' && /^(no outline|solid (fill|colou?r))$/i.test(norm(f.name))) return true; // the older Paint shows this list in a window of its own
  if (!e.windows.has(f.ticket?.windowId ?? '')) return false;
  if (e.blind && f.class !== '#32770' && ((a.do === 'press' && (a.button ?? 'left') === 'left' && a.count !== 2) || (a.do === 'keys' && chord(a.chord) === 'enter') || (a.do === 'type' && /^(#?[\da-f]{6}|\d{2,4})$/i.test(a.text)))) return true; // a colour code or a number, nothing else
  const box = f.class === '#32770', name = norm(f.name), same = (s: string) => (f.saveAs ?? '').trim().replace(/^"(.*)"$/, '$1').toLowerCase() === s.toLowerCase();
  if (a.do === 'press') {
    if ((a.button && a.button !== 'left') || (a.count === 2 && (box || f.role === 'button'))) return false;
    if (box && /^(save as|open)$/i.test(f.title)) return f.editable || (f.role === 'button' && /^save as$/i.test(f.title) && name === 'Save' && same(e.save)) || (/^(button|splitbutton)$/.test(f.role) /* with a little arrow in Windows 11 */ && /^open$/i.test(f.title) && name === 'Open' && same(e.open));
    if (name === 'OK') return f.role === 'button' && (!box || /^image properties$/i.test(f.title)); // the size of the picture
    return !box && (PAINT_BUTTON.test(name) || (f.role === 'item' && /^\d{1,3}$/.test(name)) || (!name && /^(pane|group|window)$/.test(f.role)) || (f.editable && /^text edit box$/i.test(name))); // no name: the sheet, or the grey around it
  }
  if (a.do === 'type') return box && f.editable && /^file name:?$/i.test(name) && ((/^save as$/i.test(f.title) && a.text === e.save) || (/^open$/i.test(f.title) && a.text === e.open)); // the exact name, also when it has a number in it
  if (a.do !== 'keys') return false; const k = chord(a.chord); if (PAINT_KEY.test(k)) return k === 'ctrl+s' ? !box && !!e.save && pictureIn(f.title) === pictureIn(`${e.save.split(/[\\/]/).pop()!} - Paint`) : !box || k === 'ctrl+a'; // saving over a file: only when it is the one we paint
  return !box && ((k === 'enter' && /^(edit|textbox|combo|item)$/.test(f.role) && !/^text edit box$/i.test(name)) || (/^([a-z]|\d|tab)$/.test(k) && (/^(combo|item)$/.test(f.role) || (f.editable && /^(font (family|size)|richedit control)$/i.test(name))))); // the font
}

export function review(a: Step, f: Seen, p: Policy): Verdict {
  const desk = f.lane === 'desktop', app = f.app.replace(/\.exe$/i, ''), calm = desk ? harmlessProgram(f.program) : undefined;
  const own = (u?: string) => { try { const h = new URL(u!); return /^((.+\.)?localhost$|127\.|\[::1\]|\[::\]|\[::ffff:7f|0\.0\.0\.0)/.test(h.hostname) && h.port === String(p.ownPort); } catch { return false; } };
  if (own(f.url) || (a.do === 'open' && own(a.url)) || (desk && a.do !== 'app' && !(a.do === 'window' && a.what === 'desktop') && OWN_APP.test(app)) || (desk && BROWSERS.test(app) && !f.url && OWN_TITLE.test(f.title) && !(a.do === 'window' && a.what === 'desktop'))) return { level: 'block', why: 'Jarvis never operates its own page.' };
  if (a.do === 'open') {
    if (/^ms-settings:[\w-]*$/.test(a.url)) return GO; let u: URL; try { u = new URL(a.url); } catch { return { level: 'block', why: 'That is not an address.' }; }
    if (!/^https?:$/.test(u.protocol) || (desk && u.protocol !== 'https:') || u.username || u.password) return { level: 'block', why: 'Only normal web addresses can be opened.' };
    const r = a.built ? undefined : red(plain(u.pathname + u.search));
    const v = r === 'delete' || r === 'buy' ? askRed(r, a.url) : !a.built && doing(a.url) ? askRed(doing(a.url)!, a.url) : GO; if (v.level !== 'go') return v; // paying and deleting keep their own, stronger question
    const file = a.built ? undefined : brings(a.url, 'this address'); if (file) return file;
    if (p.by !== 'owner' && nearby(u.hostname) && !said(p.ownerText, u.hostname) && !said(p.ownerText, u.host)) return ask('unclear', `${u.host} is on this computer or in your home network, and you did not name it`);
    return GO;
  }
  if (a.do === 'app') {
    const name = f.name || a.name, named = [name, ...appNames(name)].some((n) => said(p.ownerText, n));
    if (RUNS.test(name)) return p.by === 'owner' && named ? GO : ask('shell', `${name} can run commands or change this computer`);
    return named || said(p.ownerText, name.replace(ENDING, '')) || PLAIN_APPS.test(name) ? GO : ask('unclear', `you did not say the name ${name}`, { free: true });
  }
  if (a.do === 'focus') return GO;
  // Only a plain file on this computer: not one on another computer (\\\\host), not a relative or hidden name.
  if (a.do === 'path' && (a.path === 'shell:RecycleBinFolder' || /^[a-z]:[\\/]([^:*?"<>|{]*[\\/])?$/i.test(a.path))) return GO; // "\\" at the end: a folder, only shown. The helper checks that it is one
  if (a.do === 'path') return /^[a-z]:[\\/][^:*?"<>|]*$/i.test(a.path) && /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|jpe?g|png|gif|webp|mp4|mp3|wav|mkv|odt|ods|epub)$/i.test(a.path) ? GO : ask('unclear', `opens ${a.path}`);
  if (a.do === 'window') return a.what !== 'close' ? GO : p.by === 'owner' || calm ? GO : ask('unclear', `closes "${f.title}"`);
  if (desk && offLimits(f)) return { level: 'block', why: `${f.app} is off limits for screen control.` };
  if (p.easel && painting(a, f, p.easel)) return GO;
  if (a.do === 'scroll') return GO;
  if (a.do === 'type') {
    if (f.secret) return { level: 'handoff', why: 'Only you type passwords and codes.' };
    if (!f.editable) return { level: 'block', why: 'No text field has the cursor. Loose letters would act as shortcuts.' };
    if (secretText(a.text)) return { level: 'handoff', why: 'This looks like a card number or key. Please type it yourself.' };
    if (/[\n\t\r]/.test(a.text) && !f.multiline) return { level: 'block', why: 'Enter and Tab must be separate steps here.' };
    const who = a.text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+|https?:\/\/[^\s"')]+|\+?\d[\d ()-]{7,}\d/g)?.find((v) => !said(p.ownerText, v)); if (who) return ask('send', `"${who}" did not come from you`);
    // Notepad and WordPad: a document Jarvis did not begin is the owner's. Their own words still go to the cursor. Nothing of theirs is replaced, and nobody else writes there, without a yes. The question never repeats what stands there.
    if (p.paper?.here && p.paper.whose === 'other') { if (a.into ? a.replace !== false : p.marked) return ask('unclear', 'this would replace text in a document of yours that I did not write'); if (p.by !== 'owner') return ask('unclear', 'this writes into a document of yours that I did not begin'); }
    // Word and Excel: replacing what is already in the document or a cell asks, tied to that exact overwrite.
    const size = desk && OFFICE.test(app) && p.by === 'owner' && f.automationId === 'FontSize' && /^\d{1,2}(\.\d)?$/.test(a.text); // like Bold: how the letters look, on the owner's word. No text is lost
    const label = desk && f.class === '#32770' && /^save as$/i.test(f.title) && /^file name:?$/i.test(f.name) && wants(SAVE, p.ownerText); // only the name in the window for saving: nothing is lost by another one, and "Save" is judged by itself
    if (desk && OFFICE.test(app) && !goes(f) && !size && !label) {
      const now = (f.value ?? '').trim(), over = a.into ? a.replace !== false : p.marked || (a.replace !== false && !f.deep); // words that go to the cursor take nothing away, unless text is marked
      if (over && now && (now !== a.text.trim() || (p.marked && !a.into))) return ask('unclear', `this would overwrite "${one(now, 80)}"`);
      if (over && f.unread) return ask('unclear', 'I cannot read what stands there now, and this would overwrite it');
      if (/^excel$/i.test(app) && p.by !== 'owner' && !ownWords(p.ownerText, a.text) && formula(a.replace === false || !a.into ? (f.value ?? '') + a.text : a.text)) return ask('unclear', 'this is a formula you did not say, and a formula can send or fetch things');
    }
    if (desk && OFFICE.test(app) && a.into && f.role === 'document' && p.by !== 'owner' && f.unread) return ask('unclear', 'I cannot read what stands in this document, and this adds to the end of it');
    if (desk && OFFICE.test(app) && a.into && f.role === 'document' && !(f.deep && p.by === 'owner') && (f.value ?? '').trim()) return ask('unclear', `this adds to the end of a document that already says "${one(f.value!.trim(), 80)}"`, { free: true });
    return GO;
  }
  if (a.do === 'drag') {
    if (!desk || !f.within) return ask('unclear', 'it drags something from one place to another');
    // In a text a drag marks. Where text is marked already it moves that text to another place, and in a document of the owner nobody else does either without a yes.
    if (f.editable && p.marked) return ask('unclear', 'text is marked here, and this drag can move it'); if (p.paper?.here && p.paper.whose === 'other' && p.by !== 'owner') return ask('unclear', 'this marks or moves text in a document of yours that I did not begin');
    if (/^mspaint$/i.test(app) || calm || (LOCAL.test(app) && f.editable)) return GO; // drawing, marking text
    return ask('unclear', `it drags ${f.name ? `"${f.name}"` : 'what is at this spot'}`);
  }
  if (a.do === 'press') {
    if (desk && (MACRO.test(f.name) || /^(Macros|MacroRecord|VisualBasic|RunMacro)$/i.test(f.automationId ?? ''))) return { level: 'block', why: 'I do not run macros.' };
    if (desk && OFFICE.test(app) && (f.automationId === 'FileClose' || /^(close|close workbook)$/i.test(norm(f.name)))) return ask('unclear', `closing "${f.name || 'this workbook'}" can lose unsaved work`);
    if (p.paper?.whose === 'other' && f.role === 'button' && /^replace( all)?$/i.test(norm(f.name))) return ask('unclear', 'this replaces text in a document of yours that I did not write'); // asked every time: no "always allow" for it
    // A click by pixel, including one chosen from a window picture, is never shown to be safe. The yes is tied to that exact point.
    if ('x' in a.at) return ask('unclear', desk && /^(whatsapp(\.root)?|telegram|ms-teams|msteams|teams)(\.exe)?$/i.test(f.app) ? 'a point click in this chat app is not shown to be safe' : 'a click from a picture is not shown to be safe');
    if (desk && !a.button && a.count !== 2 && LOCAL.test(app) && f.class === '#32770' && /^save as$/i.test(f.title) && f.role === 'button' && norm(f.name) === 'Save' && wants(SAVE, p.ownerText) && plainSave(f.saveAs)) return GO;
    if (desk && !a.button && a.count !== 2 && f.class === '#32770' && /^confirm save as$/i.test(f.title) && f.role === 'button' && norm(f.name) === 'No') return GO; // keeps the old file
    if (a.button === 'right') return f.opaque ? ask('unclear', 'I cannot tell what is at this spot') : GO;
    if (a.count === 2 && !f.editable) return ask('unclear', `opens "${f.name || 'something without a name'}"`, { free: !red(f.labels.join(' | ')) && !(desk && (SYSTEM.test(app) || CODE.test(app) || LAUNCH.test(app))) && keeps(f.labels.map(norm).filter(Boolean)) });
    if (p.by === 'owner' && a.is && f.url && a.count !== 2 && f.role === 'button' && !f.submits && (plays(f, p.ownerText) || pauses(f, p) || plainPlayer(f, p))) return GO;
    return a.shows && a.count !== 2 && shows(f) ? GO : pressing(f);
  }
  const k = chord(a.chord);
  if (desk && CODE.test(app) && !CODE_KEYS.test(k)) return k === 'space' && f.editable ? GO : ask('shell', `${k} here may run something`);
  if (p.paper?.whose === 'other') { // see typing: saving over it, taking the marked text away, and anybody else marking all of it or changing it
    if (k === 'ctrl+s') return ask('unclear', 'this saves over a document of yours that I did not write', { free: wants(SAVE, p.ownerText) });
    if (p.paper.here && p.marked && WRITES.test(k)) return ask(/^(ctrl\+x|(ctrl\+)?(backspace|delete))$/.test(k) ? 'delete' : 'unclear', 'this takes away the marked text of a document of yours that I did not write');
    if (p.paper.here && p.by !== 'owner' && (k === 'ctrl+a' || WRITES.test(k) || /^ctrl\+[zy]$/.test(k))) return ask('unclear', k === 'ctrl+a' ? 'this marks all the text of a document of yours that I did not write' : 'this changes a document of yours that I did not begin');
  }
  if (calm?.keys?.test(k) && (k === 'enter' || k === 'space' || k === 'delete' ? f.role === 'none' : true)) return GO;
  if (KEYS.test(k) || playerKey(k, f, p) || (k === 'ctrl+n' && desk && p.paper?.tabs)) return GO; // in the Notepad with tabs Ctrl+N is "New tab", as Ctrl+T in a browser. In an older Notepad it throws the open document away: asked there
  if ((k === 'ctrl+shift+n' || k === 'ctrl+shift+p') && p.by === 'owner' && desk && BROWSERS.test(app) && (p.veiled || wants(MASKED, p.ownerText))) return GO; // the owner's own "open incognito", in a browser: a new, empty window. Or one more of them from a private window, for the page the owner asked for there
  if (k === 'ctrl+shift+t' && p.by === 'owner' && desk && BROWSERS.test(app) && wants(REOPEN, p.ownerText)) return GO; // the owner's own "reopen the closed tab", in a browser: it loads a page the owner had open, as Alt+Left does
  if (desk && !f.url && !BROWSERS.test(app)) { // the owner said "save", "copy" or "paste", and this is what those words mean
    const own = p.by === 'owner'; if ((k === 'ctrl+s' && (own || LOCAL.test(app)) && wants(SAVE, p.ownerText)) || (/^(ctrl\+shift\+s|f12)$/.test(k) && LOCAL.test(app) && wants(SAVE, p.ownerText))) return GO;
    if (f.editable && ((k === 'ctrl+v' && (own || LOCAL.test(app)) && wants(PASTE, p.ownerText)) || (own && /^ctrl\+[xy]$/.test(k)))) return GO;
    if (own && k === 'alt+f1' && /^excel$/i.test(app) && wants(/\b(chart|graph)\b/i, p.ownerText)) return GO; // Excel's own key for "a chart of what is marked": it is laid on top, no cell changes
    if (inFolder(f) && (/^(ctrl\+shift\+n|f2)$/.test(k) || (k === 'enter' && f.editable && p.naming))) return GO; // a new folder, and the name just written
  }
  if ((k === 'backspace' || k === 'delete') && desk && f.editable && OFFICE.test(app) && !goes(f) && (p.marked || p.by !== 'owner') && ((f.value ?? '').trim() || f.unread)) return ask('delete', p.marked ? 'this deletes the marked text' : `this deletes something in ${f.name ? `"${one(f.name, 60)}"` : 'the document'}`);
  if (k === 'backspace' || k === 'delete') return f.editable ? GO : ask('delete', `${k} outside a text field`);
  if (desk && OFFICE.test(app) && (k === 'alt+f8' || MACRO.test(k))) return { level: 'block', why: 'I do not run macros.' };
  if (k === 'enter' || k === 'space') {
    if (desk && (LAUNCH.test(app) || (/^explorer$/i.test(app) && (/^run$/i.test(f.title) || /address/i.test(f.name))))) return ask('shell', 'Enter here starts whatever is typed');
    if (desk && OFFICE.test(app) && k === 'enter' && (OFFICE_ENTER.test(f.automationId ?? '') || /^(name box|formula bar|font size|schriftgrad)$/i.test(f.name))) return GO;
    if (desk && k === 'enter' && p.by === 'owner' && /^winword$/i.test(app) && f.role === 'document' && f.editable && !goes(f) && !p.marked) return GO; // the text of a letter: a new line, and nothing leaves. Over text that was just marked it would take that away
    if (desk && k === 'enter' && p.by === 'owner' && /^excel$/i.test(app) && f.editable && f.automationId === 'CellEdit' && !p.marked) return ask('unclear', 'Enter writes this into the cell', { free: true }); // writing over something that stands there was asked about when it was typed
    if (k === 'enter' && onSlide(f, p, desk, app)) return ask('unclear', 'Enter starts the next point on the slide', { free: true });
    // The window of Windows for opening and saving, in an Office program: Enter there opens or saves a file and sends nothing. It still asks, but not as if a message left (laptop, 28 Dec 2026).
    if (desk && k === 'enter' && OFFICE.test(app) && f.role !== 'document' && ((/^(?:1148|1001)$/.test(f.automationId ?? '') && /^file name:?$/i.test(f.name)) || (f.class === '#32770' && /^save as type:?$/i.test(f.name)))) return ask('unclear', 'Enter opens or saves the file with this name');
    if (k === 'space' && f.editable) return GO; if (!f.editable) return pressing(f.role === 'none' ? { ...f, opaque: true } : f); if (f.search) return GO;
    return ask('send', `Enter in "${f.name || 'this field'}" may send it`);
  }
  if (k === 'ctrl+enter' && onSlide(f, p, desk, app)) return ask('unclear', 'Ctrl+Enter goes to the next text field of the slide', { free: true });
  if (/^ctrl\+enter$/.test(k)) return ask('send', 'Ctrl+Enter usually sends');
  if (k === 'ctrl+shift+d' && desk && p.by === 'owner' && !p.marked && /^powerpnt$/i.test(app) && wants(/\b(copy|duplicate|same|again|repeat)\b.*\bslide|\bslide\b.*\b(copy|duplicate|again)\b/i, p.ownerText)) return ask('unclear', 'this makes a copy of the slide', { free: true });
  if (k === 'f2' && desk && p.by === 'owner' && /^excel$/i.test(app)) return ask('unclear', 'F2 opens the cell', { free: true });
  return ask('unclear', `shortcut ${k}`, { free: KEY_FREE.test(k) });
}

const RISK: Partial<Record<ActionKind, 2 | 3>> = { buy: 3, delete: 3, shell: 3, secret: 3 };
const title = (a: Step, f: Fact & { ticked?: boolean }): string => { const on = `"${one(f.name) || 'something without a name'}"`, there = one(f.title); switch (a.do) {
  case 'press': return `${a.button === 'right' ? 'Right-click' : a.count === 2 ? 'Double-click' : f.ticked === undefined ? 'Press' : f.role === 'radio' ? 'Choose' : f.ticked ? 'Untick' : 'Tick'} ${on}`; case 'type': return `Type into ${on}`; case 'keys': return `Press ${chord(a.chord)}`; case 'scroll': return 'Scroll';
  case 'open': return `Open ${a.url.replace(/\s+/g, ' ')}`; case 'app': return `Open ${one(a.name)}`; case 'path': return `Open ${a.path.replace(/\s+/g, ' ')}`; case 'focus': return `Switch to ${there}`; case 'drag': return `Drag ${on}${'x' in a.from && 'x' in a.to ? ` from ${Math.round(a.from.x)},${Math.round(a.from.y)} to ${Math.round(a.to.x)},${Math.round(a.to.y)}` : ''}`; case 'window': return a.what === 'desktop' ? 'Show desktop' : a.what in PLACE ? `Move ${there} ${PLACE[a.what]}` : `${{ min: 'Minimise', max: 'Maximise', restore: 'Restore', close: 'Close' }[a.what as 'min']} ${there}`; } };
const PLACE: Record<string, string> = { left: 'to the left half', right: 'to the right half', top: 'to the top half', bottom: 'to the bottom half', topleft: 'to the top left corner', topright: 'to the top right corner', bottomleft: 'to the bottom left corner', bottomright: 'to the bottom right corner', center: 'to the middle', next: 'to the other screen' };
export const describe = title;
/** The gate's view of one step. Everything here comes from code and from what is really on screen. */
const named = (words: string, f: Fact): boolean => { const app = f.app.replace(/\.exe$/i, ''), tail = f.title.split(/ [-–—|] /).pop()!.trim(); return [app, tail, ...appNames(tail)].some((n) => n.length > 2 && said(words, n)) || /\b(this|that|the) (app|window|form|page|field|box|document|note|chat)\b/i.test(words); };
/** The window shows a document of the owner in an editor. What stands in it is not repeated in a question: questions are kept, and the owner has it before their eyes. The yes is still tied to it. */
export const theirs = (p: Policy): boolean => !!p.paper && p.paper.whose !== 'mine';
export function gateAction(a: Step, f: Seen, v: Extract<Verdict, { level: 'go' | 'ask' }>, p: Policy): GateAction {
  const place = [f.url ?? (theirs(p) ? '' : one(f.title)) /* a note that was never saved has its first words as the title of the window (Windows 11) */, one(f.app)].filter(Boolean).join(' · '), kind: ActionKind = v.level === 'ask' ? v.kind : a.do === 'open' ? 'external' : 'local';
  const web = host(f.url), mine = p.by === 'owner' || (a.do === 'type' && ownWords(p.ownerText, a.text) && a.text.length <= (p.ownLeft ?? Infinity));
  // A button can carry two names: one that is read out and one that is seen. The question tells both.
  const other = a.do === 'press' ? [...new Set(f.labels.slice(1).map((l) => one(l)))].filter((l) => /\p{L}/u.test(l) && !norm(f.name).toLowerCase().includes(norm(l).toLowerCase())) : [];
  const g: GateAction = {
    tool: 'screen', args: { step: a, lane: f.lane, app: f.app, on: f.name }, risk: v.level === 'go' ? 1 : (RISK[kind] ?? 2), kind, reversible: v.level === 'go',
    preview: [title(a, f), v.level === 'ask' && other.length > 0 && `It also says: ${other.map((l) => `"${l}"`).join(', ')}`, place && `In: ${place}`, a.do === 'type' && `Text: ${block(a.text)}`, v.level === 'ask' && `Why I ask: ${one(v.why, 400)}`, v.level === 'ask' && f.content && !theirs(p) && `Filled in now:\n${f.content}`].filter(Boolean).join('\n'),
    // Same control, same page, same filled-in content, or the yes does not count.
    binding: JSON.stringify([f.app, f.url ?? '', f.title.replace(/^[*•]?\s*(\(\d+\+?\)\s*)?/, ''), f.id, f.role, f.labels, f.href ?? '', f.program?.pkg ?? '', f.program?.path ?? '', v.level === 'ask' ? (f.content ?? '') : '']),
  };
  if (a.do === 'open' && !a.built && /^https?:/.test(a.url)) { g.flow = { egress: true }; g.target = { url: a.url }; }
  else if (a.do === 'press' && f.href && /^https?:/.test(f.href) && host(f.href) !== web) { g.flow = { egress: true }; g.target = { url: f.href }; g.kind = v.level === 'ask' ? kind : 'external'; }
  else if (a.do === 'type' && !mine && (f.lane === 'browser' || f.url || BROWSERS.test(f.app.replace(/\.exe$/i, '')))) { g.flow = { egress: true }; if (web) g.target = { site: web }; }
  // A program can send what is typed into it. When the words are not the owner's, and the owner did not name this program, the gate asks once private data is in use.
  else if (a.do === 'type' && !mine && f.lane === 'desktop' && !LOCAL.test(f.app.replace(/\.exe$/i, '')) && !harmlessProgram(f.program) && !(p.naming && inFolder(f)) && !named(p.ownerText, f)) g.flow = { egress: true };
  return g;
}
