import * as z from 'zod';
import { defineTool, type Memory, type MemoryArea, type MemoryService, type NewMemory, type SaveResult, type StoredMessage } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import { defineModule } from '../core/module.ts';
import { plainFacts } from './learn.ts';
import { BY_HAND, MemoryStore, norm, query } from './store.ts';

const AREAS = ['about', 'preferences', 'people', 'routines', 'projects', 'corrections'] as const satisfies readonly MemoryArea[], area = z.enum(AREAS), day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export default defineModule({
  id: 'memory',
  register(ctx) {
    const db = ctx.db, store = new MemoryStore(db), paused = () => kv.get(db, 'memory.paused') === '1';
    const changed = (action: 'saved' | 'updated' | 'forgotten', id: string, text?: string) => ctx.bus.emit({ type: 'memory.changed', action, id, ...(text ? { text } : {}) });
    const save = (m: NewMemory): SaveResult => { if (paused() && m.sourceMessageId !== BY_HAND) return { ok: false, why: 'Memory is paused.' }; const had = db.prepare("select count(*) from memories where status='active'").pluck().get() as number, r = store.save(m); if (r.ok && ((db.prepare("select count(*) from memories where status='active'").pluck().get() as number) !== had || m.supersedes)) changed('saved', r.id, m.text); state(); return r; };
    const state = () => { const n = db.prepare("select count(*) from memories where status='active'").pluck().get() as number; ctx.health.set({ part: 'memory', label: 'Long-term memory', status: paused() ? 'off' : 'ok', detail: `${paused() ? 'Paused. ' : ''}${n} ${n === 1 ? 'thing' : 'things'} remembered.` }); };
    const forget = (id: string) => { const ok = store.forget(id); if (ok) { changed('forgotten', id); state(); } return ok; };

    const learnWithModel = async (m: StoredMessage): Promise<void> => {
      const brain = ctx.services.tryGet('brain'); if (!brain || !ctx.settings.get().background.enabled || m.text.length < 40 || m.text.length > 6000 || !/\b(I|I'm|my|we|our|me)\b/i.test(m.text)) return;
      const known = store.search(m.text, 10).map((x) => `${x.id}: ${x.text}`).join('\n');
      const r = await brain.complete({ background: true, tier: 'fast', maxTokens: 500, signal: ctx.safety.signal, system: 'Find lasting facts the person states about themselves in the message: who they are, people, preferences, routines, projects. Ignore requests, questions, one-time details, and anything about health, money, faith, politics or love life. "quote" must be copied exactly from the message. "replaces" is the id of a known fact that is now wrong. An empty list is the usual answer.', input: `Known facts:\n${known || '(none)'}\n\nMessage:\n${m.text}`,
        schema: { type: 'object', additionalProperties: false, required: ['facts'], properties: { facts: { type: 'array', maxItems: 4, items: { type: 'object', additionalProperties: false, required: ['area', 'text', 'quote', 'replaces'], properties: { area: { type: 'string', enum: [...AREAS] }, text: { type: 'string', description: 'short, third person, starts with "The owner"' }, quote: { type: 'string' }, replaces: { type: ['string', 'null'] } } } } } } });
      const f = z.object({ facts: z.array(z.object({ area, text: z.string(), quote: z.string(), replaces: z.string().nullish() })).max(4) }).safeParse(r.json); if (!f.success) return;
      for (const x of f.data.facts) save({ area: x.area, text: x.text, quote: x.quote, sourceMessageId: m.id, supersedes: x.replaces && known.includes(x.replaces) && store.get(x.replaces)?.status === 'active' ? x.replaces : undefined });
    };
    const service: MemoryService = {
      profile: () => {
        const o = ctx.settings.get().owner, lines = [o.name && `Name: ${o.name}`, o.place && `Home: ${o.place}`, o.timezone && `Time zone: ${o.timezone}`, `Units: ${o.units}`, `Language: ${o.language}`].filter(Boolean) as string[]; let left = 1500 - lines.join('\n').length;
        for (const m of store.list().filter((x) => x.pinned || (x.importance >= 8 && x.area !== 'projects'))) { const l = `- ${m.text}`; if (l.length + 1 > left) continue; left -= l.length + 1; lines.push(l); } return lines.join('\n');
      },
      recall: (text, max = 8) => { try { const r = store.search(text, max); if (r.length) store.used(r.map((m) => m.id)); return r; } catch (e) { ctx.log.error('recall', e); return []; } },
      // Typing on the Memory page is the only way without a message of the owner, and other parts are not that page.
      save: (m) => (m.sourceMessageId === BY_HAND ? { ok: false, why: 'Only something the owner said can be remembered.' } : save(m)), forget,
      learn: (m) => {
        try {
          if (paused() || m.role !== 'user' || m.origin !== 'owner' || !m.text.trim()) return;
          const facts = plainFacts(m.text); for (const f of facts) { const old = f.replaces && store.list().find((x) => f.replaces!.test(x.text) && norm(x.text) !== norm(f.text)); save({ area: f.area, text: f.text, quote: f.quote, sourceMessageId: m.id, importance: f.importance, supersedes: old ? old.id : undefined }); }
          if (!facts.length) void learnWithModel(m).catch((e: unknown) => ctx.log.warn('learn', e));
        } catch (e) { ctx.log.error('learn', e); }
      },
    };
    ctx.services.provide('memory', service);

    const line = (m: Memory) => `[${m.id}] ${m.text} (${m.area}, ${day(m.created)})`;
    ctx.tools.register(defineTool({
      name: 'remember', title: 'Remember this', core: true, risk: 1, kind: 'local', reversible: true, flow: { persists: true },
      description: 'Keep a lasting fact about the owner. Only for something the owner said in this chat: "quote" must be their exact words. Never for passwords, keys or card numbers. If it corrects an old memory, give its id in replaces.',
      input: z.object({ text: z.string().min(3).max(1000).describe('short, for example: The owner prefers window seats'), quote: z.string().min(3).max(1000), area: area.default('about'), replaces: z.string().max(60).optional(), importance: z.number().int().min(1).max(10).default(6) }),
      preview: (a) => { const old = a.replaces ? store.get(a.replaces)?.text : undefined; return `Remember: ${a.text}${old ? `\nInstead of: ${old}` : ''}`; },
      run: async (a, c) => { const src = c.conversationId && store.source(c.conversationId, a.quote); if (!src) throw new Error('The quote is not in any message of the owner in this chat, so it was not saved. Only the owner\'s own words can become a memory.'); const r = save({ area: a.area, text: a.text, quote: a.quote, sourceMessageId: src, importance: a.importance, supersedes: a.replaces }); if (!r.ok) throw new Error(r.why); c.undoable({ id: r.id }); return `Saved: ${a.text}`; },
      undo: async (d) => { const id = (d as { id: string }).id; store.unsave(id); changed('forgotten', id); state(); },
    }));
    ctx.tools.register(defineTool({
      name: 'memory_search', title: 'Look in memory', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true }, description: 'Search what Jarvis remembers about the owner. Gives ids for remember (replaces) and forget.', input: z.object({ query: z.string().min(1).max(300), max: z.number().int().min(1).max(30).default(10) }), preview: (a) => `Look in memory for: ${a.query}`, run: async (a) => store.search(a.query, a.max).map(line).join('\n') || 'Nothing remembered about that.',
    }));
    ctx.tools.register(defineTool({
      name: 'forget', title: 'Forget this?', risk: 2, kind: 'delete', reversible: true, description: 'Delete a memory for good, by its id from memory_search. The owner is always asked.', input: z.object({ id: z.string().min(1).max(60) }), bind: (a) => store.get(a.id)?.text ?? '', preview: (a) => store.get(a.id)?.text ?? 'There is no such memory.',
      run: async (a, c) => { if (!forget(a.id)) throw new Error('There is no such memory.'); c.undoable({ id: a.id }); return 'Forgotten.'; }, undo: async (d) => { const id = (d as { id: string }).id; if (!store.restore(id)) throw new Error('It is really gone. Undo works for ten minutes.'); changed('saved', id, store.get(id)?.text); state(); },
    }));
    ctx.tools.register(defineTool({
      name: 'history_search', title: 'Look in earlier chats', parallel: true, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, description: 'Search everything said in earlier chats.', input: z.object({ query: z.string().min(2).max(300), days: z.number().int().min(1).max(3650).optional(), max: z.number().int().min(1).max(30).default(10) }), preview: (a) => `Look in earlier chats for: ${a.query}`,
      run: async (a) => { const q = query(a.query); if (!q) return 'Use more exact words.'; const r = db.prepare("select m.ts, m.role, c.title, snippet(msg_fts,0,'','',' ... ',40) s from msg_fts join messages m on m.rowid=msg_fts.rowid join conversations c on c.id=m.conversation_id where msg_fts match ? and c.incognito=0 and m.role in ('user','assistant') and m.ts>? order by bm25(msg_fts) limit ?").all(q, a.days ? Date.now() - a.days * 864e5 : 0, a.max) as { ts: number; role: string; title: string; s: string }[]; return r.map((x) => `${day(x.ts)} ${x.role === 'user' ? 'Owner' : 'Jarvis'}${x.title ? ` in "${x.title}"` : ''}: ${x.s}`).join('\n') || 'Nothing found.'; },
    }));

    // The owner's Memory page.
    ctx.http.route('GET /api/memory', { query: z.object({ q: z.string().max(300).optional(), all: z.string().optional() }) }, (r) => (r.query.q?.trim() ? store.search(r.query.q, 100) : store.list(r.query.all === '1')));
    ctx.http.route('POST /api/memory', { body: z.object({ text: z.string().max(1000), area, pinned: z.boolean().optional() }) }, (r) => save({ ...r.body, quote: r.body.text, sourceMessageId: BY_HAND, importance: 7 }));
    ctx.http.route('PATCH /api/memory/:id', { body: z.object({ text: z.string().max(1000).optional(), area: area.optional(), pinned: z.boolean().optional() }) }, (r) => { const x = store.edit(r.params.id!, r.body); if (x.ok) changed('updated', x.id, store.get(x.id)?.text); return x; });
    ctx.http.route('DELETE /api/memory/:id', {}, (r) => ({ ok: forget(r.params.id!) }));
    ctx.http.route('POST /api/memory/:id/restore', {}, (r) => { const ok = store.restore(r.params.id!); if (ok) changed('saved', r.params.id!, store.get(r.params.id!)?.text); state(); return { ok }; });
    ctx.http.route('GET /api/memory/:id/why', {}, (r) => { const m = store.get(r.params.id!); if (!m) return { ok: false }; const s = db.prepare('select ts, text from messages where id=?').get(m.sourceMessageId) as { ts: number; text: string } | undefined; return { ok: true, quote: m.quote, byHand: m.sourceMessageId === BY_HAND, said: s?.ts, message: s?.text.slice(0, 2000), older: (db.prepare("select text, valid_to t from memories where superseded_by=? order by valid_to desc").all(m.id) as { text: string; t: number }[]) }; });
    ctx.http.route('GET /api/memory-state', {}, () => ({ paused: paused() }));
    ctx.http.route('PUT /api/memory-state', { body: z.object({ paused: z.boolean() }) }, (r) => { kv.set(db, 'memory.paused', r.body.paused ? '1' : '0'); state(); return { paused: r.body.paused }; });
    ctx.http.route('POST /api/memory-wipe', { body: z.object({ sure: z.literal(true) }) }, () => { const n = store.wipe(); ctx.audit.add('owner', 'memory-wipe', { n }); changed('forgotten', '*'); state(); return { ok: true, n }; });

    store.fade(); const t = setInterval(() => store.fade(), 864e5); t.unref(); ctx.onStop(() => clearInterval(t)); state();
  },
});
