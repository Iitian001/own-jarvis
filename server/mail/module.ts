import * as z from 'zod';
import { MAIL_PROVIDERS, type MailProviderId } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import { defineModule } from '../core/module.ts';
import { Accounts } from './accounts.ts';
import { Check } from './check.ts';
import { MailError } from './client.ts';
import { Post } from './compose.ts';
import { Known } from './known.ts';
import { Reader } from './read.ts';
import { mailTools } from './tools.ts';

export type MailPart = { accounts: Accounts; reader: Reader; post: Post; check: Check };
const held = new WeakMap<object, MailPart>();
/** For tests. */
export const mailOf = (db: object): MailPart => held.get(db)!;
const server = z.object({ host: z.string().max(253), port: z.number().int().min(1).max(65535), tls: z.enum(['tls', 'starttls']) });

/** The owner's mail: read, search, write, tidy up. Sending always asks. Passwords are only in the encrypted key storage. */
export default defineModule({
  id: 'mail',
  migrations: [{ id: 'mail-1', sql: `
    create table mail_accounts(id text primary key, address text not null, name text not null, provider text not null, imap text not null, smtp text not null, user text not null, state text not null, note text, checked int, created int not null);
    create table mail_out(id text primary key, account text not null, mid text not null, digest text not null, to_all text not null, subject text not null, state text not null, at int not null);
    create index mail_out_digest on mail_out(digest, at);` }],
  register(ctx) {
    const accounts = new Accounts(ctx), known = new Known(ctx, accounts), reader = new Reader(ctx, accounts, known), post = new Post(ctx, accounts, reader, known), check = new Check(ctx, accounts, reader); held.set(ctx.db, { accounts, reader, post, check });
    mailTools(ctx, accounts, reader, post); ctx.onStop(() => check.close());
    ctx.services.provide('mail', { accounts: () => accounts.list().map((a) => accounts.info(a)), brief: (signal) => check.brief(signal) });
    const id = (r: { params: Record<string, string | undefined> }): string => r.params.id!;
    ctx.http.route('GET /api/mail/accounts', {}, () => accounts.list().map((a) => accounts.info(a)));
    ctx.http.route('POST /api/mail/accounts', { body: z.object({ address: z.string().min(3).max(260), password: z.string().min(1).max(400), name: z.string().max(80).optional(), provider: z.enum(MAIL_PROVIDERS.map((p) => p.id) as [MailProviderId, ...MailProviderId[]]), imap: server.optional(), smtp: server.optional() }) }, async (r) => {
      try { const a = await accounts.add(r.body, r.signal); await ctx.tools.recheck(); return accounts.info(a); } catch (e) { if (e instanceof MailError) throw new HttpError(400, e.message); ctx.log.error('[mail] adding an account failed'); throw new HttpError(500, 'That did not work. Nothing was saved.'); }
    });
    ctx.http.route('POST /api/mail/accounts/:id/test', {}, async (r) => { try { return await accounts.test(id(r), r.signal); } catch (e) { throw new HttpError(404, e instanceof MailError ? e.message : 'That did not work.'); } });
    ctx.http.route('DELETE /api/mail/accounts/:id', {}, async (r) => { const ok = accounts.remove(id(r)); await ctx.tools.recheck(); return { ok }; });
  },
  start(ctx) { const m = held.get(ctx.db)!; m.check.start(); void m.post.recover().catch(() => ctx.log.warn('mail: could not look after the last mails')); },
});
