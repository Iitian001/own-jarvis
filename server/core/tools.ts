import * as z from 'zod';
import type { Tool, ToolDef, ToolInfo } from '../../shared/index.ts';

type Entry = { tool: Tool; source: string; available: true | string; checked: number; schema: object };
const NAME = /^[a-zA-Z][a-zA-Z0-9_-]{1,63}$/;

export class ToolRegistry {
  private map = new Map<string, Entry>();
  /** Returns a function that removes the tool again. */
  register<S extends z.ZodType>(t: Tool<S>, source = 'jarvis'): () => void {
    if (!NAME.test(t.name)) throw new Error(`Bad tool name "${t.name}"`);
    if (this.map.has(t.name)) throw new Error(`Tool "${t.name}" is registered twice`);
    if (t.risk === undefined || !t.kind || t.reversible === undefined) throw new Error(`Tool "${t.name}" needs risk, kind and reversible`);
    const schema = t.jsonSchema ?? (z.toJSONSchema(t.input, { io: 'input', unrepresentable: 'any' }) as object);
    const e: Entry = { tool: t as unknown as Tool, source, available: true, checked: 0, schema }; this.map.set(t.name, e);
    if (t.available) { e.available = 'checking'; void this.check(e); }
    return () => { if (this.map.get(t.name) === e) this.map.delete(t.name); };
  }
  private async check(e: Entry): Promise<void> { try { e.available = (await e.tool.available?.()) ?? true; } catch (x) { e.available = x instanceof Error ? x.message : 'not available'; } e.checked = Date.now(); }
  /** Run all availability checks again (Diagnostics page, or after setup changed). */
  async recheck(): Promise<void> { await Promise.all([...this.map.values()].filter((e) => e.tool.available).map((e) => this.check(e))); }

  get(name: string): Tool | undefined { return this.map.get(name)?.tool; }
  usable(name: string): true | string { return this.map.get(name)?.available ?? 'no such tool'; }
  names(): string[] { return [...this.map.keys()]; }
  def(name: string): ToolDef | undefined { const e = this.map.get(name); return e && { name, description: e.tool.description, inputSchema: e.schema }; }
  /** Order is fixed (core first, then name) so provider prompt caching keeps working. */
  defs(filter: (t: Tool) => boolean = () => true): ToolDef[] {
    return [...this.map.values()].filter((e) => e.available === true && filter(e.tool)).sort((a, b) => Number(!!b.tool.core) - Number(!!a.tool.core) || (a.tool.name < b.tool.name ? -1 : 1)).map((e) => ({ name: e.tool.name, description: e.tool.description, inputSchema: e.schema }));
  }
  /** For find_tools: simple word match over name, title and description. */
  search(q: string, max = 8): ToolDef[] {
    const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    return [...this.map.values()].filter((e) => e.available === true).map((e) => { const n = `${e.tool.name} ${e.tool.title}`.toLowerCase(), d = e.tool.description.toLowerCase(); return { e, s: words.reduce((s, w) => s + (n.includes(w) ? 3 : 0) + (d.includes(w) ? 1 : 0), 0) }; })
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, max).map(({ e }) => ({ name: e.tool.name, description: e.tool.description, inputSchema: e.schema }));
  }
  info(): ToolInfo[] {
    return [...this.map.values()].map((e) => ({ name: e.tool.name, title: e.tool.title, description: e.tool.description, core: !!e.tool.core, available: e.available, source: e.source, risk: typeof e.tool.risk === 'function' ? 'depends' as const : e.tool.risk, kind: typeof e.tool.kind === 'function' ? 'depends' as const : e.tool.kind }));
  }
}
