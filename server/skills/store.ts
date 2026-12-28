import { createHash } from 'node:crypto';
import * as z from 'zod';
import { canon, errorText, visible, type GuidePlace, type RunHandle, type Skill, type SkillState, type SkillsService, type ToolResult } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { NOT_FOR_AGENTS } from '../swarm/engine.ts';
import { Packs } from './packs.ts';
import { runSandboxed } from './sandbox.ts';

const NAME = /^[a-z][a-z0-9-]{1,47}$/;
export const Draft = z.object({
  name: z.string().regex(NAME, 'small letters, numbers and -'), kind: z.enum(['guide', 'macro', 'code']), description: z.string().min(5).max(300),
  /** guide: the text. code: the JavaScript. macro: JSON list of { tool, args }. */
  body: z.string().min(1).max(20_000),
  tools: z.array(z.string().max(64)).max(12).default([]),
  /** name -> what it is */
  params: z.record(z.string().regex(/^[a-zA-Z_]\w{0,30}$/), z.string().max(200)).default({}),
  tests: z.array(z.object({ args: z.unknown(), expect: z.unknown(), given: z.array(z.object({ tool: z.string().max(64), result: z.unknown() })).max(20).optional() })).max(8).default([]),
});
export type Draft = z.output<typeof Draft>;
const Steps = z.array(z.object({ tool: z.string(), args: z.record(z.string(), z.unknown()).default({}) })).min(1).max(15);
type Test = { args: unknown; expect: unknown; given?: { tool: string; result: unknown }[]; ok?: boolean; got?: unknown };
type Manifest = { body: string; tools: string[]; params: Record<string, string>; tests: Test[]; warnings: string[] };
type Row = { name: string; version: number; kind: Skill['kind']; description: string; source: Skill['source']; state: SkillState; sha: string; manifest: string; untrusted: number; created: number; approved_at: number | null; last_used: number | null };
export type FullSkill = Skill & { params: Record<string, string> };

/** Everything the owner sees and approves goes into the hash. Test results do not: they are only a report. */
const hash = (r: Pick<Row, 'name' | 'version' | 'kind' | 'description' | 'source' | 'untrusted'>, m: Manifest): string => createHash('sha256').update(canon([r.name, r.version, r.kind, r.description, r.source, r.untrusted, m.body, m.tools, m.params, m.tests.map(({ args, expect, given }) => ({ args, expect, given })), m.warnings])).digest('hex');

/** Things a reader could miss in code. A hint for the owner, not a protection: the sandbox and the gate are that. */
export function warningsFor(d: Draft): string[] {
  const w: string[] = [], b = d.body; if (visible(b) !== b) w.push('Contains hidden characters.');
  if (d.kind === 'code') {
    if (/\beval\b|\bFunction\s*\(|\.constructor\b|import\s*\(/.test(b)) w.push('Builds code while it runs.');
    if (/\batob\b|fromCharCode|\\x[0-9a-f]{2}|\\u[0-9a-f]{4}/i.test(b)) w.push('Contains encoded text.');
    if (/\bcall\s*\(\s*[^'"`\s]/.test(b)) w.push('Chooses a tool by a value, not by a fixed name.');
  }
  for (const u of new Set([...b.matchAll(/https?:\/\/([^/'"`\s)]+)/g)].map((m) => m[1]))) w.push(`Mentions the address ${u}.`);
  if (b.split('\n').some((l) => l.length > 400)) w.push('Has very long lines.'); return w;
}

/** The text inside the "outside text" box, for code that wants to read it. The run is already marked, and the skill's own answer gets a new box. */
const unwrap = (s: string): string => s.match(/^<outside-text id="([0-9a-f]+)"[^>]*>\n([\s\S]*)\n<\/outside-text id="\1">/)?.[2] ?? s;
const asValue = (s: string): unknown => { try { return JSON.parse(s) as unknown; } catch { return s; } };

export class Skills implements SkillsService {
  private c: ModuleContext; /** ready-made guides, files of the code */ readonly packs: Packs;
  constructor(c: ModuleContext) { this.c = c; this.packs = new Packs(c.db, { own: (n) => this.inUse(n), changed: (name, on) => { c.audit.add('owner', on ? 'skill.on' : 'skill.off', { name, pack: true }); c.bus.emit({ type: 'skill.changed', name }); } }); }

  /* ---------- ready-made guides. A skill of the owner with the same name wins. ---------- */
  inUse(name: string): boolean { return !!(this.used ??= this.c.db.prepare("select 1 from skills where name=? and state='active'")).get(name); } /** asked once for each guide in every sentence */ private used?: ReturnType<ModuleContext['db']['prepare']>;
  groups(): { id: string; about: string }[] { return this.packs.groups(); }
  hint(text: string): string { return this.packs.hint(text); }
  guide(text: string, place: GuidePlace): string { return this.packs.forAgents(text, place); }
  near(text: string): boolean { return !!this.packs.named(text); }
  heard(text: string): { ok: boolean; say: string } | undefined { const r = this.packs.heard(text, this.list().map((s) => ({ name: s.name, on: s.state === 'active' }))); if (r?.off) this.off(r.off); return r && { ok: r.ok, say: r.say }; }

  private rows(name?: string): Row[] { return this.c.db.prepare('select * from skills where (@n is null or name=@n) order by name, version desc').all({ n: name ?? null }) as Row[]; }
  private view(r: Row): FullSkill { const m = JSON.parse(r.manifest) as Manifest; return { name: r.name, kind: r.kind, version: r.version, description: r.description, source: r.source, state: r.state, sha: r.sha, tools: m.tools, untrusted: !!r.untrusted, body: m.body, tests: m.tests, params: m.params, warnings: m.warnings, created: r.created, lastUsed: r.last_used ?? undefined }; }
  /** The version in use, or the newest one. */
  get(name: string): FullSkill | undefined { const rs = this.rows(name), r = rs.find((x) => x.state === 'active') ?? rs[0]; return r && this.view(r); }
  version(name: string, version: number): FullSkill | undefined { const r = this.rows(name).find((x) => x.version === version); return r && this.view(r); }
  /** Per name: the newest version, and the version in use when that is an older one. */
  list(): FullSkill[] { const top = new Map<string, number>(); return this.rows().filter((r) => { const first = !top.has(r.name); if (first) top.set(r.name, r.version); return first || r.state === 'active'; }).map((r) => this.view(r)); }
  versions(name: string): FullSkill[] { return this.rows(name).map((r) => this.view(r)); }
  summary(): { name: string; description: string }[] { return this.rows().filter((r) => r.state === 'active').map((r) => { const p = Object.keys((JSON.parse(r.manifest) as Manifest).params); return { name: r.name, description: r.description + (p.length ? ` (args: ${p.join(', ')})` : '') }; }); }

  /** Problems that make a draft unusable. */
  private check(d: Draft): string[] {
    const bad: string[] = [];
    for (const t of d.tools) if (NOT_FOR_AGENTS.has(t)) bad.push(`A skill may not use "${t}".`); else if (!this.c.tools.get(t)) bad.push(`There is no tool "${t}".`);
    if (d.kind === 'macro') {
      const s = Steps.safeParse(asValue(d.body)); if (!s.success) bad.push('The body of a macro must be a JSON list of { "tool", "args" }.');
      else for (const x of s.data) { if (!d.tools.includes(x.tool)) bad.push(`"${x.tool}" is used but not in the tool list.`); for (const m of JSON.stringify(x.args).matchAll(/\{\{(.*?)\}\}/g)) if (!(m[1]! in d.params)) bad.push(`{{${m[1]}}} is not one of its values.`); }
    }
    return [...new Set(bad)];
  }

  /** Saves a new version and tests it with the network off. Nothing runs for real and nothing is switched on. */
  async propose(input: unknown, o: { source: Skill['source']; untrusted: boolean; signal: AbortSignal }): Promise<{ skill: FullSkill; ok: boolean; problems: string[] }> {
    const p = Draft.safeParse(input); if (!p.success) throw new Error(p.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || 'skill'}: ${i.message}`).join('; '));
    const d = p.data; d.tools = [...new Set(d.tools)]; const problems = this.check(d), tests: Test[] = []; this.c.safety.check();
    if (d.kind === 'code' && !d.tests.length) problems.push('A code skill needs at least one test.');
    if (!problems.length) for (const t of d.tests) { try { const got = await this.dry(d, t, o.signal); const ok = d.kind === 'code' ? canon(got) === canon(t.expect) : true; tests.push({ ...t, ok, got }); if (!ok) problems.push(`Test with ${cut(canon(t.args))} gave ${cut(canon(got))}, expected ${cut(canon(t.expect))}.`); } catch (e) { if (o.signal.aborted) throw e; tests.push({ ...t, ok: false, got: errorText(e) }); problems.push(`Test with ${cut(canon(t.args))} failed: ${errorText(e)}`); } }
    else tests.push(...d.tests);
    const m: Manifest = { body: d.body, tools: d.tools, params: d.params, tests, warnings: warningsFor(d) }, version = (this.rows(d.name)[0]?.version ?? 0) + 1, state: SkillState = problems.length ? 'draft' : 'waiting';
    const base = { name: d.name, version, kind: d.kind, description: d.description, source: o.source, untrusted: o.untrusted ? 1 : 0 }, sha = hash(base, m);
    this.c.db.prepare("update skills set state='off' where name=? and state='waiting'").run(d.name); // a draft stays a draft: it did not pass
    this.c.db.prepare('insert into skills(name,version,kind,description,source,state,sha,manifest,untrusted,created) values(@name,@version,@kind,@description,@source,@state,@sha,@manifest,@untrusted,@created)').run({ ...base, state, sha, manifest: JSON.stringify(m), created: Date.now() });
    this.c.audit.add(o.source === 'owner' ? 'owner' : 'jarvis', 'skill.new', { name: d.name, version, kind: d.kind, sha, state, problems }); this.c.bus.emit({ type: 'skill.changed', name: d.name });
    return { skill: this.version(d.name, version)!, ok: !problems.length, problems };
  }

  /** One test. code: in the sandbox, tool answers are the recorded ones. macro: arguments are checked against the tools; nothing runs. */
  private async dry(d: Draft, t: Test, signal: AbortSignal): Promise<unknown> {
    if (d.kind === 'guide') return 'text only';
    if (d.kind === 'macro') return fill(Steps.parse(asValue(d.body)), t.args).map((s) => { const r = this.c.tools.get(s.tool)!.input.safeParse(s.args); if (!r.success) throw new Error(`${s.tool}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`); return s; });
    const rest = [...(t.given ?? [])];
    return runSandboxed(this.c.safety, { code: d.body, args: t.args, signal, onCall: (tool) => { if (!d.tools.includes(tool)) return Promise.reject(new Error(`"${tool}" is not in the skill's tool list.`)); const i = rest.findIndex((g) => g.tool === tool); return i < 0 ? Promise.reject(new Error(`The test has no recorded answer for "${tool}".`)) : Promise.resolve(rest.splice(i, 1)[0]!.result); } });
  }

  /** Reads a version again and compares it with its hash. A changed byte switches it off. */
  verified(name: string, sha?: string): FullSkill {
    const r = this.rows(name).find((x) => (sha ? x.sha === sha : x.state === 'active')); if (!r) throw new Error(sha ? 'That version is gone. Look at the skill again.' : `There is no active skill "${name}".`);
    if (hash(r, JSON.parse(r.manifest) as Manifest) !== r.sha) { this.c.db.prepare("update skills set state='changed' where name=? and version=?").run(r.name, r.version); this.c.audit.add('jarvis', 'skill.changed', { name, version: r.version }); this.c.bus.emit({ type: 'skill.changed', name }); throw new Error(`The skill "${name}" was changed after it was approved, so I switched it off.`); }
    return this.view(r);
  }

  /** Only reached by the owner's click: the page's route, or a gate approval that showed this exact text. */
  activate(name: string, sha: string, how: string): FullSkill {
    const s = this.verified(name, sha); if (s.state === 'draft') throw new Error('This version did not pass its tests.'); if (s.state === 'changed') throw new Error('This version was changed after it was made.');
    if ((s.kind === 'code' && !s.tests?.length) || s.tests?.some((t) => t.ok !== true) || s.tools.some((t) => NOT_FOR_AGENTS.has(t))) throw new Error('This version did not pass its tests.'); // older data can have it as "off"
    this.c.db.transaction(() => { this.c.db.prepare("update skills set state='off' where name=? and state='active'").run(name); this.c.db.prepare("update skills set state='active', approved_at=? where name=? and version=?").run(Date.now(), name, s.version); }).immediate();
    this.c.audit.add('owner', 'skill.on', { name, version: s.version, sha, how }); this.c.bus.emit({ type: 'skill.changed', name }); return this.version(name, s.version)!;
  }
  off(name: string): boolean { const n = this.c.db.prepare("update skills set state='off' where name=? and state in ('active','waiting')").run(name).changes; if (n) { this.c.audit.add('owner', 'skill.off', { name }); this.c.bus.emit({ type: 'skill.changed', name }); } return n > 0; }
  remove(name: string): boolean { const n = this.c.db.prepare('delete from skills where name=?').run(name).changes; if (n) { this.c.audit.add('owner', 'skill.delete', { name }); this.c.bus.emit({ type: 'skill.changed', name }); } return n > 0; }

  /** The whole truth for the question to the owner. Built by code. */
  preview(s: FullSkill): string {
    const kind = { guide: 'Text instructions', macro: 'Fixed list of steps', code: 'Program (runs in a closed sandbox, no internet or files)' }[s.kind], n = s.tests?.length ?? 0, good = s.tests?.filter((t) => t.ok).length ?? 0;
    return [`Skill: ${s.name}, version ${s.version}`, `What it does: ${s.description}`, `Kind: ${kind}`, `Tools it may ask for: ${s.tools.join(', ') || 'none'}. Each use is still checked, and asks you when needed.`,
      ...(Object.keys(s.params).length ? [`Values it takes: ${Object.entries(s.params).map(([k, v]) => `${k} (${v})`).join(', ')}`] : []),
      s.kind === 'code' ? `Tests: ${good} of ${n} passed, with the network off and recorded tool answers.` : s.kind === 'macro' ? `Steps checked, not run: ${good} of ${n}.` : 'Tests: none (text only).',
      ...(s.untrusted ? ['Careful: made while text from outside (web, mail or screen) was in use.'] : []), ...(s.warnings ?? []).map((w) => `Careful: ${w}`), '', '--- full text ---', s.body ?? ''].join('\n');
  }

  /** Uses an active skill. Every tool call inside goes through a run of its own, so through the gate. */
  async run(name: string, args: unknown, parent: RunHandle, callId: string, report: (s: string) => void, signal: AbortSignal): Promise<{ value: unknown; untrusted: boolean; /** the text the owner accepted, word for word */ guide?: boolean }> {
    const s = this.verified(name); this.c.db.prepare('update skills set last_used=? where name=? and version=?').run(Date.now(), name, s.version);
    if (s.kind === 'guide') return { value: s.body ?? '', untrusted: false, guide: true };
    const run = this.c.runs.create({ origin: parent.origin, title: `Skill: ${name}`, parent, agentId: parent.agentId, tools: s.tools, signal, maxToolCalls: 50 }); let n = 0;
    const call = async (tool: string, a: unknown): Promise<unknown> => {
      if (!s.tools.includes(tool)) throw new Error(`"${tool}" is not in the skill's tool list.`); report(`${name}: ${tool}`);
      const r = await run.exec({ callId: `${callId}-${++n}`, name: tool, input: a }), t = this.whole(r, run.id); if (!r.ok) throw new Error(unwrap(t).slice(0, 1000)); return asValue(unwrap(t));
    };
    let ok = false;
    try {
      let value: unknown;
      if (s.kind === 'macro') { const out: { tool: string; result: unknown }[] = []; for (const step of fill(Steps.parse(asValue(s.body ?? '')), args)) out.push({ tool: step.tool, result: await call(step.tool, step.args) }); value = out; }
      else value = await runSandboxed(this.c.safety, { code: s.body ?? '', args, signal: run.signal, onCall: call });
      ok = true; return { value, untrusted: run.labels.untrusted };
    } finally { run.finish(ok ? 'done' : 'failed'); }
  }
  private whole(r: ToolResult, runId: string): string { const t = r.content.map((b) => (b.type === 'text' ? b.text : '[picture]')).join('\n'), id = t.match(/Use read_artifact with id "([\w-]{8,40})"/)?.[1], a = id ? this.c.artifacts.info(id) : undefined; return a?.runId === runId ? (this.c.artifacts.read(a.id)?.toString('utf8') ?? t) : t; }
}
const cut = (s: string): string => (s.length > 160 ? s.slice(0, 159) + '…' : s);

/** Puts values into {{name}}. A value that stands alone keeps its type. */
export function fill(steps: z.output<typeof Steps>, args: unknown): z.output<typeof Steps> {
  const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const need = (k: string): unknown => { if (!Object.hasOwn(a, k)) throw new Error(`The value "${k}" is missing.`); return a[k]; };
  const go = (v: unknown): unknown => { if (typeof v === 'string') { const one = v.match(/^\{\{(\w+)\}\}$/); return one ? need(one[1]!) : v.replace(/\{\{(\w+)\}\}/g, (_, k: string) => { const x = need(k); return typeof x === 'string' ? x : JSON.stringify(x); }); } if (Array.isArray(v)) return v.map(go); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, go(x)])); return v; };
  return steps.map((s) => ({ tool: s.tool, args: go(s.args) as Record<string, unknown> }));
}
