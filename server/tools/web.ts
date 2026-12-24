import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import type { Heavy } from './heavy.ts';
import { checkUrl, firstThatWorks, getJson, pageText, safeGet } from './net.ts';

export type Hit = { title: string; url: string; text: string; date?: string };
const EXA = 'https://mcp.exa.ai/mcp', BRAVE = 'https://api.search.brave.com';
const strip = (h: string) => h.replace(/<[^<>]+>/g, '').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Exa's public search server. It works without a key; light use only. */
class Exa {
  private c?: Promise<Client>;
  private link(): Promise<Client> { return (this.c ??= (async () => { const c = new Client({ name: 'jarvis', version: '0.1.0' }, { versionNegotiation: { mode: 'auto' } }); c.onclose = () => { this.c = undefined; }; await c.connect(new StreamableHTTPClientTransport(new URL(EXA))); return c; })().catch((e: unknown) => { this.c = undefined; throw e; })); }
  async call(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<string> {
    const c = await this.link(); try { const r = await c.callTool({ name, arguments: args }, { signal, timeout: 20_000 }); const t = (r.content as { type: string; text?: string }[]).map((x) => x.text ?? '').join('\n'); if (r.isError) throw new Error(t.slice(0, 200) || 'it reported an error'); return t; } catch (e) { this.c = undefined; void c.close().catch(() => {}); throw e; }
  }
  async close(): Promise<void> { await (await this.c?.catch(() => undefined))?.close(); }
}
export function parseExa(t: string): Hit[] {
  return t.split(/\n(?=Title: )/).map((b) => ({ title: /^Title: (.*)$/m.exec(b)?.[1]?.trim() ?? '', url: /^URL: (\S+)/m.exec(b)?.[1] ?? '', date: /^Published(?: Date)?: (\S+)/m.exec(b)?.[1]?.slice(0, 10), text: b.split(/^(?:Text|Highlights|Content):[ \t]*/m).slice(1).join(' ').replace(/\n-{3,}\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 1200) })).map((h) => (h.date && /^\d{4}-/.test(h.date) ? h : { ...h, date: undefined })).filter((h) => /^https?:/.test(h.url));
}
export function parseDuck(html: string): Hit[] {
  const out: Hit[] = [];
  for (const m of html.slice(0, 300_000).matchAll(/<a[^<>]*?href="([^"<>]+)"[^<>]*class=['"]result-link['"][^<>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=class=['"]result-link['"]|$)/g)) {
    let url = strip(m[1]!); const to = /[?&]uddg=([^&]+)/.exec(url)?.[1]; if (to) url = decodeURIComponent(to); if (url.startsWith('//')) url = 'https:' + url; if (!/^https?:/.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue;
    out.push({ title: strip(m[2]!), url, text: strip(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/.exec(m[3]!)?.[1] ?? '') });
  }
  return out;
}
/** Share links and calendar links hold a long random key or a token. Whoever knows the address can read the page, so it goes to nobody else. */
export const looksSecret = (u: URL): boolean => [...u.searchParams].some(([k, v]) => /key|token|secret|sig|auth|pass|code|session/i.test(k) || random(v)) || u.pathname.split('/').some(random);
export const random = (s: string): boolean => (s.match(/[A-Za-z0-9_]{16,}/g) ?? []).some((x) => /\d/.test(x) && /[A-Za-z]/.test(x));
export const searchKey = (ctx: ModuleContext): string | undefined => ctx.secrets.get('search:brave', BRAVE);
export const saveSearchKey = (ctx: ModuleContext, key: string): void => { if (key) ctx.secrets.set('search:brave', key, BRAVE); else ctx.secrets.delete('search:brave'); };

export function webTools(ctx: ModuleContext, heavy: Heavy): void {
  const exa = new Exa(); ctx.onStop(() => exa.close());
  const seen = new Map<string, boolean>(); const note = (name: string, ok: boolean) => { if (seen.get(name) === ok) return; seen.set(name, ok); const good = [...seen].filter(([, v]) => v).map(([k]) => k), bad = [...seen].filter(([, v]) => !v).map(([k]) => k); ctx.health.set({ part: 'search', label: 'Web search', status: good.length ? 'ok' : 'broken', detail: `${good.length ? `Working: ${good.join(', ')}.` : 'No search source answered.'}${bad.length ? ` Not answering: ${bad.join(', ')}.` : ''}`, ...(good.length ? {} : { fix: 'Check the internet connection, or add a free Brave Search key in Settings.' }) }); };
  const old = new Map<string, { until: number; v: { from: string; value: Hit[] } }>();
  ctx.tools.register(defineTool({
    name: 'web_search', title: 'Search the web', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, flow: { egress: true, returnsUntrusted: true }, timeoutMs: 45_000,
    description: 'Search the web for current facts. Returns titles, addresses and text. Only the search words leave the laptop. Never put private details in them.',
    input: z.object({ query: z.string().min(2).max(300), count: z.number().int().min(1).max(10).default(6) }), preview: (a) => `Search the web for: ${a.query}`,
    run: async (a, c) => {
      const k = `${a.count}|${a.query.toLowerCase()}`, hit = old.get(k); let r = hit && hit.until > Date.now() ? hit.v : undefined;
      if (!r) {
        const key = searchKey(ctx), full = (x: Hit[]) => { if (!x.length) throw new Error('no results'); return x.slice(0, a.count); };
        r = await firstThatWorks<Hit[]>([
          ...(key ? [['Brave', async () => full((await getJson<{ web?: { results?: { title: string; url: string; description?: string; page_age?: string }[] } }>(`${BRAVE}/res/v1/web/search?q=${encodeURIComponent(a.query)}&count=${a.count}`, { signal: c.signal, headers: { 'x-subscription-token': key } })).web?.results?.map((x) => ({ title: strip(x.title), url: x.url, text: strip(x.description ?? ''), date: x.page_age?.slice(0, 10) })) ?? [])] as [string, () => Promise<Hit[]>]] : []),
          ['Exa', async () => full(parseExa(await exa.call('web_search_exa', { query: a.query, numResults: a.count }, c.signal)))],
          // The model provider's own search, as a separate call that holds only these words. Slower, so not first.
          ['Your model provider', async () => { const b = ctx.services.tryGet('brain'); const x = b && (await b.webSearch(a.query, c.signal)); if (!x) throw new Error('not available'); return full([{ title: a.query, url: x.sources[0]?.url ?? '', text: x.text }, ...x.sources.map((y) => ({ title: y.title, url: y.url, text: '' }))].filter((y) => y.text || y.url)); }],
          ['DuckDuckGo', async () => full(parseDuck(pageText(await safeGet(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(a.query)}`, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36' } }))))],
        ], c.signal, note); if (old.size > 100) old.delete(old.keys().next().value!); old.set(k, { until: Date.now() + 300_000, v: r });
      }
      return r.value.map((h, i) => `${i + 1}. ${h.title}${h.date ? ` (${h.date})` : ''}\n${h.url}\n${h.text}`).join('\n\n');
    },
  }));
  ctx.tools.register(defineTool({
    name: 'read_page', title: 'Read a web page', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, flow: { egress: true, returnsUntrusted: true }, target: (a) => ({ url: a.url }), timeoutMs: 50_000,
    description: 'Read the text of one public web page or PDF by its address.', input: z.object({ url: z.string().max(4000) }), preview: (a) => `Read ${a.url}`,
    run: async (a, c) => {
      const u = checkUrl(a.url); c.report(`Reading ${u.hostname}`); let why = ''; let best = '';
      try {
        const p = await safeGet(u.href, { signal: c.signal, max: 15_000_000 });
        if (p.status >= 400) why = `The site answered ${p.status}.`;
        else if (/pdf/i.test(p.type) || p.body.subarray(0, 5).toString() === '%PDF-') { const r = await heavy.run('pdf', { data: p.body }, c.signal, 40_000); return `${p.url}, PDF, ${r.pages} pages\n\n${r.text}`; }
        else if (/^(text\/plain|application\/json|text\/csv|text\/markdown)/i.test(p.type)) return `${p.url}\n\n${pageText(p)}`;
        else if (/^(image|audio|video)\//i.test(p.type)) return `${p.url} is not a page with text (${p.type}).`;
        else { const r = await heavy.run('page', { html: pageText(p), url: p.url }, c.signal, 15_000); best = [r.title && `# ${r.title}`, p.url, [r.author, r.published].filter(Boolean).join(', '), '', r.text].filter((x, i) => x || i === 3).join('\n'); if (r.text.replace(/\s+/g, '').length >= 300) return best; why = 'There is very little text here. The page may need its scripts to show more.'; }
      } catch (e) { why = e instanceof Error ? e.message : String(e); if (c.signal.aborted || /inside your own network|not valid|not allowed|unusual port/.test(why)) throw e; }
      // A second reader that runs the page's scripts. It learns the address, so never with private data in use.
      if (!ctx.runs.get(c.runId)?.labels.private && !looksSecret(u)) { try { const t = await exa.call('web_fetch_exa', { urls: [u.href], maxCharacters: 30_000 }, c.signal); if (t.replace(/\s+/g, '').length > Math.max(300, best.length)) return t; } catch { /* the first reason is the useful one */ } }
      if (best) return `${best}\n\n(${why})`; throw new Error(why || 'I could not read that page.');
    },
  }));
}
