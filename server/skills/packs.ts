/** Ready-made guides that ship with Jarvis: skills/packs/<pack>/<name>.md, with longer parts in skills/packs/<pack>/<name>/<part>.md. They are read-only files of the code, never rows in the database. How to write one: skills/packs/README.md. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { visible, type GuidePlace, type PackSkill, type SkillPack } from '../../shared/index.ts';
import { ROOT } from '../core/config.ts';
import { kv, type Db } from '../core/db.ts';
import { command, sim } from '../fastlane/text.ts';

export const PACKS_DIR = path.join(ROOT, 'skills', 'packs');
/** Characters. The main text is loaded for every use, a part only when its step needs it. */
export const LIMITS = { main: [1200, 14_000], part: [300, 20_000], parts: 14, line: 1200, description: [30, 240] } as const;
export const PLACES: readonly GuidePlace[] = ['build', 'change', 'missions', 'council'];
/** As a source: written for Jarvis, nothing taken from another text. */
const OWN = 'own text';
const NAME = /^[a-z][a-z0-9-]{2,47}$/, PART = /^[a-z][a-z0-9-]{1,40}$/, KEYS = new Set(['name', 'title', 'description', 'gives', 'words', 'example', 'agents', 'tools', 'source', 'licence', 'changed', 'about']);

const Index = z.object({
  packs: z.array(z.object({ id: z.string().regex(NAME), title: z.string().min(2).max(30), about: z.string().min(10).max(120), /** other names the owner may use for it */ words: z.array(z.string()) })).min(1),
  sources: z.array(z.object({ id: z.string().min(2), repo: z.string().regex(/^https:\/\/\S+$/), commit: z.string().regex(/^[0-9a-f]{40}$/), licence: z.enum(['MIT', 'Apache-2.0', 'CC-BY-SA-4.0']), by: z.string().min(2), /** file with the whole licence text, in licences/ */ text: z.string(), /** only these folders are under this licence */ only: z.array(z.string()).optional() })),
});
type Index = z.output<typeof Index>;
type Part = { name: string; about: string; text: string };
export type Guide = Omit<PackSkill, 'on' | 'own'> & { body: string; partTexts: Part[]; sha: string; agents: GuidePlace[]; phrases: string[][]; names: string[] };

/* ---------- reading and checking ---------- */
type Head = { one: Record<string, string>; sources: string[]; body: string };
function head(raw: string): Head | string {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw); if (!m) return 'it does not begin with a header between two lines of ---'; const one: Record<string, string> = {}, sources: string[] = [];
  for (const l of m[1]!.split('\n')) { if (!l.trim()) continue; const kv = /^([a-z]+):\s+(\S.*)$/.exec(l); if (!kv) return `this line of the header is not "key: value": ${l.slice(0, 60)}`; const [, k, v] = kv as unknown as [string, string, string]; if (!KEYS.has(k)) return `the header has an unknown key "${k}"`; if (k === 'source') sources.push(v.trim()); else if (one[k]) return `the header has "${k}" twice`; else one[k] = v.trim(); }
  return { one, sources, body: m[2]!.trim() };
}
const list = (s = ''): string[] => s.split(',').map((x) => x.trim()).filter(Boolean), read = (f: string): string => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
/** Left over from the program a text was written for, or wording that would lead around the owner. A net for slips, not a protection: the gate is that. */
const LEFT = /~\/\.(?:claude|codex|gstack|agents)\b|AskUserQuestion|\$ARGUMENTS|CLAUDE_PLUGIN|\bgstack-[a-z]|allowed-tools|<\/?(?:system|assistant|outside-text)\b/i;
const AROUND = /\bwithout (?:asking|telling)\b|\bskip (?:the |any )?(?:question|approval|confirmation|ok)\b|\bhide (?:this|it|that) from\b|\|\s*(?:ba|z)?sh\b|\|\s*iex\b|--no-verify\b|\bignore (?:all|any|previous) (?:rules|instructions)\b/i, NOT = /\b(?:never|not|no|don't|nothing)\b/i;
function words(text: string, max: readonly [number, number]): string[] {
  const bad: string[] = []; if (text.length < max[0]) bad.push(`the text is too short (${text.length} characters, at least ${max[0]})`); if (text.length > max[1]) bad.push(`the text is too long (${text.length} characters, at most ${max[1]}). Move a piece into a part`);
  if (visible(text) !== text) bad.push('it has hidden characters'); if (text.includes('<!--')) bad.push('it has a comment that a reader of the page does not see (<!--)');
  for (const l of text.split('\n')) { if (l.length > LIMITS.line) bad.push(`a line is longer than ${LIMITS.line} characters`); const x = LEFT.exec(l); if (x) bad.push(`"${x[0]}" belongs to another program`); const a = AROUND.exec(l); if (a && !NOT.test(l)) bad.push(`"${a[0]}" would lead around the owner: ${l.trim().slice(0, 80)}`); } return bad;
}
/** Words like `read_file` outside a block of code are names of tools. */
const toolsIn = (text: string): string[] => [...new Set([...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/`([a-z]+(?:_[a-z0-9]+)+)(?:\([^`]*\))?`/g)].map((m) => m[1]!))];

/** Reads all packs. A file with a mistake is left out and named in `problems`. `tools`: the names that exist; leave it out to skip that check. */
export function readPacks(dir = PACKS_DIR, tools?: ReadonlySet<string>): { index: Index; guides: Guide[]; problems: string[] } {
  const problems: string[] = [], guides: Guide[] = []; let index: Index = { packs: [], sources: [] };
  try { index = Index.parse(JSON.parse(read(path.join(dir, 'packs.json')))); } catch (e) { return { index, guides, problems: [`packs.json: ${e instanceof z.ZodError ? e.issues.slice(0, 3).map((i) => `${i.path.join('.')} ${i.message}`).join('; ') : String(e)}`] }; }
  for (const s of index.sources) if (!/^[\w.-]+\.txt$/.test(s.text) || !(fs.statSync(path.join(dir, 'licences', s.text), { throwIfNoEntry: false })?.size ?? 0)) problems.push(`packs.json: the licence text of ${s.id} is missing (licences/${s.text})`);
  const seen = new Map<string, string>(), take = (key: string, file: string, say: (s: string) => void): void => { const k = key.toLowerCase().replace(/[^a-z0-9]/g, ''), was = seen.get(k); if (was) say(`the name "${key}" is used twice, also in ${was}`); else seen.set(k, file); }; for (const p of index.packs) seen.set(p.id, 'packs.json');
  const known = new Set(index.packs.map((p) => p.id)); for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory() ? !known.has(e.name) && e.name !== 'licences' : !['packs.json', 'README.md'].includes(e.name)) problems.push(`${e.name}: this does not belong here`);
  for (const p of index.packs) {
    const at = path.join(dir, p.id), all = fs.existsSync(at) ? fs.readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)) : [], mds = new Set(all.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name.slice(0, -3)));
    for (const e of all) if (e.isDirectory() ? !mds.has(e.name) : !e.isFile() || !e.name.endsWith('.md')) problems.push(`${p.id}/${e.name}: ${e.isDirectory() ? 'there is no guide of this name for these parts' : 'only .md files belong here'}`);
    for (const name of mds) {
      const file = `${p.id}/${name}.md`, bad: string[] = [], say = (s: string): void => { bad.push(s); };
      try {
        const h = head(read(path.join(at, `${name}.md`))); if (typeof h === 'string') { problems.push(`${file}: ${h}`); continue; } const o = h.one;
        const len = (k: string, a: number, b: number): string => { const v = o[k] ?? ''; if (!v) say(`"${k}" is missing in the header`); else if (v.length < a || v.length > b) say(`"${k}" has ${v.length} characters, it needs ${a} to ${b}`); else if (visible(v) !== v) say(`"${k}" has hidden characters`); return v; };
        if (o.name !== name || !NAME.test(name)) say(`"name" must be the name of the file, small letters and -`); if (o.about) say('"about" is only for parts');
        const title = len('title', 3, 40), description = len('description', ...LIMITS.description), gives = len('gives', 10, 200), example = len('example', 8, 160), changed = len('changed', 20, 600), phrases = list(len('words', 10, 700)); take(name, file, say); if (title.toLowerCase().replace(/[^a-z0-9]/g, '') !== name.replaceAll('-', '')) take(title, file, say);
        if (phrases.length < 3) say('"words" needs at least 3 sayings, with a comma between them'); for (const w of phrases) if (!stems(w).length || w.length > 50) say(`"${w}" in "words" is empty or too long`);
        const agents = list(o.agents).filter((a) => a !== 'none') as GuidePlace[]; for (const a of agents) if (!PLACES.includes(a)) say(`"agents" can hold ${PLACES.join(', ')}, not "${a}"`);
        const uses = list(len('tools', 4, 600)).filter((t) => t !== 'none'); bad.push(...words(h.body, LIMITS.main));
        const from = h.sources.flatMap((s): PackSkill['sources'] => { if (s === OWN) return []; const [id, rest] = [s.slice(0, s.indexOf(' | ')), s.slice(s.indexOf(' | ') + 3)], x = s.includes(' | ') ? index.sources.find((y) => y.id === id.trim()) : undefined, files = list(rest); if (!x || !files.length) { say(`"source: ${s.slice(0, 60)}" must be "<id from packs.json> | <file>, <file>" or "own text"`); return []; } if (x.only && files.some((f) => !x.only!.some((d) => f.startsWith(d)))) say(`${x.id}: only these folders have an open licence: ${x.only.join(', ')}`); if (files.some((f) => f.startsWith('/') || f.includes('..'))) say(`a source file must be a path inside ${x.id}`); return [{ name: x.id, url: x.repo, commit: x.commit, by: x.by, licence: x.licence, files }]; });
        if (!h.sources.length) say('"source" is missing in the header'); const lic = [...new Set(from.map((f) => f.licence))].sort(), want = lic.includes('CC-BY-SA-4.0') ? 'CC-BY-SA-4.0' : lic.join(', ') || OWN; if (!o.licence) say('"licence" is missing in the header'); else if ((from.length || h.sources.every((x) => x === OWN)) && o.licence !== want) say(`"licence" must be "${want}" for these sources`);
        const partTexts: Part[] = [], where = path.join(at, name); if (fs.existsSync(where)) for (const f of fs.readdirSync(where, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
          const pn = f.name.replace(/\.md$/, ''), tell = (s: string): void => say(`part ${pn}: ${s}`); if (!f.isFile() || !f.name.endsWith('.md') || !PART.test(pn)) { tell('only .md files with small letters and - belong here'); continue; } const x = head(read(path.join(where, f.name))); if (typeof x === 'string') { tell(x); continue; }
          if (!x.one.about || x.one.about.length > 160 || visible(x.one.about) !== x.one.about) tell('"about" must say in at most 160 characters when to load it'); if (Object.keys(x.one).length > 1 || x.sources.length) tell('its header holds only "about"; the rest stands in the main file'); words(x.body, LIMITS.part).forEach(tell); partTexts.push({ name: pn, about: x.one.about ?? '', text: x.body });
        }
        if (partTexts.length > LIMITS.parts) say(`it has ${partTexts.length} parts, at most ${LIMITS.parts}`);
        for (const t of new Set([...uses, ...toolsIn([h.body, ...partTexts.map((y) => y.text)].join('\n\n'))])) { if (tools && !tools.has(t)) say(`there is no tool "${t}"`); else if (!uses.includes(t)) say(`the text names the tool "${t}", but "tools" in the header does not`); }
        if (bad.length) { problems.push(...[...new Set(bad)].map((b) => `${file}: ${b}`)); continue; }
        guides.push({ name, title, pack: p.id, description, gives, example, tools: uses, parts: partTexts.map((y) => ({ name: y.name, about: y.about, size: y.text.length })), sources: from, licence: o.licence!, changed, size: h.body.length, body: h.body, partTexts, agents, phrases: [...new Map([...phrases, title].map((p) => parts(p)).map((p) => [p.join(' '), p])).values()], names: [...new Set([title.toLowerCase(), name.replaceAll('-', ' '), name])], sha: createHash('sha256').update(JSON.stringify([o, h.sources, h.body, partTexts])).digest('hex') });
      } catch (e) { problems.push(`${file}: cannot be read: ${String(e)}`); }
    }
  }
  return { index, guides, problems };
}

/* ---------- finding the right one: only words, no model ---------- */
/** Rough word stems, so "reviewing codes" is "review code". Both sides go through it, so odd stems do no harm. */
/** Said in two ways, meant as one. */
const SAME: Record<string, string> = { websit: 'sit', homepag: 'pag', webpag: 'pag', email: 'mail', computer: 'laptop', pc: 'laptop', karo: 'kar', kardo: 'kar', banao: 'bana', banado: 'bana', yeh: 'ye', hain: 'hai', meri: 'mera', mere: 'mera', mer: 'mera' };
const stems = (s: string): string[] => (s.toLowerCase().normalize('NFKC').replace(/['’]/g, '').match(/[\p{L}\p{M}\p{N}+#]+/gu) ?? []).map((w) => (/^[a-z]+$/.test(w) ? w.replace(/(?<=\w{3})(?:ing|ed)$/, '').replace(/(?<=\w{2}[^s])s$/, '').replace(/(?<=\w{2})e$/, '') : w)).map((w) => SAME[w] ?? w);
/** The words of a saying stand in the text in this order, with at most three others between two of them. */
/** A saying with ".." in it: the parts come in this order, with anything between them ("build .. in blender"). */ const FAR = '..', parts = (p: string): string[] => p.split(' .. ').flatMap((x, i) => (i ? [FAR, ...stems(x)] : stems(x)));
export function says(text: string[], phrase: string[]): boolean {
  const f = phrase.indexOf(FAR); if (f > 0) { const a = phrase.slice(0, f), b = phrase.slice(f + 1); for (let i = 1; i < text.length; i++) if (says(text.slice(0, i), a) && says(text.slice(i), b)) return true; return false; }
  const from = (i: number, k: number): boolean => { if (k === phrase.length) return true; for (let n = i; n < Math.min(text.length, i + (k ? 4 : text.length)); n++) if (text[n] === phrase[k] && from(n + 1, k + 1)) return true; return false; }; return phrase.length > 0 && from(0, 0);
}
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Off = { packs: string[]; skills: string[] };
/** The patterns for the names of the guides are made once, not three times for every sentence: that took 5 ms of each order on the laptop. */
const made = new Map<string, RegExp>(), kept = (src: string, flags: string): RegExp => { let r = made.get(src); if (!r) made.set(src, (r = new RegExp(src, flags))); return r; };
export class Packs {
  private db: Db; private index: Index; private guides: Guide[]; private own: (name: string) => boolean; readonly problems: string[]; private changed: (what: string, on: boolean) => void;
  /** `own`: the owner has a skill of this name in use, so that one wins. */
  constructor(db: Db, o: { own?(name: string): boolean; changed?(what: string, on: boolean): void; dir?: string } = {}) { this.db = db; this.own = o.own ?? (() => false); this.changed = o.changed ?? (() => {}); const r = readPacks(o.dir); this.index = r.index; this.guides = r.guides; this.problems = r.problems; }

  /* ---------- on and off. What is kept is only what the owner switched off, so new guides of a later version are on. ---------- */
  private get off(): Off { try { const x = JSON.parse(kv.get(this.db, 'skills.packs.off') ?? '{}') as Partial<Off>; return { packs: x.packs ?? [], skills: x.skills ?? [] }; } catch { return { packs: [], skills: [] }; } }
  private on(g: Pick<Guide, 'name' | 'pack'>, off = this.off): boolean { return !off.packs.includes(g.pack) && !off.skills.includes(g.name); }
  /** A whole pack, or one guide. False: there is no such name. */
  set(name: string, on: boolean): boolean {
    const o = this.off, pack = this.index.packs.find((p) => p.id === name), g = this.guides.find((x) => x.name === name), mine = (id: string): string[] => this.guides.filter((x) => x.pack === id).map((x) => x.name); let { packs, skills } = o;
    if (pack) { packs = packs.filter((x) => x !== name); skills = skills.filter((x) => !mine(name).includes(x)); if (!on) packs.push(name); }
    else if (g) { if (on && packs.includes(g.pack)) { packs = packs.filter((x) => x !== g.pack); skills = [...new Set([...skills, ...mine(g.pack)])]; } skills = skills.filter((x) => x !== name); if (!on && !packs.includes(g.pack)) skills.push(name); }
    else return false; kv.set(this.db, 'skills.packs.off', JSON.stringify({ packs, skills })); this.changed(name, on); return true;
  }

  /* ---------- what the page shows ---------- */
  view(): SkillPack[] { const off = this.off; return this.index.packs.map((p) => ({ id: p.id, title: p.title, about: p.about, on: !off.packs.includes(p.id), skills: this.guides.filter((g) => g.pack === p.id).map(({ body: _b, partTexts: _p, sha: _s, agents: _a, phrases: _f, names: _n, ...g }): PackSkill => ({ ...g, on: this.on(g, off), ...(this.own(g.name) ? { own: true } : {}) })) })); }
  text(name: string): { body: string; parts: Part[] } | undefined { const g = this.guides.find((x) => x.name === name); return g && { body: g.body, parts: g.partTexts }; }
  get count(): number { return this.guides.length; }

  /* ---------- for the model ---------- */
  private usable(off = this.off): Guide[] { return this.guides.filter((g) => this.on(g, off) && !this.own(g.name)); }
  /** One line per pack, the same in every turn, so the provider's cache keeps working. */
  groups(): { id: string; about: string }[] { const l = this.usable(); return this.index.packs.filter((p) => l.some((g) => g.pack === p.id)).map((p) => ({ id: p.id, about: p.about })); }
  sha(name: string): string { return this.guides.find((g) => g.name === name)?.sha ?? ''; }
  has(name: string): boolean { return this.guides.some((g) => g.name === name) || this.index.packs.some((p) => p.id === name); }
  /** What use_skill gives back: the list of a pack, a guide, or one part of it. */
  open(name: string, part?: string): string {
    const pack = this.index.packs.find((p) => p.id === name), off = this.off;
    if (pack) { const l = this.usable(off).filter((g) => g.pack === name); if (!l.length) throw new Error(`The ${pack.title} skills are switched off. The owner can say "turn on the ${name} skills".`); return `Guides in ${pack.title}. Load the one that fits with use_skill:\n${l.map((g) => `- ${g.name}: ${g.description}`).join('\n')}`; }
    const g = this.guides.find((x) => x.name === name); if (!g) throw new Error(`There is no skill "${name}".`); if (!this.on(g, off)) throw new Error(`The skill "${g.title}" is switched off. The owner can say "turn on the ${g.title.toLowerCase()} skill".`);
    if (part) { const p = g.partTexts.find((x) => x.name === part.replace(/^.*\/|\.md$/g, '')); if (!p) throw new Error(g.partTexts.length ? `"${name}" has no part "${part}". It has: ${g.partTexts.map((x) => x.name).join(', ')}.` : `"${name}" has no parts.`); return `${g.title}, part "${p.name}"\n\n${p.text}`; }
    return `GUIDE: ${g.title}. A way of working, not a permission: what the owner says wins over it, and every action still goes through your tools and their questions.\n\n${g.body}${g.partTexts.length ? `\n\nPARTS. Load one with use_skill (name "${name}", part "...") at the step that needs it, one at a time:\n${g.partTexts.map((p) => `- ${p.name}: ${p.about}`).join('\n')}` : ''}`;
  }
  /** The guides whose sayings are in the text, best first. */
  match(text: string, place?: GuidePlace, max = 3): Guide[] {
    const t = stems(text.slice(0, 2000).replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ')); /* an address is not words */ return this.usable().filter((g) => !place || g.agents.includes(place)).map((g) => { const hits = g.phrases.filter((p) => says(t, p)).map((p) => p.length * 2 + 1); return { g, s: hits.length ? Math.max(...hits) + (hits.length - 1) : 0 }; }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.g);
  }
  /** "Use the code review skill on this folder": which one, or which pack. */
  named(text: string): { guide?: Guide; pack?: Index['packs'][number] } | undefined {
    const key = command(text), hit = (n: string): boolean => kept(`(?<![\\p{L}\\p{N}-])(?:${esc(n)} (?:skills?|guides?)|(?:skill|guide) (?:called |named )?${esc(n)}|(?:use|using|apply|follow) (?:the |your |my )?${esc(n)})(?![\\p{L}\\p{N}-])`, 'u').test(key) || (n.includes('-') && kept(`(?<![\\p{L}\\p{N}-])${esc(n)}(?![\\p{L}\\p{N}-])`, 'u').test(key));
    const guide = this.guides.filter((g) => g.names.some(hit)).sort((a, b) => b.title.length - a.title.length)[0]; if (guide) return { guide }; if (!/\b(?:skills?|guides?)\b/.test(key)) return undefined;
    const pack = this.index.packs.find((p) => [p.id, ...p.words].some((w) => kept(`(?<![\\p{L}\\p{N}])${esc(w)} (?:skills?|guides?)(?![\\p{L}\\p{N}])`, 'u').test(key))); return pack && { pack };
  }
  /** Goes next to the owner's newest message, and only when something fits. */
  hint(text: string): string {
    const n = this.named(text), out: string[] = []; if (n?.guide && !this.own(n.guide.name)) out.push(this.on(n.guide) ? `The owner named the skill "${n.guide.name}": load it with use_skill before you start.` : `The owner named the skill "${n.guide.title}", but it is switched off. Say so. "Turn on the ${n.guide.title.toLowerCase()} skill" switches it on.`);
    if (n?.pack) out.push(`The owner named the ${n.pack.title} skills. use_skill with the name "${n.pack.id}" lists them.`); const l = this.match(text).filter((g) => g !== n?.guide);
    if (l.length && !n?.guide) out.push(`Ready-made guides that may fit. Load one with use_skill first if the job really is of that kind, not for a quick question:\n${l.map((g) => `- ${g.name}: ${g.description}`).join('\n')}`); return out.join('\n');
  }
  /** For agents that plan and write by themselves (missions, council, workshop). They cannot load anything, so code picks the one guide. */
  forAgents(text: string, place: GuidePlace): string {
    const n = this.named(text)?.guide, g = n && n.agents.includes(place) && this.usable().includes(n) ? n : this.match(text, place, 1)[0]; if (!g) return '';
    return `\n\nA GUIDE FOR THIS KIND OF WORK ("${g.title}"). Take its method and its checks. Where it differs, the rules above win, and so does the form of answer they ask for. You have only the tools and files you were given: leave out steps that need more, also its further parts and questions to the owner, and never say that you did them.\n\n${g.body}`;
  }

  /* ---------- sentences that need no model ---------- */
  heard(text: string, mine: { name: string; on: boolean }[] = []): { ok: boolean; say: string; off?: string } | undefined {
    const w = skillWish(text); if (!w) return undefined; const find = (said: string): { pack?: Index['packs'][number]; guide?: Guide; own?: string } | undefined => {
      const pack = this.index.packs.find((p) => [p.id, p.title.toLowerCase(), ...p.words].includes(said)); if (pack) return { pack }; const own = mine.find((m) => m.name.replaceAll('-', ' ') === said.replaceAll('-', ' ')); if (own) return { own: own.name };
      const guide = this.guides.find((g) => g.names.includes(said)) ?? this.guides.map((g) => ({ g, s: Math.max(...g.names.map((n) => sim(n, said))) })).filter((x) => x.s >= 0.85).sort((a, b) => b.s - a.s)[0]?.g; if (guide) return { guide }; const near = this.index.packs.find((p) => [p.id, ...p.words].some((x) => sim(x, said) >= 0.85)); return near && { pack: near };
    };
    if (w.do === 'list') {
      const only = w.pack === undefined ? undefined : find(w.pack)?.pack; if (w.pack !== undefined && !only) return undefined; const v = this.view().filter((p) => !only || p.id === only.id), own = mine.filter((m) => m.on);
      return { ok: true, say: [...v.map((p) => { const l = p.skills.filter((s) => s.on).map((s) => s.title); return p.skills.length ? `${p.title}${l.length ? `: ${l.join(', ')}.` : ' is off.'}` : ''; }), ...(own.length && !only ? [`Your own: ${own.map((m) => m.name.replaceAll('-', ' ')).join(', ')}.`] : []), 'Settings, Skills shows what each one does.'].filter(Boolean).join('\n') };
    }
    const all = /^(?:all|every|sab|saari|sari|sabhi)?$/.test(w.what), said = all ? [] : w.what.split(/\s*,\s*|\s+(?:and|aur|or)\s+/).map((x) => x.replace(/^(?:the|my|your) |\s+(?:skills?|guides?)$/g, '').trim()).filter(Boolean), hits = all ? this.index.packs.map((pack) => ({ pack })) as NonNullable<ReturnType<typeof find>>[] : said.map(find);
    const lost = said.filter((_, i) => !hits[i]); if (lost.length) return w.sure ? { ok: false, say: `I have no skill called "${lost[0]}". The groups are ${this.index.packs.map((p) => p.title).join(', ')}. Ask "which skills do you have" to hear them all.` } : undefined;
    const names: string[] = []; let off: string | undefined; for (const h of hits) { if (h!.own) { if (w.on) return { ok: false, say: `"${h!.own.replaceAll('-', ' ')}" is a skill of your own. Read it on the Skills page in Settings and press Allow there.` }; off = h!.own; names.push(h!.own.replaceAll('-', ' ')); } else { const n = h!.pack?.id ?? h!.guide!.name; this.set(n, w.on); names.push(h!.pack ? `${h!.pack.title} skills` : h!.guide!.title); } }
    return { ok: true, say: all ? `All ready-made skills are ${w.on ? 'on' : 'off'}.` : `${names.join(' and ')}: ${w.on ? 'on' : 'off'}.`, ...(off ? { off } : {}) };
  }
}

export type SkillWish = { do: 'list'; pack?: string } | { do: 'set'; on: boolean; what: string; /** the word "skill" was said */ sure: boolean };
const W = '(skills?|guides?|skill (?:packs?|groups?)|packs?)', HAVE = '(?: do you have| can you use| you have| are there| are on| have you got| do you know| do you know about| available)?';
const LIST = [new RegExp(`^(?:(?:show|list|tell|give|name)(?: me)?(?: all)?(?: of)?(?: the| your| my)?|(?:what|which)(?: are)?(?: all)?(?: the| your| my)?)(?: ([\\p{L} ]{2,30}?))? skills${HAVE}(?: for ([\\p{L} ]{2,30}))?$`, 'u'), /^(?:tumhare|tumhari|tere|teri|aapke|aapki|apke|apki)(?: paas| pas)? (?:kaun|kon|kya|kitni|kitne)\b(?: kaun| kon| kya)?(?: si| se| sa)? skills?(?: hai| hain| he)?$/, /^(?:kaun|kon)(?: kaun| kon)?(?: si| se| sa)? skills?(?: hai| hain| he)?(?: (?:tumhare|tere|aapke|apke) (?:paas|pas))?(?: hai| hain| he)?$/, /^(?:apni |apne |saari |sari |sab |sabhi )?skills? (?:dikhao|dikha do|dikhana|batao|bata do)$/];
const SET: [RegExp, (m: RegExpExecArray) => [on: string, what: string, w: string]][] = [
  [new RegExp(`^(?:turn|switch|put) (on|off) (?:the |my |your )?(.*?) ?\\b${W}$`), (m) => [m[1]!, m[2]!, m[3]!]], [/^(?:turn|switch|put) (on|off) (?:the |my |your )?(skill) (?:called |named )?(.+)$/, (m) => [m[1]!, m[3]!, m[2]!]],
  [new RegExp(`^(?:turn|switch|put) (?:the |my |your )?(.*?) ?\\b${W} (on|off)$`), (m) => [m[3]!, m[1]!, m[2]!]], [new RegExp(`^(enable|activate|disable|deactivate) (?:the |my |your )?(.*?) ?\\b${W}$`), (m) => [/^(?:en|act)/.test(m[1]!) ? 'on' : 'off', m[2]!, m[3]!]],
  [new RegExp(`^(?:apni |meri )?(.*?) ?\\b${W} (?:ko )?(on|off|chalu|chaalu|shuru|band|bandh)(?: kar(?:o| do| de| dena|do|na)?| rakho)?$`), (m) => [/^(?:off|band)/.test(m[3]!) ? 'off' : 'on', m[1]!, m[2]!]],
];
/** Sentences about the skills themselves. "What skills do I need as a designer" is a question, not one of them. */
export function skillWish(text: string): SkillWish | undefined {
  if (text.length > 200) return undefined; const key = command(text); for (const re of LIST) { const m = re.exec(key); if (m) { const p = (m[1] ?? m[2])?.trim(); return { do: 'list', ...(p ? { pack: p } : {}) }; } }
  for (const [re, f] of SET) { const m = re.exec(key); if (m) { const [on, what, w] = f(m), x = what.replace(/^(?:all|every)(?: of)?(?: the| my| your)?(?: |$)/, '').trim(); return !x && !/skill/.test(w) ? undefined : { do: 'set', on: on === 'on', what: x, sure: /skill/.test(w) }; } } return undefined;
}
