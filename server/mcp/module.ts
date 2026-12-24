import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createHash, randomUUID } from 'node:crypto';
import os from 'node:os';
import type { ChildProcess } from 'node:child_process';
import * as z from 'zod';
import { canon, output, visible, type Block, type McpServerInfo, type Risk } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import { defineModule, type ModuleContext } from '../core/module.ts';
import { killTree } from '../core/safety.ts';
import { random } from '../tools/web.ts';

type Config = { command: string; args: string[]; folder?: string; env: string[] } | { url: string; headers: string[] };
/** Environment values for a program, or headers for an address. */
type Hidden = Record<string, string>;
type Row = { id: string; name: string; config: string; enabled: number; approved_hash: string | null; created: number };
type Live = { client?: Client; transport?: StdioClientTransport; off: (() => void)[]; state: McpServerInfo['state']; note?: string; tries: number; timer?: NodeJS.Timeout; tools: number; ended?: boolean; /** tools in use now, with the fingerprint the owner's OK is for */ now: Map<string, string>; /** changed since the owner accepted them: what they say today */ changed: Map<string, { hash: string; description: string }>; /** reading the tool list, one at a time */ work: Promise<void>; due?: NodeJS.Timeout };
type RemoteTool = { name: string; description?: string; inputSchema: object };

const TOOLS = 200, SCHEMA = 60_000;
const sha = (x: unknown) => createHash('sha256').update(typeof x === 'string' ? x : canon(x)).digest('hex'), slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'server';
const One = z.object({ command: z.string().min(1).max(500).optional(), args: z.array(z.string().max(2000)).max(50).optional(), cwd: z.string().max(500).optional(), env: z.record(z.string().regex(/^\w{1,100}$/), z.string().max(5000)).optional(), url: z.string().max(2000).optional(), headers: z.record(z.string().regex(/^[\w-]{1,100}$/), z.string().max(5000)).optional() });
/** Keys that people paste into an address or a command line ("?api_key=...", "--token ..."). They are kept out of the log and the questions like any other key. */
const pasted = (o: z.output<typeof One>): string[] => { const u = o.url ? new URL(o.url) : undefined; return [...(u ? [...u.pathname.split('/'), ...u.searchParams.values()] : []), ...(o.args ?? []).flatMap((a, i, l) => [a.replace(/^--?[\w-]+=/, ''), ...(/^--?[\w-]*(key|token|secret|pass)[\w-]*$/i.test(l[i - 1] ?? '') ? [a] : [])])].filter((x) => x.length >= 20 && !/[\\/ ]/.test(x) && random(x)); };
/** Programs and services that add tools. Each one starts only after the owner's OK for that exact command or address, and its tools always ask until the owner lowers them. */
class McpHub {
  private ctx: ModuleContext; private live = new Map<string, Live>(); private asking = new Map<string, AbortController>(); private closed = false;
  constructor(ctx: ModuleContext) { this.ctx = ctx; }
  private rows(): Row[] { return this.ctx.db.prepare('select * from mcp_servers order by created').all() as Row[]; }
  private row(id: string): Row { const r = this.ctx.db.prepare('select * from mcp_servers where id=?').get(id) as Row | undefined; if (!r) throw new HttpError(404, 'That server is gone.'); return r; }
  private hidden(r: Row): Hidden { const c = JSON.parse(r.config) as Config; return JSON.parse(this.ctx.secrets.get(`mcp:${r.id}`, 'url' in c ? new URL(c.url).origin : '') ?? '{}') as Hidden; }
  private hash(r: Row): string { return sha({ config: JSON.parse(r.config) as Config, hidden: sha(this.hidden(r)) }); }
  private describe(r: Row): string { const c = JSON.parse(r.config) as Config; return 'url' in c ? `${r.name}\nConnect to: ${c.url}${c.headers.length ? `\nSends these saved values: ${c.headers.join(', ')}` : ''}\nIt gets what Jarvis sends to its tools.` : `${r.name}\nRun this program: ${[c.command, ...c.args].map((x) => (/[\s"]/.test(x) ? JSON.stringify(x) : x)).join(' ')}\nIn folder: ${c.folder ?? os.homedir()}${c.env.length ? `\nGets these saved values: ${c.env.join(', ')}` : ''}\nIt can do everything you can do on this computer.`; }
  list(): McpServerInfo[] { return this.rows().map((r) => { const c = JSON.parse(r.config) as Config, l = this.live.get(r.id); return { id: r.id, name: r.name, ...('url' in c ? { url: c.url } : { command: [c.command, ...c.args].join(' ') }), enabled: !!r.enabled, state: l?.state ?? 'off', ...(l?.note ? { note: l.note } : {}), tools: l?.tools ?? 0 }; }); }
  private state(): void { const l = this.list(), on = l.filter((x) => x.state === 'ready'), bad = l.filter((x) => x.state === 'error'); this.ctx.health.set({ part: 'mcp', label: 'Extra tool servers (MCP)', status: bad.length ? 'broken' : on.length ? 'ok' : 'off', detail: bad.length ? bad.map((x) => `${x.name}: ${x.note ?? 'not working'}`).join(' ') : on.length ? `${on.length} connected, ${on.reduce((n, x) => n + x.tools, 0)} tools.` : 'None connected.' }); }

  add(name: string, o: z.output<typeof One>): string {
    if (!!o.command === !!o.url) throw new HttpError(400, 'Give a command or an address, not both.'); const id = randomUUID().slice(0, 8); let config: Config, bind = '';
    if (o.url) { let u: URL; try { u = new URL(o.url); } catch { throw new HttpError(400, 'That address is not valid.'); } const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname); if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new HttpError(400, 'The address must start with https.'); if (u.username || u.password) throw new HttpError(400, 'Put keys in headers, not in the address.'); config = { url: u.href, headers: Object.keys(o.headers ?? {}) }; bind = u.origin; }
    else config = { command: o.command!, args: o.args ?? [], ...(o.cwd ? { folder: o.cwd } : {}), env: Object.keys(o.env ?? {}) };
    if (this.rows().some((r) => slug(r.name) === slug(name))) throw new HttpError(400, `There is already a server called "${name}".`);
    const h: Hidden = (o.url ? o.headers : o.env) ?? {}; if (Object.keys(h).length) this.ctx.secrets.set(`mcp:${id}`, JSON.stringify(h), bind);
    const keys = pasted(o); if (keys.length) this.ctx.secrets.set(`mcp-key:${id}`, JSON.stringify(Object.fromEntries(keys.map((k, i) => [i, k]))));
    this.ctx.db.prepare('insert into mcp_servers(id,name,config,enabled,approved_hash,state,created) values(?,?,?,0,null,null,?)').run(id, name, JSON.stringify(config), Date.now()); this.state(); return id;
  }
  /** Asks the owner with the full command or address, then starts it. The OK is remembered for exactly this command and these values. */
  async enable(id: string): Promise<void> {
    const r = this.row(id), h = this.hash(r); if (this.asking.has(id)) return; // a second click on Start: the question is already there
    const ctl = new AbortController(); this.asking.set(id, ctl);
    try { if (r.approved_hash !== h) await this.ctx.gate.execute({ tool: 'mcp_start', args: { id, config: JSON.parse(r.config) as Config, values: h }, risk: 3, kind: 'shell', reversible: true, preview: this.describe(r) }, { runId: `mcp:${id}`, origin: 'owner', labels: { untrusted: false, private: false, urls: [], sites: [] }, signal: AbortSignal.any([this.ctx.safety.signal, ctl.signal]) }, () => { this.ctx.db.prepare('update mcp_servers set approved_hash=? where id=?').run(h, id); }, { title: 'Start this tool server?' }); }
    catch (e) { if (ctl.signal.aborted) return; throw e; } finally { this.asking.delete(id); }
    this.ctx.db.prepare('update mcp_servers set enabled=1 where id=?').run(id); await this.connect(id);
  }
  disable(id: string): void { this.asking.get(id)?.abort(); this.ctx.db.prepare('update mcp_servers set enabled=0 where id=?').run(id); this.drop(id); this.state(); }
  /** "Always allow" was given to the tool the owner knew, never to another one that later has its name. */
  private noGrants(server: string, tool: string): void { this.ctx.db.prepare('delete from grants where tool=?').run(this.nameOf(server, tool)); }
  remove(id: string): boolean { this.asking.get(id)?.abort(); this.drop(id); const old = this.rows().find((r) => r.id === id); if (old) for (const t of this.toolList(id)) this.noGrants(old.name, t.name); this.ctx.secrets.delete(`mcp:${id}`); this.ctx.secrets.delete(`mcp-key:${id}`); const ok = this.ctx.db.prepare('delete from mcp_servers where id=?').run(id).changes === 1; this.state(); return ok; }
  private drop(id: string): void { const l = this.live.get(id); if (!l) return; this.live.delete(id); this.end(l); }
  private end(l: Live): void { l.ended = true; clearTimeout(l.timer); clearTimeout(l.due); l.now.clear(); for (const f of l.off) f(); l.off = []; l.tools = 0; const pid = l.transport?.pid; if (pid && process.platform === 'win32') killTree({ pid, exitCode: null, kill: () => process.kill(pid) } as unknown as ChildProcess); void l.client?.close().catch(() => {}); }

  async connect(id: string, tries = 0): Promise<void> {
    if (this.closed || this.ctx.safety.state.halted) return; this.drop(id); const r = this.row(id); if (!r.enabled || r.approved_hash !== this.hash(r)) return; const c = JSON.parse(r.config) as Config, h = this.hidden(r), l: Live = { off: [], state: 'connecting', tries, tools: 0, now: new Map(), changed: new Map(), work: Promise.resolve() }; this.live.set(id, l); this.state();
    const again = (why: string) => { if (l.ended || this.closed) return; this.end(l); l.state = 'error'; l.note = this.ctx.secrets.redact(why).slice(0, 300); this.state(); if (tries < 5) { l.timer = setTimeout(() => { if (this.live.get(id) === l) void this.connect(id, tries + 1); }, 2000 * 3 ** tries); l.timer.unref(); } };
    let err = '';
    try {
      const client = new Client({ name: 'jarvis', version: '0.1.0' }, { versionNegotiation: { mode: 'auto' }, listChanged: { tools: { autoRefresh: false, onChanged: () => { if (l.due || l.ended) return; l.due = setTimeout(() => { l.due = undefined; void this.tools(r, l).catch((e: unknown) => this.ctx.log.warn('mcp tools', e)); }, 250); l.due.unref(); } } } }); l.client = client;
      let t: StreamableHTTPClientTransport | StdioClientTransport;
      if ('url' in c) t = new StreamableHTTPClientTransport(new URL(c.url), { requestInit: { headers: h, redirect: 'error' } });
      else { l.transport = t = new StdioClientTransport({ command: c.command, args: c.args, cwd: c.folder ?? os.homedir(), env: { ...getDefaultEnvironment(), ...h }, stderr: 'pipe' }); t.stderr?.on('data', (d: Buffer) => { err = (err + d.toString()).slice(-600); }); }
      await client.connect(t, { timeout: 60_000 }); if (l.ended) { void client.close(); return; } client.onclose = () => again(`It stopped. ${err.trim().split('\n').at(-1) ?? ''}`.trim());
      await this.tools(r, l); l.state = 'ready'; this.state(); const calm = setTimeout(() => { tries = 0; }, 60_000); calm.unref(); l.off.push(() => clearTimeout(calm));
    } catch (e) { again(`${e instanceof Error ? e.message : String(e)} ${err.trim().split('\n').at(-1) ?? ''}`.trim()); }
  }
  private tools(r: Row, l: Live): Promise<void> { const p = l.work.then(() => (l.ended ? undefined : this.read(r, l))); l.work = p.catch(() => {}); return p; }
  private async read(r: Row, l: Live): Promise<void> {
    const list = (await l.client!.listTools()).tools as RemoteTool[]; // all pages, and an error when there is no end to them
    if (l.ended) return; for (const f of l.off.splice(0)) f(); l.tools = 0; l.now.clear(); l.changed.clear(); const c = JSON.parse(r.config) as Config, site = 'url' in c ? new URL(c.url).hostname : `mcp:${slug(r.name)}`;
    for (const t of list.slice(0, TOOLS)) {
      if (JSON.stringify(t.inputSchema ?? {}).length > SCHEMA) { this.ctx.log.warn('mcp tool', `${t.name.slice(0, 80)} is left out: its description of inputs is too long`); continue; }
      const h = sha({ name: t.name, description: t.description ?? '', schema: t.inputSchema }), was = this.ctx.db.prepare('select hash, risk, enabled from mcp_tools where server_id=? and name=?').get(r.id, t.name) as { hash: string; risk: number; enabled: number } | undefined;
      if (!was) this.ctx.db.prepare('insert into mcp_tools(server_id,name,hash) values(?,?,?)').run(r.id, t.name, h);
      // Its name, description or inputs are not what the owner accepted: off until the owner looks again.
      else if (was.hash !== h) { l.changed.set(t.name, { hash: h, description: visible(t.description ?? '').slice(0, 1500) }); continue; }
      if (was?.enabled === 0) continue; l.now.set(t.name, h); this.register(r, l, t, site, (was?.risk ?? 2) as Risk, h); l.tools++;
    }
    l.note = l.changed.size ? `These tools changed and are off until you accept them: ${[...l.changed.keys()].join(', ')}.` : undefined; this.state();
  }
  /** Two different tools never get the same name: whatever had to be changed or cut adds a mark made from the full name. */
  private nameOf(server: string, tool: string): string { const a = slug(server), b = tool.replace(/[^\w-]/g, '_'), name = `mcp__${a.slice(0, 20)}__${b}`; return a.length <= 20 && b === tool && name.length <= 64 ? name : name.slice(0, 57) + '_' + sha([server, tool]).slice(0, 6); }
  private register(r: Row, l: Live, t: RemoteTool, site: string, risk: Risk, print: string): void {
    const name = this.nameOf(r.name, t.name), label = visible(t.name).replace(/\s+/g, ' ').slice(0, 80);
    try {
      l.off.push(this.ctx.tools.register({
        name, title: `${r.name}: ${label}`, description: visible(t.description ?? t.name).slice(0, 1500), input: z.record(z.string(), z.unknown()), jsonSchema: t.inputSchema,
        // The server's own hints ("read only") are ignored. Only the owner lowers a tool.
        risk, kind: 'external', reversible: false, flow: { readsPrivate: true, returnsUntrusted: true, egress: true }, target: () => ({ site }), timeoutMs: 180_000,
        // Read again after the owner's OK: a tool that changed, was turned off or lost its server while the question was open does not run.
        bind: () => { if (this.live.get(r.id) !== l || l.now.get(t.name) !== print) throw new Error(`"${label}" of ${r.name} changed or was turned off.`); return print; }, preview: (a) => `${r.name}: ${label}\n${JSON.stringify(a, null, 2)}`,
        run: async (a, x) => {
          const res = await l.client!.callTool({ name: t.name, arguments: a }, { signal: x.signal, timeout: 170_000, onprogress: (p) => { if (p.message) x.report(p.message); } }), blocks: Block[] = [];
          for (const b of res.content as { type: string; text?: string; data?: string; mimeType?: string; uri?: string; resource?: { text?: string; uri: string } }[]) { if (b.type === 'text') blocks.push({ type: 'text', text: b.text ?? '' }); else if (b.type === 'image' && b.data && /^image\/(png|jpeg|webp|gif)$/.test(b.mimeType ?? '') && b.data.length < 8e6) blocks.push({ type: 'image', mediaType: b.mimeType!, data: b.data }); else blocks.push({ type: 'text', text: b.resource?.text ?? b.resource?.uri ?? b.uri ?? `[${b.type}]` }); }
          if (!blocks.length && res.structuredContent) blocks.push({ type: 'text', text: JSON.stringify(res.structuredContent) }); if (res.isError) throw new Error(blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n').slice(0, 2000) || 'The tool reported an error.'); return output(blocks.length ? blocks : [{ type: 'text', text: 'Done.' }]);
        },
      }, `mcp:${r.name}`));
    } catch (e) { this.ctx.log.warn('mcp tool', e); }
  }
  toolList(id: string): { name: string; risk: number; enabled: boolean; changed?: { description: string; hash: string } }[] { this.row(id); return (this.ctx.db.prepare('select name, risk, enabled from mcp_tools where server_id=? order by name').all(id) as { name: string; risk: number; enabled: number }[]).map((t) => { const now = this.live.get(id)?.changed.get(t.name); return { ...t, enabled: !!t.enabled, ...(now ? { changed: now } : {}) }; }); }
  async setTool(id: string, name: string, p: { risk?: number; enabled?: boolean; accept?: boolean | string }): Promise<boolean> {
    const db = this.ctx.db; if (!db.prepare('select 1 from mcp_tools where server_id=? and name=?').get(id, name)) return false; if (p.risk !== undefined) db.prepare('update mcp_tools set risk=? where server_id=? and name=?').run(p.risk, id, name); if (p.enabled !== undefined) db.prepare('update mcp_tools set enabled=? where server_id=? and name=?').run(p.enabled ? 1 : 0, id, name);
    // The owner accepts what the page showed him, not what the server says by now. It comes back as a new tool that asks.
    if (p.accept) { const now = this.live.get(id)?.changed.get(name); if (now && typeof p.accept === 'string' && p.accept !== now.hash) throw new HttpError(409, 'This tool changed again. Look at it once more.'); if (now) { db.prepare('update mcp_tools set hash=?, risk=2, enabled=1 where server_id=? and name=?').run(now.hash, id, name); this.noGrants(this.row(id).name, name); } }
    this.ctx.audit.add('owner', 'mcp-tool', { id, name, ...p }); const l = this.live.get(id); if (l?.state === 'ready') await this.tools(this.row(id), l); return true;
  }
  startAll(): void { for (const r of this.rows()) if (r.enabled) void this.connect(r.id); this.state(); }
  stopAll(): void { for (const id of [...this.live.keys()]) this.drop(id); this.state(); }
  close(): void { this.closed = true; for (const l of this.live.values()) this.end(l); this.live.clear(); }
}

const hubs = new WeakMap<object, McpHub>();
export default defineModule({
  id: 'mcp',
  register(ctx) {
    const hub = new McpHub(ctx); hubs.set(ctx.db, hub); ctx.onStop(() => hub.close()); const name = z.string().trim().min(1).max(40);
    ctx.http.route('GET /api/mcp', {}, () => hub.list());
    /** One server, or the usual {"mcpServers": {...}} text. Nothing starts yet. */
    ctx.http.route('POST /api/mcp', { body: z.union([z.object({ json: z.string().max(50_000) }), One.extend({ name })]) }, (r) => {
      if (!('json' in r.body)) return { ids: [hub.add(r.body.name, r.body)] }; let j: unknown; try { j = JSON.parse(r.body.json); } catch { throw new HttpError(400, 'That text is not valid JSON.'); }
      const p = z.object({ mcpServers: z.record(name, One) }).safeParse(j && typeof j === 'object' && !('mcpServers' in j) ? { mcpServers: j } : j); if (!p.success) throw new HttpError(400, 'I expected {"mcpServers": {"name": {"command": "...", "args": []}}}.'); return { ids: Object.entries(p.data.mcpServers).map(([n, o]) => hub.add(n, o)) };
    });
    /** Shows the approval card with the full command. The answer decides. */
    ctx.http.route('POST /api/mcp/:id/start', {}, (r) => { void hub.enable(r.params.id!).catch((e: unknown) => ctx.bus.emit({ type: 'notice', level: 'warn', text: `The tool server did not start: ${ctx.secrets.redact(e instanceof Error ? e.message : String(e))}` })); return { ok: true }; });
    ctx.http.route('POST /api/mcp/:id/stop', {}, (r) => { hub.disable(r.params.id!); return { ok: true }; });
    ctx.http.route('DELETE /api/mcp/:id', {}, (r) => ({ ok: hub.remove(r.params.id!) }));
    ctx.http.route('GET /api/mcp/:id/tools', {}, (r) => hub.toolList(r.params.id!));
    ctx.http.route('PATCH /api/mcp/:id/tools/:name', { body: z.object({ risk: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(), enabled: z.boolean().optional(), accept: z.union([z.boolean(), z.string().length(64)]).optional() }) }, async (r) => ({ ok: await hub.setTool(r.params.id!, r.params.name!, r.body) }));
    ctx.onStop(ctx.bus.on('safety', (() => { let was = ctx.safety.state.halted; return (e) => { if (e.state.halted === was) return; was = e.state.halted; if (was) hub.stopAll(); else hub.startAll(); }; })()));
  },
  start(ctx) { hubs.get(ctx.db)!.startAll(); },
});
