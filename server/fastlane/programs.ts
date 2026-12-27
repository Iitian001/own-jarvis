/** Sentences about programs, windows, folders and text on the laptop itself: "save it as notes", "notepad ko left me karo", "downloads kholo". Same rule as the rest of the lane: every word is explained, or the sentence goes on to the model. */
import { BROWSERS, type WindowDo } from '../screen/types.ts';
import { figure, type Act, type Ctx, type Hit } from './grammar.ts';
import { asSaid, pick } from './text.ts';

const act = (acts: Act[], tag: string, say?: string): Hit => ({ kind: 'do', lane: 'instant', acts, tag, ...(say ? { say } : {}) });
/** The sentence belongs here, but it says more than these rules understand. */
type Out = Hit | undefined;
const DO = '(?:karo|karna|kar do|kardo|kar de|kar dena)', IN = '(?:me|mein|main|par|pe)', IT = '(?:it|this|that|isko|ise|isse|ye|yeh)';
const MORE = /\b(and|then|aur|phir|if|unless|except|after)\b/;
/** Programs in which "save it" and "undo" mean the document in front. */
export const PAPER = /^(notepad|wordpad|winword|excel|powerpnt|mspaint|testapp)(\.exe)?$/i;
const FOLDER = '(desktop|documents?|downloads?|pictures?|music|videos?)', full = (f: string): string => ({ document: 'Documents', download: 'Downloads', picture: 'Pictures', video: 'Videos' })[f] ?? f[0]!.toUpperCase() + f.slice(1);
/** A name Windows takes for a file or a folder, and that cannot reach another place. */
const okName = (s: string): boolean => /^[^\\/:*?"<>|\p{Cc}]{1,100}$/u.test(s) && !/^[. ]|[. ]$/.test(s);
/** "save it as a pdf", "as my template": a kind of file, not a name. */
const KIND = /^(?:(?:new|word|pdf|text|excel|image|picture|separate|plain) )*(?:pdf|word|docx?|txt|text|template|image|picture|photo|jpe?g|png|draft|file|document|copy|backup|version|format|default|own|one)s?(?: (?:file|document|copy|version|format))?$/i;
/** "as the same name", "as the original": that points at a file that is there already. */
const SAME = /^(same|other|new|first|last|previous|original|usual|current|old|different|final|latest|next)\b/i;
const THIS = /^(this|it|that|the window|this window|the current window|window|isko|ise|ye|yeh|is window)$/;
/** "left", "the right half of the screen", "top left corner", "beech". */
export const place = (s: string): WindowDo | undefined => {
  const w = s.replace(/^the /, '').replace(/ of (the |my )?(screen|display|monitor)$/, '').replace(/ (half|side|corner|taraf|edge|hisse|hisse me)$/, ''), LEFT = /^(left|baye|bayi|baen)$/, RIGHT = /^(right|daye|dayi|daen)$/;
  if (LEFT.test(w)) return 'left'; if (RIGHT.test(w)) return 'right'; if (/^(top|upar)$/.test(w)) return 'top'; if (/^(bottom|neeche|niche)$/.test(w)) return 'bottom'; if (/^(middle|center|centre|beech|bich)$/.test(w)) return 'center';
  if (/^(other|second|next|dusri|doosri|dusre) (screen|monitor|display)$/.test(w)) return 'next'; const c = /^(top|upper|bottom|lower|upar|neeche) (left|right)$/.exec(w); return c ? (`${/top|upper|upar/.test(c[1]!) ? 'top' : 'bottom'}${c[2]!}` as WindowDo) : undefined;
};

export function programs(t: string, raw: string, x: Ctx, opening: (what: string, x: Ctx) => Hit): Out {
  let m!: RegExpExecArray; const R = (re: string | RegExp): boolean => { const k = (typeof re === 'string' ? new RegExp(`^(?:${re})$`) : re).exec(t); if (k) m = k; return !!k; };
  const others = x.open.filter((w) => !w.mine), front = others[0], folderInFront = front?.app.toLowerCase() === 'explorer.exe', paper = !!front && PAPER.test(front.app);
  /** The window of this name. Several of one program: the one used last. */
  const window = (name: string): Ctx['open'][number] | undefined => { const p = pick(name.replace(/^the /, '').replace(/ (window|app)$/, ''), x.open); return p.kind === 'one' ? p.item : p.kind === 'many' && p.items.every((i) => i.app === p.items[0]!.app) ? p.items[0] : undefined; };
  /** Steps that bring a program to the front, started if it is not there. Nothing else counts: not a web page, not a file. */
  const bring = (name: string): Act[] | undefined => { const w = window(name); if (w) return [{ do: 'focus', windowId: w.hwnd }]; const h = opening(name, x); return h?.kind === 'do' && h.acts.length === 1 && ['app', 'front'].includes(h.acts[0]!.do) ? h.acts : undefined; };

  /** Before the first letter. What a program shows when it comes to the front is the owner's, also when it was running already: tabs of last time, a file that was open. So Jarvis first makes sure of a new, empty document (plan.ts, 'blank'). Words for "here" bring nothing forward and go to the cursor. */
  const blank = (a: Act[]): Act[] => (a.length ? [{ do: 'blank' }] : []);

  /* ---------- text and clipboard ---------- */
  if (R(`copy(?: (?:${IT}|the selection|the text))?|(?:${IT} )?copy ${DO}`)) return act([{ do: 'keys', chord: 'ctrl+c' }], 'copy');
  if (R(`paste(?: (?:${IT}|here|it here))?|(?:(?:${IT}|yaha|yahan|idhar) )?paste ${DO}`)) return act([{ do: 'keys', chord: 'ctrl+v' }], 'paste');
  if (R(`cut(?: (?:${IT}|the selection|the text))?|(?:${IT} )?cut ${DO}`) && !(front && BROWSERS.test(front.app))) return act([{ do: 'keys', chord: 'ctrl+x' }], 'cut');
  if (R(`select (?:all|everything)(?: the text)?|(?:sab|sab kuch|pura) select ${DO}`)) return act([{ do: 'keys', chord: 'ctrl+a' }], 'select');
  if (R(`(?:select|copy) (?:all|everything|all the text)(?: and copy(?: it)?)?|(?:sab|sab kuch|pura) copy ${DO}`)) return act([{ do: 'keys', chord: 'ctrl+a' }, { do: 'keys', chord: 'ctrl+c' }], 'copy');
  if (paper && R(`(undo|redo|unto(?= (?:that|it)$))(?: ${IT})?|(?:${IT} )?(undo|redo) ${DO}`)) return act([{ do: 'keys', chord: (m[1] ?? m[2]) === 'redo' ? 'ctrl+y' : 'ctrl+z' }], 'undo'); // "undo that" comes back as "unto that" now and then
  if (R(`copy (?:everything|all|all the text|the text) (?:from|in) (.+?) (?:to|into|and paste (?:it )?(?:in|into)) (.+)`) || R(`(.+?) (?:se|ka|me se) (?:sab|sab kuch|pura text|text) copy (?:karke|kar ke|karo aur) (.+?) ${IN} paste ${DO}`)) {
    const a = bring(m[1]!), b = bring(m[2]!); return a && b ? act([...a, { do: 'keys', chord: 'ctrl+a' }, { do: 'keys', chord: 'ctrl+c' }, ...b, { do: 'keys', chord: 'ctrl+v' }], 'paste') : null; }
  if (R(`paste (?:(?:${IT}) )?(?:in|into) (.+)`) || R(`(?:${IT} )?(.+?) ${IN} paste ${DO}`)) { const b = bring(m[1]!); return b ? act([...b, { do: 'keys', chord: 'ctrl+v' }], 'paste') : null; }
  const words = (s: string): string | undefined => { const text = asSaid(raw, s, !/ (?:end|bottom|underneath|it|that|them|this)$/.test(t) || t.endsWith(s)); return MORE.test(s) && /\b(send|save|delete|close|open|press|click|bhejo|then|phir)\b/.test(s) ? undefined : text.replace(/^(["“])(.+)(["”])$/s, '$2'); };
  /** "write a letter to my boss" is work for the model. "type" is always meant word for word, and so is a whole sentence: "write the rooms are booked". */
  const literal = (verb: string, s: string): boolean => verb === 'type' || ((!/^(a|an|the|my|some|something|me|down|about|in|to|for|code|how)\b/.test(s) && !/\babout\b/.test(s)) || (/^(?:the|my|a|an) (?:[\p{L}\d'-]+ ){1,4}?(?:is|are|was|were|will|has|have|had|can|cannot|must|should)\b/u.test(s) && !/\b(?:that|which|who|about|saying|to say|how|why|what)\b/.test(s)));
  // "add call the bank at the end", "write pay the driver under it": on a line of its own after everything that stands there.
  if (paper && R(`(?:add|write|type|put|append) (.+) (?:(?:at|to) the (?:very )?(?:end|bottom)|under (?:it|that|them|this)|below (?:it|that|this)|underneath)`) && literal(/^type\b/.test(t) ? 'type' : 'write', m[1]!)) { const text = words(m[1]!), word = /^(?:winword|word)(?:\.exe)?$/i.test(front!.app); if (!text || /^(?:it|that|this|the|them)\b/.test(m[1]!)) return undefined; return act(word ? [{ do: 'office', app: 'word', act: 'type', text }] : [{ do: 'keys', chord: 'ctrl+end' }, { do: 'type', text: '\n', replace: false }, { do: 'type', text }], 'type'); }
  // "open notepad and type hello then save it as notes": three steps that exist, in order. Only the plain editors, whose new document Jarvis begins itself; the name follows the rules of "save it as".
  if (R(`(?:open|launch|start) (.+?)(?: and then| and| then)? (type|write) (.+?) (?:and then|then|and) save(?: ${IT}| the file| the document| the note)? (?:as|with the name) (.+?)(?: (?:in|to|on|into) (?:the |my )?${FOLDER}(?: folder)?)?`) && /^(?:the |my )?(?:notepad|note pad|wordpad|word pad|editor|text editor)$/.test(m[1]!) && literal(m[2]!, m[3]!)) {
    const a = bring(m[1]!), text = asSaid(raw, m[3]!).replace(/^(["“])(.+)(["”])$/s, '$2'), name = asSaid(raw, m[4]!).replace(/^["“'](.+)["”']$/, '$1'), word = /^(an?|my|the) (.+)$/i.exec(name);
    if (!a || !text || MORE.test(m[3]!) || MORE.test(name) || !okName(name) || KIND.test(name) || (word && (KIND.test(word[2]!) || (!/^my$/i.test(word[1]!) && (!m[5] || SAME.test(word[2]!)))))) return null;
    return act([...a, ...blank(a), { do: 'type', text }, { do: 'saveAs', name, ...(m[5] ? { folder: full(m[5]) } : {}) }], 'save'); }
  if (R(`(?:open|launch|start) (.+?) (type|write) (.+)`) && (/[,;.]\s*(?:type|write)\b/i.test(raw) || /^(?:microsoft |ms )?(?:word|notepad|wordpad)$/.test(m[1]!)) && literal(m[2]!, m[3]!)) { const a = bring(m[1]!), text = a && words(m[3]!); if (a && text) return act([...a, ...blank(a), { do: 'type', text }], 'type'); } // "open Word, write dear Priya": only a comma stood between them
  if (R(`(?:open|launch|start) (.+?) (?:and|and then|then) (type|write) (.+)`) || R(`(.+?) (?:kholo|khol do|khol kar|kholkar|khol ke|open karo) (?:aur |and )?(?:(?:usme|isme|us me) )?(type|likho) (.+)`)) { if (!literal(m[2]!, m[3]!)) return undefined; const a = bring(m[1]!), text = words(m[3]!); return a && text ? act([...a, ...blank(a), { do: 'type', text }], 'type') : null; }
  if (R(`(yaha|yahan|idhar) (.+) (?:likho|likh do|type ${DO})`) || R(`(.+?) ${IN} (.+) (?:likho|likh do|type ${DO})`) || R(`(?:open )?(.+?) (?:kholo|khol ke|kholkar|khol kar) (?:aur |and )?(?:(?:usme|isme) )?(.+) (?:likho|likh do)`)) {
    const here = /^(yaha|yahan|is|isi|idhar)$/.test(m[1]!), a = here ? [] : bring(m[1]!); if (!a) return undefined; if (MORE.test(m[2]!)) return null; return act([...a, ...blank(a), { do: 'type', text: asSaid(raw, m[2]!) }], 'type'); }
  if (R(`type (.+) (?:in|into|on) (.+)`) && !MORE.test(m[1]!)) { const w = window(m[2]!); if (w) return act([{ do: 'focus', windowId: w.hwnd }, { do: 'blank' }, { do: 'type', text: asSaid(raw, m[1]!) }], 'type'); }

  /* ---------- saving ---------- */
  const DOC = `(?:${IT}|(?:this |the |my )?(?:file|document|note|notes|work|text|drawing|picture))`;
  if (paper && R(`save(?: ${DOC})?|(?:(?:${DOC}|is file ko) )?save ${DO}`)) return act([{ do: 'save' }], 'save');
  if (paper) {
    let name = '', dir: string | undefined; if (R(`save(?: ${DOC})? (?:in|to|on|into) (?:the |my )?${FOLDER}(?: folder)? (?:as|with the name) (.+)`) || R(`(?:${IT} |file )?${FOLDER} (?:folder )?${IN} (.+?) (?:naam|name) (?:se|ke saath) save ${DO}`)) { dir = m[1]; name = m[2]!; } else if (R(`save(?: ${DOC})? (?:as|with the name) (.+?)(?: (?:in|to|on|into) (?:the |my )?${FOLDER}(?: folder)?)?`) || R(`(?:(?:${IT}|file|is file ko) )?(.+?) (?:naam|name) (?:se|ke saath) save ${DO}`)) { name = m[1]!; dir = m[2]; }
    // "as house in the Goa folder": a folder was named, so it never becomes part of the name of the file. One that Jarvis does not know is not guessed.
    const inIt = dir ? null : /^(.+?) (?:in|into|inside) (?:the |my )?(?:folder (?:called |named )?(.+)|(.+?) folder)$/.exec(name); let there: string | undefined; if (inIt) { const l = x.files.filter((f) => /[\\/]$/.test(f.path) && f.names[0]!.toLowerCase() === (inIt[2] ?? inIt[3])!); if (l.length !== 1) return null; there = l[0]!.path; name = inIt[1]!; }
    if (name) { name = asSaid(raw, name).replace(/^["“'](.+)["”']$/, '$1'); if (MORE.test(name) || !okName(name) || KIND.test(name)) return null; const word = /^(an?|my|the) (.+)$/i.exec(name); if (word && (KIND.test(word[2]!) || (!/^my$/i.test(word[1]!) && (!dir || SAME.test(word[2]!))))) return null; return act([{ do: 'saveAs', name, ...(there ? { folder: there } : dir ? { folder: full(dir) } : {}) }], 'save'); }
  }

  /* ---------- folders ---------- */
  const KHOLO = '(?:kholo|khol do|khol|open karo|open kar do|dikhao|dikha do)', OPEN = '(?:open|show|show me|go to|open up)', sep = /[\\/]$/;
  if (R(`${OPEN} (?:the |my )?(?:${FOLDER}) folder|${OPEN} (?:the |my )?(downloads?|documents|pictures)|(?:mera |mere |my )?${FOLDER} (?:folder |wala folder )?${KHOLO}`) && !/^(?:music|videos?|desktop) (?!folder)/.test(t)) return act([{ do: 'folder', name: full((m[1] ?? m[2] ?? m[3])!) }], 'open');
  if (R(`${OPEN} (?:the |my )?(?:recycle|dust) ?bin|recycle ?bin ${KHOLO}`)) return act([{ do: 'path', path: 'shell:RecycleBinFolder' }], 'open');
  if (R(`${OPEN} (?:the |my )?(.+?) folder|(.+?) folder ${KHOLO}|${OPEN} (?:the |my )?folder (?:called |named )?(.+)`)) { const p = pick((m[1] ?? m[2] ?? m[3])!, x.files.filter((f) => sep.test(f.path))); if (p.kind === 'one') return act([{ do: 'path', path: p.item.path }], 'open'); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.path) }; }
  const NEW = '(?:make|create|add) (?:me )?(?:a |an |one )?(?:new )?folder', WHERE = `(?:in|on|inside|into) (?:the |my )?`; let made = '', where: string | undefined, here = false;
  if (R(`(?:${NEW}|new folder)|(?:ek )?(?:naya|nayi|new) folder (?:banao|bana do|banana)`)) return folderInFront ? act([{ do: 'keys', chord: 'ctrl+shift+n' }], 'folder') : null;
  if (R(`${NEW} ${WHERE}${FOLDER}(?: folder)? (?:called|named|with the name) (.+)`) || R(`${FOLDER} (?:folder )?${IN} (.+?) (?:naam|name) (?:ka|se) (?:ek )?(?:naya |new )?folder (?:banao|bana do|banana|create ${DO})`)) { where = m[1]; made = m[2]!; }
  else if (R(`${NEW} (?:here )?(?:called|named|with the name) (.+?)(?: (here|${WHERE}${FOLDER}(?: folder)?))?`)) { made = m[1]!; here = m[2] === 'here'; where = m[3]; } else if (R(`(?:(yaha|yahan) )?(.+?) (?:naam|name) (?:ka|se) (?:ek )?(?:naya |new )?folder (?:banao|bana do|banana|create ${DO})`)) { made = m[2]!; here = !!m[1]; }
  if (made) { made = asSaid(raw, made).replace(/^["“'](.+)["”']$/, '$1'); if (MORE.test(made) || !okName(made) || (here && !folderInFront)) return null; if (!where && folderInFront) return act([{ do: 'newFolder', name: made }], 'folder', `I made the folder ${made}.`); const at = full(where ?? 'desktop'); return act([{ do: 'tool', name: 'make_folder', input: { path: `${at}/${made}` } }], 'folder'); }
  if (R(`(?:rename|change the name of) (?:the )?(.+?) (?:to|as) (.+)`) || R(`(.+?) ka (?:naam|name) (?:badal ke |badalkar )?(.+?) (?:${DO}|rakho|rakh do)`)) {
    const to = asSaid(raw, m[2]!).replace(/^["“'](.+)["”']$/, '$1'), kind = /^(folder|file) (.+)$|^(.+) (folder|file)$/.exec(m[1]!), what = kind ? (kind[2] ?? kind[3])! : m[1]!, dir = (kind?.[1] ?? kind?.[4]) === 'folder'; if (MORE.test(to) || !okName(to)) return null;
    if (new RegExp(`^(?:${IT}|is|the selected|this|selected)$`).test(what) || /^(this|the) (folder|file)$/.test(m[1]!)) return folderInFront ? act([{ do: 'rename', name: to }], 'folder') : null;
    const p = pick(what, x.files.filter((f) => !kind || sep.test(f.path) === dir)); if (p.kind === 'many') return { kind: 'which', choices: p.items.map((i) => i.path) }; if (p.kind !== 'one' || !p.exact) return undefined; const from = p.item.path.replace(sep, ''), base = from.split(/[\\/]/).pop()!, ext = sep.test(p.item.path) ? '' : (/\.[^.]+$/.exec(base)?.[0] ?? '');
    return act([{ do: 'tool', name: 'move_file', input: { from, to: from.slice(0, -base.length) + to + (ext && !to.toLowerCase().endsWith(ext.toLowerCase()) ? ext : '') } }], 'folder'); }

  /* ---------- windows ---------- */
  if (R(`minimi[sz]e (?:everything|all|all (?:the |my )?windows|all of them)|(?:sab|sab kuch|sabhi|saari|sari|saare)(?: windows?| apps?)? (?:ko )?(?:minimi[sz]e|chhota|chota) ${DO}|(?:mujhe )?desktop dikhao`)) return act([{ do: 'window', what: 'desktop' }], 'window');
  const size = (w: string): WindowDo => (/^mini|^ch/.test(w) ? 'min' : /^maxi|^bad|^full/.test(w) ? 'max' : 'restore'), arrange = (name: string, what: WindowDo): Out => { if (THIS.test(name)) return act([{ do: 'window', what }], 'window'); const w = window(name); return w ? act([...(what === 'min' ? [] : [{ do: 'focus', windowId: w.hwnd } as Act]), { do: 'window', what, windowId: w.hwnd }], 'window') : undefined; };
  if (R(`(minimi[sz]e|maximi[sz]e|restore) (.+)`)) { const h = arrange(m[2]!, size(m[1]!)); if (h) return h; }
  if (R(`(.+?) (?:ko )?(minimi[sz]e|maximi[sz]e|restore|full screen) ${DO}`) || R(`(.+?)(?: ko)? (chhota|chota|bada) ${DO}`)) { const h = arrange(m[1]!, size(m[2]!)); if (h) return h; }
  if (R(`(?:make|show) (.+?) (?:full ?screen|bigger|fill the screen|as big as possible)`)) { const h = arrange(m[1]!, 'max'); if (h) return h; }
  if (R(`(?:put |open |show |place |arrange |keep )?(.+?) (?:and|aur) (.+?) (?:next to each other|side by side|ek saath side by side)(?: (?:${DO}|kholo|rakho|dikhao))?`)) { const a = bring(m[1]!), b = bring(m[2]!); return a && b ? act([...a, { do: 'window', what: 'left' }, ...b, { do: 'window', what: 'right' }], 'window') : null; }
  if (R(`(?:snap|move|put|dock|shift|place|send) (.+?) (?:(?:to|on|in|into|at) )?((?:the )?(?:left|right|top|bottom|upper|lower|middle|center|centre|other|second|next)\\b.*)`) || R(`(.+?) (?:ko )?((?:left|right|baye|bayi|daye|dayi|upar|neeche|niche|beech|bich|center|dusri screen|doosri screen|top left|top right|bottom left|bottom right)(?: (?:side|taraf|half))?)(?: ${IN})? (?:${DO}|rakho|rakh do|le jao|laga do|lagao|bhejo)`)) { const w = place(m[2]!); if (w) { const h = arrange(m[1]!, w); if (h) return h; } }
  if (R(`(?:switch|change)(?: the)? windows?|(?:go|switch)(?: back)? to (?:the )?(?:last|previous|other|next) window|(?:the )?(?:previous|last|other|next) window|window badlo|dusri window(?: ${KHOLO})?`)) return others[1] ? act([{ do: 'focus', windowId: others[1].hwnd }], 'switch') : null;

  /* ---------- the laptop ---------- */
  if (R(`(?:set |turn |put |change )?(?:the |my )?(?:screen )?brightness (?:ko )?(?:to |at )?(.+?)(?: ?percent| ?%)?(?: (?:par|pe) (?:karo|kar do|set karo)| karo| kar do)?`)) { const n = figure(m[1]!) ?? { full: '100', max: '100', maximum: '100', half: '50' }[m[1]!]; if (n !== undefined && /^\d+$/.test(n) && +n <= 100) return act([{ do: 'tool', name: 'set_brightness', input: { level: +n } }], 'brightness'); }
  if (R(`(?:turn |put )?(?:the |my )?(?:screen )?brightness (?:thoda |thodi )?(up|down|kam|badhao|badha do|zyada)(?: ${DO})?(?: a (?:bit|little))?`) || R(`(increase|raise|lower|decrease|reduce) (?:the |my )?(?:screen )?brightness`) || R(`turn (up|down) (?:the |my )?(?:screen )?brightness`) || R(`make (?:the |my )?screen (brighter|darker|dimmer)`)) return act([{ do: 'brightness', by: /up|badha|zyada|incr|raise|bright/.test(m[1]!) ? 15 : -15 }], 'brightness');
  if (R(`lock (?:the |my |this )?(?:laptop|computer|pc|screen)|(?:laptop|computer|pc|screen) (?:ko )?lock ${DO}`)) return act([{ do: 'tool', name: 'lock_laptop', input: {} }], 'lock');
  return undefined;
}
