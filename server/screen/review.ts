/** Review rules. Pure code: facts in, verdict out. The rule is "known harmless, or ask", never "looks dangerous, or go". */
import type { ActionKind, Fact, GateAction, Verdict } from '../../shared/index.ts';
import type { By, Step } from './types.ts';

export type Policy = { ownerText: string; by: By; ownPort: number };
/** Programs Jarvis never operates: password stores, permission prompts, security tools, other computers, shells. */
export const BLOCKED = /^(windowsterminal|wt|conhost|openconsole|cmd|powershell|pwsh|bash|wsl|mintty|putty|kitty|alacritty|wezterm(-gui)?|ghostty|hyper|tabby|warp|mstsc|msrdc|anydesk|teamviewer|1password|bitwarden|keepass(xc)?|lastpass|dashlane|nordpass|protonpass|credentialuibroker|consent|securityhealth\w*|sechealthui|regedit|mmc|taskmgr|gpedit|secpol|diskpart|lockapp|logonui)(\.exe)?$/i;
/** Places where Enter runs whatever was typed. */
const LAUNCH = /^(searchhost|searchapp|searchui|startmenuexperiencehost|shellexperiencehost|powertoys\.\w+)(\.exe)?$/i;
/** A terminal may have the focus inside these. */
const CODE = /^(code|cursor|windsurf|devenv|pycharm\w*|idea\w*|webstorm\w*|rider\w*|sublime_text|zed)(\.exe)?$/i;
/** Start menu names of programs that run commands or change the system. The owner may open them; a plan may not without asking. */
const RUNS = /\b(command prompt|cmd|terminal|power ?shell|pwsh|bash|wsl|ubuntu|debian|registry|regedit|run|task manager|services|component services|group policy|computer management|disk management|diskpart|task scheduler|remote desktop|recovery|uninstall\w*|remove)\b/i;
export const BROWSERS = /^(chrome|msedge|firefox|brave|opera|vivaldi|arc|browser)(\.exe)?$/i;
/** Window title of our own page in the usual browsers. The address decides when it is known; this covers the rest. */
export const OWN_TITLE = /^Jarvis( and \d+ more pages?)?( [-–—|] .*)?$/i;
type Red = 'buy' | 'delete' | 'send' | 'system';
// Extra words only sharpen the question and its risk. Missing a word means "unclear", which also asks.
const RED: [Red, RegExp][] = [
  ['buy', /\b(buy|pay|purchase|order|check ?out|subscribe|donate|transfer|withdraw|bid|book|swap|stake|sell|trade)\b|bezahl|kaufen|zahlen|pagar|comprar|acheter|payer|भुगतान|खरीद|支付|购买/i],
  ['delete', /\b(delete|remove|erase|discard|trash|bin|wipe|reset|uninstall|deactivate|format|revoke|unsubscribe|cancel \w+|leave|block)\b|lösch|entfern|eliminar|borrar|supprimer|हटा|删除/i],
  ['send', /\b(send|post|publish|share|tweet|retweet|invite|submit|apply|sign|accept|agree|upload|merge|deploy|approve|authori[sz]e|allow|grant|forward|call|go live|rsvp|confirm|vote)\b|senden|enviar|envoyer|भेज|发送/i],
  ['system', /\b(install|restart|shut ?down|log ?out|sign ?out|turn off|disable|update and)\b/i]];
/** The whole label must match. Everything here only looks, moves around, or edits something not yet submitted. "Cancel" is not here: it may cancel a booking. */
const SAFE = /^(back|forward|close|dismiss|not now|search|find|menu|main menu|more|more options|show (more|less|all|details)|hide|details|expand|collapse|previous|prev|next page|previous page|refresh|reload|zoom (in|out)|play|pause|mute|unmute|full ?screen|compose|new message|new tab|new note|new document|filter|sort|sort by|bold|italic|underline|undo|redo|copy|help|home|inbox|drafts?|save draft|preview|minimi[sz]e|maximi[sz]e|restore|zurück|schließen|suchen|menü|cerrar|buscar|atrás|fermer|rechercher|खोजें|बंद करें|关闭|搜索)$/i;
const NAV = /^(link|a|tab|page tab|treeitem|tree item|gridcell|option|list item|listitem|item|row|menu|menubar|combo ?box|combo|listbox|list|slider|scroll ?bar|spin ?button|spinner|heading|label|text|h[1-3]|table cell|summary|headeritem)$/i;
/** Our own look uses the same clean-up, so hidden characters cannot make two labels look alike. */
export const norm = (s: string): string => s.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();
const ask = (kind: ActionKind, why: string): Verdict => ({ level: 'ask', kind, why });
const GO: Verdict = { level: 'go' };
export const host = (u?: string): string => { try { return new URL(u!).hostname; } catch { return ''; } };
const red = (s: string): Red | undefined => RED.find(([, r]) => r.test(s))?.[0];
const askRed = (r: Red, why: string): Verdict => ask(r === 'system' ? 'unclear' : r, r === 'system' ? `${why} changes this computer` : why);
const plain = (u: string): string => { let s = u; try { s = decodeURIComponent(u.replace(/%(?![\da-f]{2})/gi, '')); } catch { /* keep */ } return s.replace(/[-_/=?&.+]+/g, ' '); };
/** The owner "said" a value only when it stands alone in their words: bob@x.io is not in annabob@x.io. */
export const said = (words: string, v: string): boolean => { const e = v.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return new RegExp(`(^|[\\s"'(<,;:]|https?://)${e}(?=$|[\\s"')>,;:!?/]|\\.(\\s|$))`, 'i').test(words.toLowerCase()); };
export const secretText = (s: string): boolean => {
  const d = s.replace(/[ -]/g, ''); if (/^\d{13,19}$/.test(d)) { let n = 0; [...d].reverse().forEach((c, i) => { let v = +c; if (i % 2 && (v *= 2) > 9) v -= 9; n += v; }); if (n % 10 === 0) return true; }
  return /\bsk-[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|\bgh[pousr]_\w{20,}|\bAKIA[0-9A-Z]{16}\b/.test(s);
};
/** Tab, arrows, copy, find, undo and moving between tabs. Everything else asks. */
const KEYS = /^(tab|shift\+tab|esc|f5|f11|(shift\+)?(up|down|left|right|home|end|pageup|pagedown)|ctrl\+(shift\+)?(home|end)|ctrl\+[acfz]|ctrl\+t|ctrl\+tab|ctrl\+shift\+tab|alt\+(left|right)|ctrl\+(plus|minus|0))$/;
const ALIAS: Record<string, string> = { control: 'ctrl', cmd: 'win', command: 'win', meta: 'win', super: 'win', option: 'alt', return: 'enter', escape: 'esc', ' ': 'space', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right' };
export const chord = (s: string): string => { const k = s.toLowerCase().split('+').map((x) => x.trim() || 'plus').map((x) => ALIAS[x] ?? x); const mods = ['ctrl', 'alt', 'shift', 'win']; return [...mods.filter((m) => k.includes(m)), ...k.filter((x) => !mods.includes(x))].join('+'); };

/** What pressing this control would do. Same answer whether it is reached by name, by pixel, by Enter or by Space. */
export function pressing(f: Fact): Verdict {
  if (f.secret) return GO; // putting the cursor in a field; typing into it is judged separately
  if (f.editable) { const r = red(f.labels.map(norm).join(' | ')); return r === 'buy' || r === 'delete' ? askRed(r, `"${norm(f.labels[0] ?? '')}"`) : GO; } // a page can call any button a text field
  if (f.opaque) return ask('unclear', 'I cannot tell what is at this spot');
  const all = f.labels.map(norm).filter(Boolean), r = red(all.join(' | ')) ?? (f.href ? red(plain(f.href)) : undefined), what = `"${all[0] ?? 'a button with no name'}"`;
  if (f.submits === 'search' && !r) return GO;
  if (f.submits) return r ? askRed(r, `${what} submits a form`) : ask('unclear', `${what} submits a form`);
  if (f.href !== undefined && /^https?:/.test(f.href)) { // a real address: follows it
    const byWord = red(all.join(' | ')), inUrl = red(plain(f.href)); // long titles such as "Reply to all posts" are reading material
    if (byWord === 'buy' || byWord === 'delete' || (byWord && all.every((l) => l.split(' ').length <= 3)) || (inUrl && /[?&](action|do|op|cmd|token|confirm)=|\/(confirm|delete|remove|unsubscribe|logout|checkout|pay)\b/i.test(f.href))) return askRed(byWord ?? inUrl!, `link ${what}`);
    return GO; // where it leads is checked by the gate, as an address
  }
  if (r) return askRed(r, what);
  if (f.expands) return GO;
  if (/^(check ?box|checkbox|radio( button)?|switch|toggle button)$/i.test(f.role)) return f.inForm ? GO : ask('unclear', `${what} switches something at once`);
  if (f.role === 'link') return ask('unclear', `${what}: I cannot see where this link leads`);
  if (NAV.test(f.role)) return GO;
  if (all.length && all.every((l) => SAFE.test(l))) return GO;
  return ask('unclear', all.length ? `${what}: I do not know what this does` : 'a button with no name');
}

export function review(a: Step, f: Fact, p: Policy): Verdict {
  const desk = f.lane === 'desktop', app = f.app.replace(/\.exe$/i, '');
  const own = (u?: string) => { try { const h = new URL(u!); return /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(h.hostname) && h.port === String(p.ownPort); } catch { return false; } };
  if (own(f.url) || (a.do === 'open' && own(a.url)) || (desk && BROWSERS.test(app) && !f.url && OWN_TITLE.test(f.title))) return { level: 'block', why: 'Jarvis never operates its own page.' };
  if (a.do === 'open') {
    if (/^ms-settings:[\w-]*$/.test(a.url)) return GO; let u: URL; try { u = new URL(a.url); } catch { return { level: 'block', why: 'That is not an address.' }; }
    if (!/^https?:$/.test(u.protocol) || (desk && u.protocol !== 'https:') || u.username || u.password) return { level: 'block', why: 'Only normal web addresses can be opened.' };
    const r = a.built ? undefined : red(plain(u.pathname + u.search)); return r === 'delete' || r === 'buy' ? askRed(r, a.url) : GO;
  }
  if (a.do === 'app') return p.by !== 'owner' && RUNS.test(f.name || a.name) ? ask('shell', `${f.name || a.name} can run commands or change this computer`) : GO;
  if (a.do === 'focus') return GO;
  // Only a plain file on this computer: not one on another computer (\\\\host), not a relative or hidden name.
  if (a.do === 'path') return /^[a-z]:[\\/][^:*?"<>|]*$/i.test(a.path) && /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|jpe?g|png|gif|webp|mp4|mp3|wav|mkv|odt|ods|epub)$/i.test(a.path) ? GO : ask('unclear', `opens ${a.path}`);
  if (a.do === 'window') return a.what !== 'close' ? GO : p.by === 'owner' ? GO : ask('unclear', `closes "${f.title}"`);
  if (desk && BLOCKED.test(app)) return { level: 'block', why: `${f.app} is off limits for screen control.` };
  if (a.do === 'scroll') return GO;
  if (a.do === 'type') {
    if (f.secret) return { level: 'handoff', why: 'Only you type passwords and codes.' };
    if (!f.editable) return { level: 'block', why: 'No text field has the cursor. Loose letters would act as shortcuts.' };
    if (secretText(a.text)) return { level: 'handoff', why: 'This looks like a card number or key. Please type it yourself.' };
    if (/[\n\t\r]/.test(a.text) && !f.multiline) return { level: 'block', why: 'Enter and Tab must be separate steps here.' };
    const who = a.text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+|https?:\/\/[^\s"')]+|\+?\d[\d ()-]{7,}\d/g)?.find((v) => !said(p.ownerText, v)); return who ? ask('send', `"${who}" did not come from you`) : GO;
  }
  if (a.do === 'press') {
    if (a.button === 'right') return f.opaque ? ask('unclear', 'I cannot tell what is at this spot') : GO;
    if (a.count === 2 && !f.editable) return ask('unclear', `opens "${f.name || 'something without a name'}"`);
    return pressing(f);
  }
  const k = chord(a.chord);
  if (KEYS.test(k)) return GO;
  if (k === 'backspace' || k === 'delete') return f.editable ? GO : ask('delete', `${k} outside a text field`);
  if (k === 'enter' || k === 'space') {
    if (desk && (LAUNCH.test(app) || (/^explorer$/i.test(app) && (/^run$/i.test(f.title) || /address/i.test(f.name))))) return ask('shell', 'Enter here starts whatever is typed');
    if (desk && CODE.test(app)) return k === 'space' && f.editable ? GO : ask('shell', 'Enter here may run a command');
    if (k === 'space' && f.editable) return GO; if (!f.editable) return pressing(f.role === 'none' ? { ...f, opaque: true } : f); if (f.search) return GO;
    return ask('send', `Enter in "${f.name || 'this field'}" may send it`);
  }
  if (/^ctrl\+enter$/.test(k)) return ask('send', 'Ctrl+Enter usually sends');
  return ask('unclear', `shortcut ${k}`);
}

const RISK: Partial<Record<ActionKind, 2 | 3>> = { buy: 3, delete: 3, shell: 3, secret: 3 };
const title = (a: Step, f: Fact): string => { const on = `"${f.name || 'something without a name'}"`; switch (a.do) {
  case 'press': return `${a.button === 'right' ? 'Right-click' : a.count === 2 ? 'Double-click' : 'Press'} ${on}`; case 'type': return `Type into ${on}`; case 'keys': return `Press ${chord(a.chord)}`; case 'scroll': return 'Scroll';
  case 'open': return `Open ${a.url}`; case 'app': return `Open ${a.name}`; case 'path': return `Open ${a.path}`; case 'focus': return `Switch to ${f.title}`; case 'window': return `${{ min: 'Minimise', max: 'Maximise', restore: 'Restore', close: 'Close', desktop: 'Show desktop' }[a.what]} ${a.what === 'desktop' ? '' : f.title}`.trim(); } };
export const describe = title;
/** The gate's view of one step. Everything here comes from code and from what is really on screen. */
export function gateAction(a: Step, f: Fact, v: Extract<Verdict, { level: 'go' | 'ask' }>, p: Policy): GateAction {
  const place = [f.url ?? f.title, f.app].filter(Boolean).join(' · '), kind: ActionKind = v.level === 'ask' ? v.kind : a.do === 'open' ? 'external' : 'local';
  const web = host(f.url), ownWords = p.by === 'owner' || (a.do === 'type' && a.text.length < 2000 && p.ownerText.toLowerCase().includes(a.text.toLowerCase()));
  const g: GateAction = {
    tool: 'screen', args: { step: a, lane: f.lane, app: f.app, on: f.name }, risk: v.level === 'go' ? 1 : (RISK[kind] ?? 2), kind, reversible: v.level === 'go',
    preview: [title(a, f), place && `In: ${place}`, a.do === 'type' && `Text: ${a.text}`, v.level === 'ask' && `Why I ask: ${v.why}`, v.level === 'ask' && f.content && `Filled in now:\n${f.content}`].filter(Boolean).join('\n'),
    // Same control, same page, same filled-in content, or the yes does not count.
    binding: JSON.stringify([f.app, f.url ?? '', f.title.replace(/^[*•]?\s*(\(\d+\+?\)\s*)?/, ''), f.id, f.role, f.labels, f.href ?? '', v.level === 'ask' ? (f.content ?? '') : '']),
  };
  if (a.do === 'open' && !a.built && /^https?:/.test(a.url)) { g.flow = { egress: true }; g.target = { url: a.url }; }
  else if (a.do === 'press' && f.href && /^https?:/.test(f.href) && host(f.href) !== web) { g.flow = { egress: true }; g.target = { url: f.href }; g.kind = v.level === 'ask' ? kind : 'external'; }
  else if (a.do === 'type' && !ownWords && (f.lane === 'browser' || f.url || BROWSERS.test(f.app.replace(/\.exe$/i, '')))) { g.flow = { egress: true }; if (web) g.target = { site: web }; }
  return g;
}
