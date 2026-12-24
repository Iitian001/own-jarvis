/** Signing in with ChatGPT: one account, tokens in encrypted storage, routes for the page. */
import * as z from 'zod';
import type { AuthStatus } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import { defineModule, type JarvisModule } from '../core/module.ts';
import { ChatGptAccount, OPENAI, SignInError, type Endpoints, type Profile, type Tokens } from './siwc.ts';

const SECRET = 'chatgpt', PROFILE = 'chatgpt.profile';

export const authModule = (ep: Endpoints = OPENAI): JarvisModule => defineModule({
  id: 'auth',
  register(ctx) {
    const { db, secrets, bus, health } = ctx;
    const json = <T>(s: string | undefined): T | undefined => { try { return s ? (JSON.parse(s) as T) : undefined; } catch { return undefined; } };
    const me = new ChatGptAccount({
      load: () => ({ profile: json<Profile>(kv.get(db, PROFILE)), tokens: json<Tokens>(secrets.get(SECRET, ep.issuer)) }),
      save: (p, t) => db.transaction(() => { kv.set(db, PROFILE, JSON.stringify(p)); if (Object.values(t).some(Boolean)) secrets.set(SECRET, JSON.stringify(t), ep.issuer); else secrets.delete(SECRET); })(),
    }, ep);
    let note: string | undefined, trouble: string | undefined, attempt: { url: string; cancel(): void } | undefined;
    const status = (): AuthStatus => ({ signedIn: me.planAllowed, ...(me.planAllowed && me.account ? { account: me.account } : {}), ...(attempt ? { pending: true } : {}), ...((n) => (n ? { note: n } : {}))(me.signedIn && !me.planAllowed ? 'You signed in, but did not allow Jarvis to use your ChatGPT plan. Sign in again and allow it.' : me.planAllowed ? trouble : note) });
    const tell = (ended = false) => {
      const { pending: _p, ...s } = status(); bus.emit({ type: 'auth', ...s, ...(ended ? { ended } : {}) });
      health.set({ part: 'auth', label: 'ChatGPT', status: me.planAllowed ? (trouble ? 'needs-setup' : 'ok') : 'off', detail: me.planAllowed ? (trouble ?? `Signed in${me.account ? ` as ${me.account}` : ''}.`) : 'Not signed in.', ...(me.planAllowed ? {} : { fix: 'Open Settings and press Continue with ChatGPT.' }) });
    };
    const token = async (signal?: AbortSignal, force = false) => { const was = me.signedIn; try { return await me.accessToken(signal, force); } catch (e) { if (was && !me.signedIn) { note = 'Your ChatGPT sign-in has ended. Sign in again.'; ctx.audit.add('jarvis', 'sign-in ended', {}); tell(true); } throw e; } };
    ctx.services.provide('auth', {
      status: () => { const { pending: _p, ...s } = status(); return s; }, accessToken: token,
      trouble: (t) => { if (t === trouble) return; trouble = t; tell(); },
    });
    const cancel = () => { attempt?.cancel(); attempt = undefined; };

    ctx.http.route('GET /api/auth', {}, status);
    ctx.http.route('POST /api/auth/login', { body: z.object({ another: z.boolean().optional() }).optional() }, async (r) => {
      cancel(); const a = await me.begin({ another: r.body?.another }); const mine = (attempt = a); note = trouble = undefined;
      a.done.then(() => { ctx.audit.add('owner', 'signed in with ChatGPT', { plan: me.planAllowed }); }, (e: unknown) => { if (attempt === mine) note = e instanceof SignInError ? e.message : 'The sign-in did not work. Try again.'; ctx.log.warn('sign-in', e instanceof SignInError ? e.code : e); }).finally(() => { if (attempt === mine) { attempt = undefined; tell(); } });
      return { url: a.url };
    });
    ctx.http.route('POST /api/auth/cancel', {}, () => { const ok = !!attempt; cancel(); note = undefined; tell(); return { ok }; });
    ctx.http.route('POST /api/auth/logout', {}, async () => {
      cancel(); const sure = await me.signOut(); trouble = undefined; note = sure ? undefined : 'Signed out here. ChatGPT did not confirm it; you can also remove Jarvis in ChatGPT, Settings.';
      ctx.audit.add('owner', 'signed out of ChatGPT', { confirmed: sure }); tell(); return { ok: true };
    });
    tell();
    // Renew early, so the first question of the day does not wait for it.
    const renew = () => { if (me.planAllowed && me.expiresAt - Date.now() < 10 * 60_000) token(undefined, true).catch((e: unknown) => ctx.log.warn('renew', e instanceof SignInError ? e.code : e)); };
    const first = setTimeout(renew, 1000), timer = setInterval(renew, 5 * 60_000); first.unref(); timer.unref(); ctx.onStop(() => { clearTimeout(first); clearInterval(timer); cancel(); });
  },
});
export default authModule();
