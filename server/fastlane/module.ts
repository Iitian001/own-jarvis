import { namesIn, openLike, saveLike } from './sounds.ts';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { autoWish } from './auto-mode.ts';
import { defineTool, errorText, SHAPE_IDS, SHAPES, shapeWish, type FastResult, type GateAction, type Labels, type Look, type RunHandle, type Said } from '../../shared/index.ts';
import { GateRefused } from '../core/gate.ts';
import { defineModule, type ModuleContext } from '../core/module.ts';
import { button, early, took } from '../pick/early.ts';
import { ASKS_BUTTON, Picker } from '../pick/picker.ts';
import { controlOf } from '../screen/control.ts';
import { isOwnPage } from '../screen/desktop.ts';
import { ownerWords } from '../screen/module.ts';
import { BROWSERS, OWN_APP, OwnerMoved, Refused, Replan, Stopped } from '../screen/types.ts';
import { closeLaptop } from '../tools/os/os.ts';
import { OfficeHand } from '../office/hand.ts';
import { closeOfficeLink } from '../office/link.ts';
import { Places } from '../tools/places.ts';
import { Direct } from './direct.ts';
import { corrected, orders, takesBack } from './orders.ts';
import { PAPER } from './programs.ts';
import { wholeWork } from '../brain/which.ts';
import { appNames, instant, notPlan, PLANISH, STOP, STOPPISH, windowNames, type Act, type Contact, type Ctx, type Hit } from './grammar.ts';
import { Macros } from './macros.ts';
import { nameProblem, Names, target } from './names.ts';
import { PageHand } from './page-hand.ts';
import { Job, planLines, Unsure } from './plan.ts';
import { Sides } from './sides.ts';
import { onSite, isApp, siteById, SITES, type Choice } from './sites.ts';
import { followUp, nthThen, runWebTasks, shutsTab, webTasks } from './web-tasks.ts';
import { split, splits } from './split.ts';
import { pageWords } from './page-words.ts';
import { command, unhummed } from './text.ts';

/** Sentences that open a program. They wait a moment for the list of programs right after a start. */
const OPENS = /\b(open|launch|start|run|bring|fire|take me to|switch|go to|show|create|put|copy|paste|likho|calculator|calc|kholo|kholna|khol do|chalu karo|dikhao)\b/, LIST_WAIT = 4000;
/** These need no hands. */
type Asked = { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal; /** a piece of a longer sentence, not cut again */ one?: true };
/** An order that may begin at the first short quiet, before it is sure that the owner is through: it only brings something to the front, so doing it for nothing or twice changes no letter, no table and no file. Everything that writes, marks, sorts, saves, closes, moves or sends waits: "make it bold" may go on with "and red", "sort it" with "by price", "put 40 in B2" with "0". And nothing whose name could go on: "trip prices" while there is a "trip prices last year", "Paint" while there is a "Paint 3D". */
const closed = (a: Act, x: Ctx): boolean => { const only = (names: string[], all: string[][]): boolean => names.length > 0 && names.map((n) => n.toLowerCase()).every((n) => !all.some((l) => l.some((y) => y.toLowerCase().startsWith(`${n} `)) && !l.some((y) => y.toLowerCase() === n))); switch (a.do) {
  case 'app': return only(appNames(a.name), x.apps.map(appNames)); case 'front': return only([a.name], [...x.open.map((w) => w.names), ...x.apps.map(appNames)]); case 'folder': return true;
  case 'focus': { const w = x.open.find((w) => w.hwnd === a.windowId); return !!w && only(w.names, [...x.open.map((y) => y.names), ...x.apps.map(appNames)]); }
  case 'path': { const bare = (y: string): string => y.replace(/\.\w{1,5}$/, ''), f = x.files.find((f) => f.path === a.path); return !!f && only(f.names.map(bare), x.files.filter((y) => y !== f).map((y) => y.names.map(bare))) && x.files.filter((y) => y.names.some((n) => f.names.some((m) => bare(n).toLowerCase() === bare(m).toLowerCase()))).length === 1; }
  case 'office': return a.act === 'goto';
  default: return false;
} };
/** Orders without words to be written: what a rule knows of them is all of it. */
const KNOWN = new Set<Act['do']>(['app', 'front', 'focus', 'folder', 'path', 'office', 'work', 'save', 'saveAs', 'keys', 'volume', 'media', 'player', 'scroll', 'window']), FREE_END = /\b(?:type|write|likho|say|saying)\b(?!.*\bsave (?:it|this|that)\b)/i;
/** What closes, deletes, sends or confirms waits for the normal end of the sentence. Only these keys count as harmless; every other one waits. */
const GONE = /\b(?:close|shut|quit|exit|end|kill|delete|remove|erase|clear|empty|discard|cut|send|submit|pay|buy|enter|band|hatao|hata|mitao|mita|bhejo|bhej)\b/i, CALM = /^ctrl\+(?:z|y|b|i|u|a|home|end)$/i, /** "... at the end", "... under it": the words that are written are over, too. */ ENDED = /\b(?:(?:at|to) the (?:very )?(?:end|bottom)|(?:under|below) (?:it|that|this)|underneath)[.!]*$/i, hurries = (a: Act): boolean => KNOWN.has(a.do) && !(a.do === 'office' && a.act === 'type') && !(a.do === 'window' && a.what === 'close') && !(a.do === 'keys' && !CALM.test(a.chord));
/** Does this order bring another page? Then the next one waits for it. */
const moves = (s: string): boolean => /^(?:open|go to|search|find|click|press|show|play)\b|\b(?:kholo|khol do|search karo|dabao)$/i.test(s.trim());
const needless = (acts: Act[]): boolean => acts.every((a) => ['volume', 'media', 'prefer', 'tool', 'brightness', 'name', 'unname', 'tell'].includes(a.do));
const USUAL = ['Google Chrome', 'Microsoft Edge', 'Notepad', 'Calculator', 'WhatsApp', 'Word', 'Excel', 'PowerPoint', 'File Explorer', 'Paint', 'Settings', 'Photos', 'Spotify', 'Microsoft Teams', 'VLC media player'];
const DOCS = /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|jpe?g|png|mp4|mp3|epub)$/i;
/** Names of documents in the usual folders, so "open my resume" needs no search. Names only; nothing is read. */
const PAPERS = /^(winword|excel|powerpnt|notepad|wordpad|mspaint)(\.exe)?$/i;
class Files {
  private list: { names: string[]; path: string }[] = []; private at = 0; private busy = false; /** something changed while looking */ private stale = false;
  get(): { names: string[]; path: string }[] { if (!this.busy && Date.now() - this.at > 60_000) void this.scan(); return this.list; }
  private folder: (name: string) => string | undefined; private learn: () => Promise<void>; private learned?: Promise<void>; constructor(folder: (name: string) => string | undefined, learn: () => Promise<void>) { this.folder = folder; this.learn = learn; }
  /** Waits for a reading that is on its way, or reads again when the last one is older than a second. */
  async fresh(): Promise<void> { if (this.busy || Date.now() - this.at > 1000) await (this.busy ? this.going : this.scan()); }
  private going?: Promise<void>; scan(): Promise<void> { if (this.busy) { this.stale = true; return Promise.resolve(); } return (this.going = this.read()); }
  private async read(): Promise<void> {
    this.busy = true; this.at = Date.now(); await (this.learned ??= this.learn()); const dirs = ['Desktop', 'Documents', 'Downloads', 'Pictures'].flatMap((d) => this.folder(d) ?? []); const out = new Map<string, { names: string[]; path: string }>();
    for (const d of new Set(dirs)) for (const e of await fs.promises.readdir(d, { withFileTypes: true }).catch(() => [])) { if (e.isDirectory() && !/^[.$]/.test(e.name) && out.size < 3000) { out.set(path.join(d, e.name), { names: [e.name], path: path.join(d, e.name) + path.sep }); continue; } if (!e.isFile() || !DOCS.test(e.name) || out.size > 3000) continue; const n = path.parse(e.name).name.replace(/[_\-.]+/g, ' ').trim(); if (n.length > 2) out.set(path.join(d, e.name), { names: [n, e.name], path: path.join(d, e.name) }); }
    this.list = [...out.values()]; this.busy = false; if (this.stale) { this.stale = false; await this.read(); }
  }
}
/** Words with a capital that can stand between a name and its number without being another person. */
const LABEL = /^(whats ?app|telegram|phone|mobile|cell|numbers?|no|contact|gmail|e-?mail|mail|home|office|work|personal|new|old|primary|main|private|business|jio|airtel|is|the|her|his|address|id|नंबर|नम्बर|फोन|मोबाइल|व्हाट्सएप|ईमेल)$/iu;
/** Is this the number or address of the person called `full`, who stands at `at`? Not of "Priya's mother", and not of somebody else who is named in between. */
const belongs = (text: string, at: number, full: string, value: string): boolean => {
  const end = at + full.length, v = text.indexOf(value), of = /^(?:['\u2019]s?|\s+(?:ki|ka|ke|की|का|के)(?=\s))\s*([\p{L}\p{M}-]+)/iu.exec(text.slice(end)); if (of && !LABEL.test(of[1]!)) return false;
  return (text.slice(v > at ? end : v + value.length, v > at ? v : at).match(/\p{Lu}[\p{L}-]*/gu) ?? []).every((w) => LABEL.test(w));
};
/** A person's number or address from the contact list the owner edits, or from memory when the list has nobody who fits. Used only when exactly one fits; the owner sees it before anything is sent. WhatsApp is never scraped. */
export function people(ctx: ModuleContext, name: string): Contact[] {
  const book = ctx.services.tryGet('contacts'); if (book?.fit) { const hit = book.fit(name); if (hit.length) return hit.map((c) => ({ names: [...new Set([c.name, ...c.nicknames])], ...(c.phone ? { phone: c.phone } : {}), ...(c.email ? { email: c.email } : {}) })); }
  const n = name.toLowerCase().trim(), mem = ctx.services.tryGet('memory'); if (!mem || n.length < 2) return []; const out = new Map<string, Contact>();
  for (const m of mem.recall(`${name} phone number email`, 12)) {
    const at = m.text.toLowerCase().search(new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u')); if (at < 0) continue;
    const phones = [...new Set((m.text.match(/\+?\d[\d ()-]{7,}\d/g) ?? []).map((p) => p.replace(/[^\d+]/g, '')))], raw = /\+?\d[\d ()-]{7,}\d/.exec(m.text)?.[0], mails = [...new Set(m.text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [])]; if (phones.length > 1 || mails.length > 1 || (!phones.length && !mails.length)) continue;
    const full = m.text.slice(at).match(/\p{Lu}[\p{L}-]*(?: (?!WhatsApp|E?[Mm]ail|Phone|Mobile|Number|Gmail)\p{Lu}[\p{L}-]*)*/u)?.[0] ?? name; const key = full.toLowerCase().includes(n) ? full : name; if ([raw, mails[0]].some((v) => v && !belongs(m.text, at, key, v))) continue; const c = out.get(key) ?? { names: [...new Set([key, name])] };
    if (phones[0] && c.phone && c.phone !== phones[0]) { out.set(key + phones[0], { names: [key], phone: phones[0] }); continue; } if (phones[0]) c.phone = phones[0]; if (mails[0]) c.email ??= mails[0]; out.set(key, c);
  }
  return [...out.values()];
}
/** What the lane lends to server/protocols: what is on this laptop and open now, and a worker for single steps without any model. One per running app. */
export const lanes = new WeakMap<object, { context(fresh: boolean): Promise<Ctx>; job(run: RunHandle, text: string, signal: AbortSignal): Job }>();
type Spec = { key: string; lines: AsyncIterable<string>; ctl: AbortController };

/** The small model gives up: that is no answer for the owner, the strong one gets the order. Only when nothing was done yet: a message that is out would be sent a second time. */ const CANNOT = /^say\b.*\b(?:can(?:no|['’]?)t|unable to|not able to|won['’]?t|(?:isn['’]?t|is not|aren['’]?t|are not) (?:available|installed|possible|something I))\b/i;
export default defineModule({
  id: 'fastlane',
  migrations: [{ id: 'fastlane-web-1', sql: "create table web_choice(id text primary key, how text not null check(how in ('app','web'))) without rowid;" }, { id: 'fastlane-names-1', sql: 'create table own_names(key text primary key, name text not null, url text, target text, check((url is null) <> (target is null))) without rowid;' }],
  register(ctx) {
    const office = new OfficeHand(ctx); ctx.onStop(closeOfficeLink);
    ctx.onStop(closeLaptop); // asking Windows where the folders are starts its helper
    const macros = new Macros(ctx.db), places = new Places(ctx), folder = (name: string): string | undefined => { try { const p = places.expand(name); return fs.existsSync(p) ? p + path.sep : undefined; } catch { return undefined; } }, files = new Files(folder, () => places.learn()), dir = (name: string): string | undefined => { const own = /^(desktop|documents|downloads|pictures|music|videos)$/i.test(name) ? folder(name) : undefined, l = files.get().filter((f) => /[\\/]$/.test(f.path) && f.names[0]!.toLowerCase() === name.toLowerCase()); return own ?? (l.length === 1 ? l[0]!.path : undefined); }; let spec: Spec | undefined, timer: NodeJS.Timeout | undefined, heard = '';
    const control = () => controlOf(ctx.services), ready = () => { const c = control(); return c?.able ? c : undefined; };
    /** The owner's choice per service: its program or its web version. Nothing saved means automatic. */
    const chosen = new Map((ctx.db.prepare('select id, how from web_choice').all() as { id: string; how: Choice }[]).map((r) => [r.id, r.how])), prefer = (id: string): Choice | undefined => chosen.get(id);
    const setChoice = (id: string, how: Choice | 'auto'): void => { if (!siteById(id)) throw new Error('I do not know that service.'); if (how === 'auto') { ctx.db.prepare('delete from web_choice where id=?').run(id); chosen.delete(id); } else { ctx.db.prepare('insert or replace into web_choice(id,how) values(?,?)').run(id, how); chosen.set(id, how); } };
    const choose = async (id: string, how: Choice | 'auto', run: RunHandle): Promise<string> => {
      const n = siteById(id)!.name, say = how === 'auto' ? `Okay. For ${n} I use the program when it is installed, and otherwise its web version.` : `Okay. From now on I open ${how === 'web' ? 'the web version' : 'the program'} of ${n}.`;
      await ctx.gate.execute({ tool: 'web_choice', args: { id, how }, risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: say }, { runId: run.id, origin: run.origin, labels: run.labels, signal: run.signal }, () => setChoice(id, how)); return say;
    };
    /** The owner's own names for pages and programs. Two doors only: their own sentence, and their own page in Settings. */
    const names = new Names(ctx.db), own = { find: (n: string) => names.find(n), site: (id: string) => names.site(id), change: async (a: Extract<Act, { do: 'name' | 'unname' }>, run: RunHandle): Promise<string> => {
      const old = a.do === 'unname' ? names.all().find((o) => o.key === a.key) : names.find(a.name), what = a.do === 'name' ? a.url ?? a.target! : ''; if (a.do === 'unname' && !old) return 'I do not have that name.'; const say = a.do === 'unname' ? `Okay. "${old!.name}" is forgotten.` : `Okay. "${a.name}" is ${what} from now on${old ? `, no longer ${old.url ?? old.target}` : ''}. Say "open ${a.name}".`;
      await ctx.gate.execute({ tool: 'own_name', args: a, risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: say }, { runId: run.id, origin: run.origin, labels: run.labels, signal: run.signal }, () => (a.do === 'unname' ? names.remove(a.key) : names.add({ name: a.name, ...(a.url ? { url: a.url } : { target: a.target! }) }))); return say; } };
    // Bounded, ephemeral context. A follow-up must also match the foreground site.
    /** Until when a sentence like "search for ..." belongs to the site that was opened last. Whether that site is still in front is looked at each time. */
    let web: { conversation: string; until: number } | undefined;
    let wins: Ctx['open'] = [], winsAt = 0; /** the document in front, by its name in the title of an Office program, Notepad or Paint */ let papers: string[] = []; /** names from the owner's own sentences, for each conversation, only while Jarvis runs */ const told = new Map<string, string[]>(); const sides = new Sides(), hand = new PageHand();
    const windows = async (): Promise<void> => { const c = ready(); if (!c) { wins = []; return; } const w = await c.desktop.windows().catch(() => null); if (!w) return; winsAt = Date.now(); { const f = w.windows.find((x) => x.hwnd === w.front), n = f && PAPERS.test(f.app) ? (/^\W*(.+?)(?:\.\w{2,5})?\*? +[-–—] /.exec(f.title)?.[1] ?? '') : ''; papers = n && !/^(untitled|document ?\d*|book ?\d*|presentation ?\d*)$/i.test(n) ? [n] : []; } wins = w.windows.filter((x) => !OWN_APP.test(x.app)).sort((a, b) => Number(isOwnPage(a)) - Number(isOwnPage(b)) || Number(b.hwnd === w.front) - Number(a.hwnd === w.front)).map((x) => ({ hwnd: String(x.hwnd), app: x.app, names: windowNames(x.app, x.title), ...(isOwnPage(x) ? { mine: true } : {}), ...(/^(progman|workerw|shell_traywnd)$/i.test(x.class ?? '') ? { shell: true } : {}) })).filter((x) => x.names.length); office.warm(wins.map((x) => x.app)); };
    /** two files with one name, in different folders */ const twins = (p: string): boolean => { const n = path.win32.basename(p.replaceAll('/', '\\')).toLowerCase(); return files.get().filter((f) => path.win32.basename(f.path.replaceAll('/', '\\')).toLowerCase() === n).length > 1; };
    const context = (): Ctx => ({ apps: (control()?.desktop.knownApps ?? []).map((a) => a.name), open: wins, people: (n) => people(ctx, n), files: files.get(), prefer, own: names.all() });
    const facts = (): string => `NOW: ${new Date().toString().slice(0, 21)}\nOPEN PROGRAMS (front first): ${[...new Set(wins.map((w) => w.app.replace(/\.exe$/i, '')))].join(', ') || 'none'}${names.all().length ? `\nTHE OWNER'S OWN NAMES (open one with: app NAME): ${names.all().slice(0, 40).map((o) => o.name).join(', ')}` : ''}`;
    const drop = (): void => { spec?.ctl.abort(new Stopped('not needed')); spec = undefined; };
    ctx.onStop(() => { clearTimeout(timer); drop(); });

    const tool = async (run: RunHandle, name: string, input: unknown, said?: Said): Promise<{ ok: boolean; text: string }> => { const r = await run.exec({ callId: `fast-${crypto.randomUUID()}`, name, input }, said); return { ok: r.ok, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n') }; };
    /** Learned only from a plan that worked first time and was made without seeing any screen. `made` = the labels the run had when that plan was asked for, so the gate judges what the plan was really made from. If the gate would ask, nothing is learned. */
    const learn = async (run: RunHandle, text: string, lines: string[], made: Labels): Promise<void> => {
      const m = macros.make(text, lines); if (!m) return; const a: GateAction = { tool: 'macro_save', args: m, risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: `Remember how to do: ${m.phrase}` };
      if (ctx.gate.decide(a, made).do !== 'run') return;
      await ctx.gate.execute(a, { runId: run.id, origin: run.origin, labels: made, signal: run.signal }, () => macros.save(m));
    };

    /** Which command or button is meant, when no rule knows. The page in front is looked at only when a button was asked for. */
    const picker = new Picker(() => ctx.settings.get().pick, (l) => ctx.log.info(l)), pick = async (text: string, key: string, signal: AbortSignal): Promise<{ hit: Extract<Hit, { kind: 'do' }>; saw?: Look } | undefined> => {
      const as = (acts: Act[], say: string) => ({ kind: 'do' as const, lane: 'instant' as const, acts, tag: 'pick', say }); if (!ASKS_BUTTON.test(key)) { const p = await picker.command(text, context(), signal); return p && { hit: as(p.acts, p.say) }; }
      if (!picker.buttons) return undefined; const l = await eyes(signal), b = l && (await picker.button(text, l, signal)); return b && { hit: as([button(b.hit)], took(b.hit)), saw: l };
    }, eyes = (signal: AbortSignal): Promise<Look | undefined> => control()!.look('desktop', { signal, bare: true }).catch(() => undefined), nearly = (text: string, signal: AbortSignal) => early(eyes, async (l, s) => (await picker.button(text, l, s))?.hit, signal);

    /** With a mail account connected, the mail tools write and send, not the web page of Gmail. */
    const mails = (key: string) => /^(?:(?:send|write|draft|compose) (?:an? |the )?)?(?:e-?mail|mail) (?!kholo|khol|band)\S/.test(key) && !!ctx.services.tryGet('mail')?.accounts().length;
    /** Without the screen, is this still clearly an order for it? The list of programs may be missing then, so the usual names stand in. */
    const handsOnly = (text: string, key: string): boolean => { if (notPlan(key)) return false; const x = context(), h = instant(text, x.apps.length ? x : { ...x, apps: USUAL }); return h?.kind === 'do' ? !needless(h.acts) && !(h.tag === 'click' && /^select /.test(key)) : h?.kind === 'which' || !!macros.match(text); };
    const simple = new Direct(ctx, () => { const f = wins.find((w) => !w.mine); return !!f && PAPER.test(f.app); });
    /** Several orders in one breath, each as if he had said it alone: its own checks, its own question. The first that does not work ends it, and he hears how far it went. */
    /** The program in front has no pages, so nothing goes away there. One that is not known here may have some. */
    const pageless = async (): Promise<boolean> => { const w = await control()?.desktop.windows().catch(() => undefined), f = w?.windows.find((x) => x.hwnd === w.front); return !!f && /^(?:excel|winword|powerpnt|notepad|wordpad|mspaint|explorer|calculatorapp)(?:\.exe)?$/i.test(f.app); };
    const inTurn = async (l: string[], o: Asked, ms: () => number): Promise<FastResult> => {
      const said: string[] = []; let labels: Labels | undefined; for (const [i, text] of l.entries()) {
        const goes = i < l.length - 1 && moves(text) && !(await pageless()), was = goes ? await eyes(o.signal) : undefined /* only a page that goes away has to be known */, r = await handle({ ...o, text, one: true }); o.signal.throwIfAborted(); if (r.handled && r.labels) labels = r.labels; if (r.handled && r.ok) { if (r.say) said.push(r.say); if (goes) await arrived(was, l[i + 1]!, o.signal, leads(text)); continue; }
        const why = r.handled ? r.say ?? 'That did not work.' : `I did not understand "${text}".`; return { handled: true, lane: 'instant', ok: false, ms: ms(), ...(r.handled && r.why ? { why: r.why } : {}), ...(labels ? { labels } : {}), say: i ? `I did the first ${i === 1 ? 'one' : i} of ${l.length}. ${why}` : why };
      } return { handled: true, lane: 'instant', ok: true, ms: ms(), ...(said.length ? { say: said.at(-1)!, ...(labels ? { labels } : {}) } : {}) };
    };
    /** Is this the page that the order opens? undefined: the order names no page. */
    const leads = (text: string): ((url: string) => boolean) | undefined => { const h = instant(text, context()), a = h?.kind === 'do' ? h.acts.at(-1) : undefined; if (a?.do === 'site') { const s = siteById(a.id) ?? names.site(a.id); return s && ((u) => onSite(s, u)); } const to = a?.do === 'open' && 'url' in a ? URL.parse(a.url) : null; return to ? (u) => URL.parse(u)?.hostname.replace(/^www\./, '') === to.hostname.replace(/^www\./, '') : undefined; };
    /** Only what is counted or done to the page as it stands needs a list that no longer grows. What has a name is waited for by its name. */
    const COUNTS = /\b(?:first|second|third|fourth|fifth|last|\d+(?:st|nd|rd|th)|pehl\w+|d(?:oo|u)sr\w+|t(?:ee|i)sr\w+|chauth\w+|this|that|it|isko|scroll|form|pictures?|photos?|images?|videos?|play|copy|read|table|down|up|neeche|niche)\b/i;
    /** After a step that brings another page: that page is there and its list no longer grows, or the next order would be about the old one. */
    const arrived = async (was: Look | undefined, next: string, signal: AbortSignal, there?: (url: string) => boolean): Promise<void> => {
      if (!was?.url && !BROWSERS.test(was?.app ?? '')) return; if (/^(?:on|in|at) the /i.test(next)) return; let n = -1, calm = 0, moved = false; const t0 = Date.now();
      while (Date.now() - t0 < 6000 && calm < 3) { await new Promise((ok) => setTimeout(ok, 90)); signal.throwIfAborted(); const l = await eyes(signal); if (!l) continue; if (!l.url && !BROWSERS.test(l.app) && l.windowId !== was!.windowId) return; /* a program came, not a page: a small one like Notepad never has as many buttons as a page */ moved ||= there ? !!l.url && there(l.url) : l.url !== was!.url; const k = l.controls.length; if (moved && k > 25 && !COUNTS.test(next)) return; calm = (moved || Date.now() - t0 > 2500) && k > (Date.now() - t0 > 1200 ? 3 : 25) && Math.abs(k - n) < 3 ? calm + 1 : 0; n = k; }
    };
    /** The order that was done last, for "no, I meant 1300". */ let last: { conversation: string; act: Act; until: number; /** what stood there before it was put right, as an order: "undo that" brings exactly this back */ was?: string } | undefined;
    const handle = async (o: Asked): Promise<FastResult> => {
      if (!/\b(?:type|write|likho|say|saying|message|mail|note)\b/i.test(o.text)) o = { ...o, text: unhummed(o.text) };
      const t0 = performance.now(), ms = () => Math.round((performance.now() - t0) * 10) / 10, no: FastResult = { handled: false }, apart = (): FastResult => ({ handled: true, lane: 'instant', ok: false, why: 'unclear', ms: ms(), say: 'I could not separate the search from the other instructions. Please give them one at a time.' }); clearTimeout(timer); const key = command(o.text);
      const before = told.get(o.conversationId) ?? []; if (!o.one) { told.delete(o.conversationId); told.set(o.conversationId, [...new Set([...before, ...namesIn(o.text)])].slice(-60)); if (told.size > 50) told.delete(told.keys().next().value!); }
      const c = control();
      if (STOP.test(o.text.trim()) || STOP.test(key) || (c?.busy && STOPPISH.test(o.text) && key.split(' ').length <= 5)) { drop(); if (!c?.busy && !ctx.runs.active().length) return no; c?.stop('You said stop.'); for (const r of ctx.runs.active()) r.stop('You said stop.'); return { handled: true, lane: 'instant', say: 'Stopped.', ok: true, ms: ms() }; }
      const back = ctx.services.tryGet('improve')?.heard(o.text) ?? ctx.services.tryGet('overlay')?.heard(o.text) ?? ctx.services.tryGet('skills')?.heard(o.text) ?? ctx.services.tryGet('journal')?.heard(o.text); if (back) { drop(); return { handled: true, lane: 'instant', say: back.say, ok: back.ok, ms: ms() }; }
      const look = shapeWish(o.text); if (look) { drop(); if (look === 'which') ctx.bus.emit({ type: 'ui', do: 'open-view', value: 'settings/look' }); else ctx.settings.patch({ look: { shape: look } }); return { handled: true, lane: 'instant', say: look === 'which' ? `I can look like a ${SHAPE_IDS.map((x) => SHAPES[x].name.toLowerCase()).join(', ')}. Click one, or say: look like a galaxy.` : `${SHAPES[look].name}. Done.`, ok: true, ms: ms() }; }
      const auto = autoWish(o.text); if (auto) { // only the owner's own click changes the mode: here the page is opened, nothing more
        drop(); const on = ctx.safety.state.mode === 'auto'; ctx.bus.emit({ type: 'ui', do: 'open-view', value: 'settings/safety' });
        return { handled: true, lane: 'instant', say: auto === 'off' ? (on ? 'Click Careful here to switch auto mode off.' : 'Auto mode is already off.') : on ? 'Auto mode is already on. Here you can change how long it lasts.' : 'Click Auto here to switch it on. Only your own click can do that.', ok: true, ms: ms() };
      }
      const eyes = await ctx.services.tryGet('camera')?.heard(o); if (eyes) { drop(); return { handled: true, lane: 'instant', say: eyes.say, ok: eyes.ok, ms: ms() }; }
      const shop = ctx.services.tryGet('workshop'), made = await shop?.heard(o); if (made) { drop(); return { handled: true, lane: 'instant', say: made.say, ok: made.ok, ms: ms() }; }
      const fetched = await ctx.services.tryGet('media')?.heard(o); if (fetched) { drop(); return { handled: true, lane: 'instant', say: fetched.say, ok: fetched.ok, long: true, ...(fetched.why ? { why: fetched.why } : {}), ms: ms() }; }
      const art = await ctx.services.tryGet('poster')?.heard(o); if (art) { drop(); return { handled: true, lane: 'recipe', say: art.say, ok: art.ok, long: true, ...(art.why ? { why: art.why } : {}), ms: ms() }; }
      const film = await ctx.services.tryGet('video')?.heard(o); if (film) { drop(); return { handled: true, lane: 'recipe', say: film.say, ok: film.ok, long: true, ...(film.why ? { why: film.why } : {}), ms: ms() }; }
      if (!o.one && !ctx.safety.state.halted && last?.conversation === o.conversationId && Date.now() < last.until && ready()) {
        const back = last.was && instant(o.text, context()), was = last.was; if (was && back && back.kind === 'do' && back.acts.length === 1 && back.acts[0]!.do === 'keys' && back.acts[0]!.chord === 'ctrl+z' && (await c!.untouched())) { drop(); return inTurn(['undo that', was], o, ms); }
        const fix = corrected(o.text, last.act, context()); if (fix) { drop(); await windows(); const undo = fix.undo && /^excel/i.test(wins.find((w) => !w.mine)?.app ?? '') && (await c!.untouched()); const old = last.act, r = await inTurn([...(undo ? ['undo that'] : []), fix.text], o, ms); if (undo && r.handled && r.ok && last && old.do === 'office' && old.act === 'cell') last.was = `put ${old.text} in ${old.cell} in Excel`; return r; } // something of the owner came in between: then nothing is taken back, and writing over a full cell asks as always
      }
      if (!o.one) last = undefined; // an order came in between, also one that was not understood: "no, 35" is about that one, and never puts an older one right
      if (!ctx.safety.state.halted) { const did = await simple.heard(o); if (did) { drop(); return { handled: true, lane: 'instant', ms: ms(), ...did }; } }
      if (!key || key.length > 300 || ctx.safety.state.halted || mails(key) || ctx.services.tryGet('skills')?.near(o.text)) { drop(); return no; }
      // "Open A, search for B, open the third picture and download it as C": every piece is an order a rule knows.
      // "... and press the next button there": whether "there" was reached at all is for the planner to look at, when there is one.
      const l = o.one || !ready() || macros.match(o.text) || (/\b(?:there|wahan|waha)\W*$/i.test(o.text) && ctx.services.tryGet('brain') && ctx.services.tryGet('providers')?.ready() !== false) ? undefined : orders(o.text, context()); if (l) { drop(); return inTurn(l, o, ms); }
      let queue = webTasks(o.text), here: { act: Extract<Act, { do: 'closeSite' | 'closeEmpty' | 'site' }>; tag: 'close' | 'search' } | undefined; // what "close the tab" or "search for ..." means on the page in front
      // A web job with something else behind it, which the queue cannot take apart. The rules for whole sentences and the planner come first, as for every other sentence.
      const mixed = queue?.length === 0; if (mixed) queue = undefined;
      const prior = web?.conversation === o.conversationId && web.until > Date.now() ? web : undefined;
      if (!prior) web = undefined; // A step that works starts the time again below. One that fails, or that nobody here knows, does not end the chain: the site is still in front, and that is looked at first.
      const nth = nthThen(key), next = prior && !notPlan(key) ? followUp(key) : undefined, shut = shutsTab(key);
      if (!queue && !mixed && (nth || next || shut) && ready()) {
        const url = (await c!.look('desktop', { signal: o.signal, bare: true }).catch(() => undefined))?.url; // also puts Jarvis's own window aside, when this was typed there
        if (shut) { const id = SITES.find((s) => onSite(s, url))?.id; if (id) here = { act: { do: 'closeSite', id }, tag: 'close' }; else if (!url && (await c!.desktop.strip(o.signal).catch(() => undefined))?.empty) here = { act: { do: 'closeEmpty' }, tag: 'close' }; }
        else if (onSite(siteById('youtube')!, url)) queue = nth ?? [next!];
        else if (next?.kind === 'youtube' && !next.play) { const s = SITES.find((s) => s.search && onSite(s, url)); if (s) here = { act: { do: 'site', id: s.id, q: next.query }, tag: 'search' }; }
      }
      if (queue || here) drop();
      if (!queue && c && !c.desktop.knownApps.length && OPENS.test(key) && !notPlan(key) && c.status().state !== 'stopped') await Promise.race([c.programs(LIST_WAIT), new Promise((r) => { o.signal.addEventListener('abort', r, { once: true }); })]);
      o.signal.throwIfAborted(); if (!ready()) {
        drop();
        // A screen job with no hands must say so. Passing it to the chat would look like Jarvis tried and then answered about something else.
        // Only a sentence that is really understood as one: "mujhe kal 7 baje remind karo" ends like a screen order and is none.
        if (queue || mixed || handsOnly(o.text, key) || splits(o.text, { ...context(), apps: USUAL })) {
          const why = c?.status().note ?? (process.platform === 'win32' ? 'Screen control is not ready, so I cannot open or use programs here.' : 'Screen control works on Windows only.');
          return { handled: true, lane: 'instant', say: why, ok: false, ms: ms() };
        }
        return no;
      }
      if (!queue && Date.now() - winsAt > 400) await windows(); o.signal.throwIfAborted();
      const side = await sides.prepare(o.text, context(), c!); if (side) { drop(); queue = here = undefined; } // one screen, split: sides.ts
      // A file that another program saved a moment ago is not in the list yet: when "open …" finds nothing, the folders are read again before anybody says so.
      if (!queue && !side && !here && /^(?:open|show) |\b(?:kholo|khol do|dikhao)$/.test(o.text.trim().toLowerCase().replace(/^(?:hey )?jarvis,? |[.!?]+$/g, '')) && ((h) => !h || (h.kind === 'do' && h.acts.some((a) => a.do === 'work' && a.what === 'inside')))(instant(o.text, context()))) await files.fresh();
      // Heard, not typed: a name that exists, or that he said before, wins over one that only sounds like it (sounds.ts).
      const voice = o.source === 'voice', like = voice && !queue && !side && !here && !instant(o.text, context()) ? openLike(o.text, files.get()) : undefined, first: Hit = queue || side ? null : here ? { kind: 'do', lane: 'instant', acts: [here.act], tag: here.tag } : instant(like ?? o.text, context());
      const usual: Hit = voice && first?.kind === 'do' ? { ...first, acts: first.acts.map((a) => (a.do === 'saveAs' ? { ...a, name: saveLike(a.name, papers, before) } : a.do === 'work' && a.what === 'office' && a.order.what === 'pdf' && a.order.name ? { ...a, order: { ...a.order, name: saveLike(a.order.name, papers, before) } } : a)) } : first;
      // "Click on the second one", "write Sam in the name": about the page in front, when it has such a thing (page-hand.ts).
      const wish = side || queue || here || !BROWSERS.test(wins.find((w) => !w.mine)?.app ?? '') ? undefined : await hand.wish(o, () => c!.look('desktop', { signal: o.signal, bare: true }).catch(() => undefined), usual?.kind === 'which' || (usual?.kind === 'do' && !['click', 'type'].includes(usual.tag)));
      const known: Hit = wish ? { kind: 'do', lane: 'instant', acts: [wish], tag: 'page' } : usual, mac = queue || known || side || wholeWork(o.text) ? null : macros.match(o.text), brain = ctx.services.tryGet('brain');
      // No rule knows it. When the owner turned the picker on, it may choose a command or a button that exists. Its steps are a model's, never the owner's (job.act with 'model').
      const picked = !side && !queue && !mixed && !known && !mac && picker.on && !shop?.near(o.text, o.conversationId) ? await pick(o.text, key, o.signal) : undefined, hit: Hit = known ?? picked?.hit ?? null; o.signal.throwIfAborted();
      const planned = !side && !queue && !hit && !mac && brain && PLANISH.test(key) && !notPlan(key) && !wholeWork(o.text) && !shop?.near(o.text, o.conversationId); if (!side && !queue && !hit && !mac && !planned) { drop(); return mixed ? apart() : no; }
      if (hit?.kind === 'which') { drop(); return { handled: true, lane: 'instant', say: `Which one do you mean: ${hit.choices.join(', ')}?`, ok: false, why: 'unclear', ms: ms() }; }
      const lane: 'instant' | 'recipe' | 'macro' | 'plan' = queue || side ? 'recipe' : hit?.kind === 'do' ? hit.lane : mac ? 'macro' : 'plan';
      const run = ctx.runs.create({ origin: o.source === 'voice' ? 'voice' : 'owner', conversationId: o.conversationId, ownerText: o.text, title: o.text.slice(0, 80), signal: o.signal, maxToolCalls: 20 });
      const reports: string[] = [];
      let incomplete = false, go: { words: string; web: boolean } | undefined;
      let ok = false, say: string | undefined, why: Exclude<FastResult, { handled: false }>['why'], pass = false, saw = false; // saw: `say` may hold words from the screen
      const work = async (signal: AbortSignal): Promise<void> => {
        /** An address that was heard, not typed: said back before it is opened. */
        const heardRight = async (host: string): Promise<void> => { if (o.source === 'voice') await ctx.gate.execute({ tool: 'voice_address', kind: 'unclear', risk: 1, reversible: true, free: true, args: { host }, preview: `I heard “${host}”. Open this address?` }, { runId: run.id, origin: run.origin, labels: run.labels, signal }, () => {}); };
        const makeJob = (quiet = false) => new Job({ control: c!, office, twins, brain, onPage: { hand, conversation: o.conversationId }, people: (n) => people(ctx, n), tool: (n, i, said) => (quiet && n === 'media' ? Promise.resolve({ ok: true, text: '' }) : tool(run, n, i, said)), folder, dir, prefer, choose, own }, { run, text: o.text, signal });
        if (side) { const r = await side({ control: c!, who: { run, by: 'owner', ownerText: o.text, signal }, context: context(), job: makeJob, heard: heardRight }); say = r.say; saw = !!r.saw; why = r.why; incomplete = !r.ok; go = r.go; return; }
        if (queue) {
          incomplete = !await runWebTasks(queue, signal, async task => {
            if (task.kind === 'inspect') await heardRight(task.host);
            return makeJob().webTask(task);
          }, line => reports.push(line));
          signal.throwIfAborted();
          say = reports.join('\n');
          saw = run.labels.untrusted;
          return;
        }
        const job = makeJob();
        const plan = async (first?: AsyncIterable<string>) => { const made = run.labels, r = await job.plan(first, facts()); if (r.status === 'pass' || (r.lines.some((l) => CANNOT.test(l)) && r.lines.every((l) => /^say\b/i.test(l)))) { pass = true; return; } say = r.say; if (!r.blind || job.fromPage) saw = true; if (r.blind) await learn(run, o.text, r.lines, made); };
        if (hit?.kind === 'do') { const soon = hit.tag === 'click' && picker.buttons ? nearly(o.text, signal) : undefined; try { if (picked?.saw) c!.labels(run, picked.saw); const missed = picked ? await job.modelActions(hit.acts) : await job.ownerActions(hit.acts); if (hit.acts.some((a) => ['app', 'path', 'folder', 'front'].includes(a.do))) { const what = await c!.landed(signal); if (what) throw new Refused('now', `${what} did not come to the front. It may still be starting.`); } const page = await job.confirm(); say = job.saidBack ?? ([hit.say, page].filter(Boolean).join(' ') || undefined); saw ||= job.fromPage || !!picked?.saw; if (picked && job.saidBack) say = `${hit.say} ${job.saidBack}`; if (missed) throw new Refused('now', `${missed} The rest is done.`); } catch (e) { const near = e instanceof Replan ? await soon?.take() : undefined; if (near) { c!.labels(run, near.look); await job.modelActions([button(near.control)]); say = took(near.control); saw = true; return; } if (!(e instanceof Replan) || !brain || !['click', 'type', 'page', 'work', 'sum', 'save', 'paste', 'folder', 'play', 'pick'].includes(hit.tag) || ctx.services.tryGet('providers')?.ready() === false) throw e; ctx.log.info(`[fastlane] thinking again after "${hit.tag}"`); /* not why: that sentence can hold words from the screen */ await plan(); } finally { soon?.stop(); } return; }
        if (mac) { try { const r = await job.lines((async function* () { yield* mac.lines; })(), 'macro'); say = r.say; saw ||= job.fromPage; macros.used(mac.name, true); } catch (e) { if (e instanceof Replan || e instanceof Unsure) macros.used(mac.name, false); if (!(e instanceof Replan) || !brain) throw e; await plan(); } return; }
        const s = spec?.key === key ? spec : undefined; if (s) { spec = undefined; const end = () => s.ctl.abort(new Stopped()); signal.addEventListener('abort', end, { once: true }); await plan(s.lines); } else { drop(); await plan(); }
      };
      try {
        const quick = !queue && hit?.kind === 'do' && needless(hit.acts);
        if (quick) await work(run.signal); else await c!.use(run, o.text.slice(0, 80), run.signal, work); ok = !pass && !incomplete;
      } catch (e) {
        if (e instanceof Unsure || e instanceof Replan || e instanceof Refused) saw = run.labels.untrusted;
        why = e instanceof Stopped || e instanceof OwnerMoved || run.signal.aborted ? 'stopped' : e instanceof GateRefused ? (e.code === 'owner' ? 'no' : e.code === 'rule' ? 'refused' : undefined) : e instanceof Refused && e.level !== 'now' ? 'refused' : e instanceof Unsure && (lane === 'plan' ? /\?|do not know|did not understand/ : /\?|do not know/).test(e.message) ? 'unclear' : undefined;
        if (e instanceof Unsure || e instanceof Refused || e instanceof Replan || e instanceof OwnerMoved || e instanceof Stopped) say = e.message; else if (run.signal.aborted) say = 'Stopped.'; else if (e instanceof GateRefused) say = e.code === 'owner' ? 'Okay, I did not do it.' : e.message;
        else { ctx.log.error('[fastlane]', e); if (lane === 'plan') { run.finish('failed', errorText(e)); return no; } say = 'That did not work.'; }
      }
      if (ok && (prior || ['youtube', 'result'].includes(queue?.at(-1)?.kind ?? '') || (hit?.kind === 'do' && hit.acts.length === 1 && hit.acts[0].do === 'site' && siteById(hit.acts[0].id)?.search))) {
        web = { conversation: o.conversationId, until: Date.now() + 90_000 };
      }
      if (queue && !ok && say && say !== reports.join('\n')) {
        say = [...reports, say].join('\n');
        saw = run.labels.untrusted;
      }
      if (hit?.kind === 'do' && ['save', 'folder'].includes(hit.tag)) void files.scan(); // so the new name is known at once
      winsAt = 0; // our own step may have changed the windows
      last = ok && hit?.kind === 'do' && hit.acts.length === 1 ? { conversation: o.conversationId, act: hit.acts[0]!, until: Date.now() + 90_000 } : undefined;
      if (ok && go) { if (go.web) web = { conversation: o.conversationId, until: Date.now() + 90_000 }; run.finish('done'); return handle({ ...o, text: go.words }); } // the side is in front: the rest of the sentence is about that window
      run.finish(ok ? 'done' : run.signal.aborted ? 'stopped' : 'failed', say); if (pass) return mixed ? apart() : no;
      c!.time(side ? 'split' : queue ? 'web.tasks' : hit?.kind === 'do' ? hit.tag : lane === 'macro' ? 'macro' : 'plan', lane, performance.now() - t0, ok); return { handled: true, lane, ok, ms: ms(), ...(why ? { why } : {}), ...(say ? { say, ...(saw ? { labels: run.labels } : {}) } : {}) };
    };

    lanes.set(ctx.db, { context: async (fresh) => { if (fresh || Date.now() - winsAt > 400) await windows(); return context(); }, job: (run, text, signal) => new Job({ control: control()!, office, twins, people: (n) => people(ctx, n), tool: (n, i) => tool(run, n, i), folder, dir, prefer, choose, own }, { run, text, signal }) });
    const working = new Map<string, number>();
    ctx.services.provide('fastlane', {
      async tryHandle(o) { working.set(o.conversationId, (working.get(o.conversationId) ?? 0) + 1); try { return await handle(o); } finally { const n = working.get(o.conversationId)! - 1; if (n) working.set(o.conversationId, n); else working.delete(o.conversationId); } },
      atWork: (id) => working.has(id),
      goesOn(text, id) {
        const key = command(text); if (!working.has(id) || !key || !ready() || STOP.test(text.trim()) || STOP.test(key) || STOPPISH.test(text) || takesBack(text) || notPlan(key)) return undefined; const x = context(), h = instant(text, x);
        if (h?.kind === 'do' && needless(h.acts)) return 'now'; return h?.kind === 'do' || split(text, x) || webTasks(text)?.length || orders(text, x) || pageWords(text)?.sure ? 'after' : undefined;
      },
      whole(text) {
        const key = command(text); if (!key || !ready() || takesBack(text) || notPlan(key) || ctx.services.tryGet('video')?.knows(text)) return undefined; const x = context(), h = instant(text, x); if (h?.kind !== 'do' || !h.acts.length) return !h && orders(text, x) && !FREE_END.test(text) && !GONE.test(text) ? 'soon' : undefined; return h.acts.every((a) => closed(a, x)) ? 'now' : h.acts.every((a) => hurries(a) || (ENDED.test(text.trim()) && (a.do === 'type' || a.do === 'keys' || (a.do === 'office' && a.act === 'type')))) ? 'soon' : undefined;
      },
      /** Words so far. Prepares: fresh control list, window list, and a plan once the words rest for 150 ms. The only thing it does by itself is stop. */
      preview(partial) {
        const c = control(); if (!c) return; if ((STOP.test(partial.trim()) || STOP.test(command(partial)) || takesBack(partial)) && c.busy) { c.stop('You said stop.'); return; } c.warm(); if (Date.now() - winsAt > 1500) { winsAt = Date.now(); void windows(); }
        const key = command(partial); if (key === heard) return; heard = key; if (spec && spec.key !== key) drop(); clearTimeout(timer); if (!ready() || webTasks(partial)?.length || key.split(' ').length < 3 || !PLANISH.test(key) || notPlan(key) || wholeWork(partial) || mails(key)) return;
        timer = setTimeout(() => {
          const brain = ctx.services.tryGet('brain'); if (!brain || spec?.key === key || ctx.safety.state.halted || instant(partial, context()) || macros.match(partial)) return;
          const ctl = new AbortController(), q: string[] = []; let end = false, err: unknown, wake = () => {};
          void (async () => { try { for await (const l of planLines(brain, `${facts()}\nSAID: ${partial}`, ctl.signal)) { q.push(l); wake(); } } catch (e) { err = e; } end = true; wake(); })();
          spec = { key, ctl, lines: (async function* () { for (let i = 0; ; ) { while (i < q.length) yield q[i++]!; if (end) { if (err) throw err; return; } await new Promise<void>((r) => { wake = r; }); } })() };
          setTimeout(() => { if (spec?.ctl === ctl) drop(); }, 15_000).unref(); // the sentence never came
        }, 150);
      },
    });
    /** The chat brain can hand over a whole screen job; the fast planner then streams it. */
    ctx.tools.register(defineTool({
      name: 'screen_task', title: 'Do a job on the screen', core: true, description: 'Give a whole job for the owner\'s screen in plain words (open programs, fill, click, search, prepare a message). Fastest way for several steps. It plans, acts and checks by itself and asks the owner where needed. Put every name, text and address it needs into the goal. For mail use the mail tools when they are there.',
      input: z.object({ goal: z.string().min(3).max(4000), lane: z.enum(['desktop', 'browser']).default('desktop') }), risk: 1, kind: 'local', reversible: false, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 15 * 60_000,
      available: () => (process.platform === 'win32' || (control()?.hands.watching ?? false) ? true : 'Screen control works on Windows only.'), preview: (a) => a.goal,
      run: async (a, t) => {
        const c = control(), run = ctx.runs.get(t.runId); if (!c || !run) throw new Error('Screen control is not running.');
        return c.use(run, a.goal.slice(0, 80), t.signal, async (signal) => { await windows(); const job = new Job({ control: c, brain: ctx.services.get('brain'), people: (n) => people(ctx, n), tool: (n, i) => tool(run, n, i), prefer, own }, { run, text: a.goal, ownerText: ownerWords(ctx, run), signal, lane: a.lane }); try { const r = await job.plan(undefined, facts()); if (r.status === 'pass') return 'This is not a screen job. Use another tool.'; if (r.lines.some((l) => CANNOT.test(l))) return `Not finished: ${r.say ?? 'it gave up'}\nThe quick helper gave up here, after: ${r.lines.filter((l) => !/^say\b/i.test(l)).join('; ') || 'nothing'}. What it says about this laptop can be wrong, so do not pass it on. Go on yourself: screen_look and screen_do for the screen, or the tool that is made for this (files, office, blender, paint).`; const page = await job.confirm(); return `Done.${page ? ` ${page}` : ''} Steps: ${r.lines.join('; ')}${r.say ? `\n${r.say}` : ''}`; } catch (e) { if (e instanceof Unsure || e instanceof Refused || e instanceof Replan) return /^Not finished:/.test(e.message) ? e.message : `Not finished: ${e.message}`; throw e; } });
      },
    }));
    ctx.http.route('GET /api/pick', {}, () => picker.state());
    ctx.http.route('GET /api/web-versions', {}, () => { const apps = control()?.desktop.knownApps ?? []; return { sites: SITES.map((s) => ({ id: s.id, name: s.name, how: chosen.get(s.id) ?? 'auto', installed: apps.some((a) => isApp(s, a.name)) })) }; });
    ctx.http.route('PUT /api/web-versions', { body: z.object({ id: z.string().max(40).refine((i) => !!siteById(i), 'I do not know that service.'), how: z.enum(['auto', 'app', 'web']) }) }, (r) => { setChoice(r.body.id, r.body.how); ctx.audit.add('owner', 'web.choice', r.body); return { ok: true }; });
    ctx.http.route('GET /api/own-names', {}, () => ({ names: names.all().map((o) => ({ key: o.key, name: o.name, what: o.url ?? o.target! })) }));
    ctx.http.route('PUT /api/own-names', { body: z.object({ name: z.string().max(60), what: z.string().max(500) }) }, async (r) => { const x = { apps: (control()?.desktop.knownApps ?? []).map((a) => a.name), names: appNames }, name = r.body.name.trim(), to = target(r.body.what, x), no = typeof to === 'string' ? to : !to ? 'I know no page, service or program like that. Write an address such as music.example.in, or a program as it is called in the Start menu.' : nameProblem(name, x); if (no) return { ok: false, why: no }; names.add({ name, ...(to as { url?: string; target?: string }) }); ctx.audit.add('owner', 'own.name', { name }); return { ok: true }; });
    ctx.http.route('DELETE /api/own-names/:key', {}, (r) => { const ok = names.remove(decodeURIComponent(r.params.key!)); ctx.audit.add('owner', 'own.name.removed', { ok }); return { ok }; });
    ctx.http.route('GET /api/macros', {}, () => ({ macros: macros.all() }));
    ctx.http.route('DELETE /api/macros/:name', {}, (r) => ({ ok: macros.forget(r.params.name!) }));
  },
});
