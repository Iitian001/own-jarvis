/** Model providers: the ChatGPT plan, and any address + key the owner adds. */
import * as z from 'zod';
import type { ProviderDraft } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import { defineModule, type JarvisModule, type ServiceMap } from '../core/module.ts';
import { Providers, type Options } from './service.ts';

const name = z.string().trim().max(200).optional();
const Draft = z.object({
  label: z.string().max(80).default(''), kind: z.enum(['chatgpt-plan', 'openai-responses', 'openai-chat', 'anthropic', 'google']), baseUrl: z.string().max(500).optional(), key: z.string().max(4000).optional(),
  models: z.object({ fast: name, smart: name, quick: name, build: name, vision: name, swarm: name }).optional(), enabled: z.boolean().optional(), order: z.number().int().min(0).max(10_000).optional(),
});
/** Set when the module registers; server/brain uses the full object, everyone else the service. */
const made = new WeakMap<ServiceMap, Providers>();
export const providers = (services: ServiceMap): Providers => { const p = made.get(services); if (!p) throw new Error('The "providers" part of Jarvis is not running.'); return p; };

export const providersModule = (o: Options = {}): JarvisModule => defineModule({
  id: 'providers',
  migrations: [{ id: 'providers-1', sql: "alter table providers add column extra text not null default '{}'" }],
  register(ctx) {
    const p = new Providers(ctx, o); made.set(ctx.services, p); ctx.services.provide('providers', { list: () => p.list(), ready: () => p.ready(), together: () => p.together(), tryAgain: () => p.tryAgain() });
    const plain = async <T>(f: () => T | Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, ctx.secrets.redact(e instanceof Error ? e.message : String(e))); } };
    ctx.http.route('GET /api/providers', {}, () => p.list());
    ctx.http.route('POST /api/providers', { body: Draft }, (r) => plain(() => p.add(r.body as ProviderDraft)));
    ctx.http.route('PATCH /api/providers/:id', { body: Draft.partial().omit({ label: true }).extend({ label: z.string().max(80).optional() }) }, (r) => plain(() => p.update(r.params.id!, r.body as Partial<ProviderDraft>)));
    ctx.http.route('DELETE /api/providers/:id', {}, (r) => plain(() => ({ ok: p.remove(r.params.id!) })));
    ctx.http.route('POST /api/providers/:id/test', {}, (r) => plain(() => p.test(r.params.id!, r.signal)));
    ctx.http.route('GET /api/usage', {}, () => p.usage());
    let was: boolean | undefined; ctx.onStop(ctx.bus.on('auth', (e) => { p.signIn(e.signedIn, !!e.ended); if (e.signedIn !== was) { was = e.signedIn; void p.planReady(); } else if (e.signedIn && !e.note) p.forgive(); })); ctx.onStop(() => p.close());
    let shown = ''; ctx.onStop(ctx.bus.on('settings', (e) => { p.seat(); const now = JSON.stringify([e.settings.brain.privateProviders, e.settings.brain.fallback]); if (now !== shown) { shown = now; p.changed(); } }));
  },
  start(ctx) { const p = providers(ctx.services), on = !!ctx.services.tryGet('auth')?.status().signedIn; p.signIn(on); if (on) void p.planReady(); else p.changed(); },
});
export default providersModule();
