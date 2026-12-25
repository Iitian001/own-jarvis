import * as z from 'zod';
import { defineTool, type Card } from '../../shared/index.ts';
import { normalUrl } from '../core/gate.ts';
import { defineModule } from '../core/module.ts';
import { briefingTool } from './briefing.ts';
import { Calendars, calendarTools } from './calendar.ts';
import { eventTool } from './event.ts';
import { fileTools } from './files.ts';
import { forgottenMigration } from './forgotten.ts';
import { Heavy } from './heavy.ts';
import { homeTools } from './home.ts';
import { infoTools } from './info.ts';
import { laptopTools } from './laptop.ts';
import { notesMigration, noteTools } from './notes.ts';
import { notifyReadTool } from './notify-read.ts';
import { closeLaptop, laptop } from './os/os.ts';
import { Places } from './places.ts';
import { shellTool } from './shell.ts';
import { shareTools } from './shared.ts';
import { saveSearchKey, searchKey, webTools } from './web.ts';

const mine = new WeakMap<object, string[]>();
export default defineModule({
  id: 'tools', migrations: [notesMigration, forgottenMigration],
  register(ctx) {
    const before = new Set(ctx.tools.names()), heavy = new Heavy(), places = new Places(ctx), cals = new Calendars(ctx, heavy);
    ctx.onStop(() => heavy.close()); ctx.onStop(closeLaptop);
    webTools(ctx, heavy); infoTools(ctx); calendarTools(ctx, cals); eventTool(ctx, places); briefingTool(ctx, cals); fileTools(ctx, places, heavy); laptopTools(ctx, places); notifyReadTool(ctx); noteTools(ctx); shellTool(ctx); const home = homeTools(ctx);
    shareTools(ctx, { cals, heavy, home, places });

    ctx.tools.register(defineTool({
      name: 'find_tools', title: 'Look for a tool', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, description: 'Search all of Jarvis\'s tools by what you want to do. Use it when no tool in your list fits.', input: z.object({ query: z.string().min(2).max(200) }), preview: (a) => `Look for a tool: ${a.query}`,
      run: async (a) => { const l = ctx.tools.search(a.query); return l.length ? l : 'No tool fits. Tell the owner what is missing.'; },
    }));
    const cell = z.union([z.string().max(500), z.number()]);
    ctx.tools.register(defineTool({
      name: 'show_card', title: 'Show on the desk', risk: 0, kind: 'local', reversible: true, description: 'Show the owner a text, a table or a link as a card.', input: z.object({ title: z.string().min(1).max(120), text: z.string().max(8000).optional(), table: z.object({ columns: z.array(z.string().max(100)).max(12), rows: z.array(z.array(cell).max(12)).max(100) }).optional(), url: z.string().url().max(2000).refine((u) => /^https?:/.test(u)).optional() }), preview: (a) => `Show "${a.title}"`,
      run: async (a, c) => {
        // A link on a card shows only the name of the site. An address nobody mentioned could carry private words there with one click, so then it is shown in full and is no link.
        const l = ctx.runs.get(c.runId)?.labels, odd = !!a.url && !!l?.private && l.untrusted && !l.urls.includes(normalUrl(a.url) ?? ''), text = odd ? `${a.text ? `${a.text}\n\n` : ''}Address (not a link, because it was made up here and may hold private words): ${a.url}` : a.text;
        const card: Card = { kind: a.table ? 'table' : a.url && !odd ? 'link' : 'text', title: a.title, text, data: a.table ?? (a.url && !odd ? { url: a.url } : undefined) }; c.card(card); return 'Shown.';
      },
    }));
    ctx.http.route('GET /api/search-key', {}, () => ({ saved: !!searchKey(ctx) }));
    ctx.http.route('PUT /api/search-key', { body: z.object({ key: z.string().trim().max(200) }) }, (r) => { saveSearchKey(ctx, r.body.key); return { ok: true }; });
    mine.set(ctx.db, ctx.tools.names().filter((n) => !before.has(n))); ctx.health.set({ part: 'tools', label: 'Laptop tools', status: 'starting' }); cals.state(); home.state();
  },
  async start(ctx) {
    laptop().warm(); await shareTools.get(ctx).places.learn(); await ctx.tools.recheck(); const own = new Set(mine.get(ctx.db)), all = ctx.tools.info().filter((t) => own.has(t.name)), off = all.filter((t) => t.available !== true && t.available !== 'checking' && !/not connected|no calendar|does this/.test(t.available));
    ctx.health.set({ part: 'tools', label: 'Laptop tools', status: 'ok', detail: `${all.length - off.length} tools ready.${off.length ? ` Not on this computer: ${off.map((t) => t.title.replace(/\?$/, '')).join(', ')}.` : ''}` });
  },
});
