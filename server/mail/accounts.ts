import { randomUUID } from 'node:crypto';
import { MAIL_ADDRESS, MAIL_PROVIDERS, mailProviderFor, microsoftMail, type MailAccountInfo, type MailServer, type NewMailAccount } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { Box, Lines, MailError, openImap, smtp, type Login } from './client.ts';

type Row = { id: string; address: string; name: string; provider: MailAccountInfo['provider']; imap: string; smtp: string; user: string; state: MailAccountInfo['state']; note: string | null; checked: number | null; created: number };
/** `user` = the name that worked for reading (iCloud wants the part before the @). */
export type Account = MailAccountInfo & { user: string };
const HOST = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z][a-z0-9-]{0,61}[a-z0-9]$/i;
const server = (s: MailServer | undefined, what: string): MailServer => { const host = s?.host.trim().toLowerCase() ?? ''; if (!s || !HOST.test(host)) throw new MailError(`Type the name of the ${what} server, such as ${what === 'incoming' ? 'imap' : 'smtp'}.example.com.`); if (microsoftMail(host)) throw new MailError(MAIL_PROVIDERS.find((p) => p.id === 'outlook')!.note); return { host, port: s.port, tls: s.tls }; };

/** Accounts without their passwords. The password is in the encrypted key storage, tied to these exact servers: another server name cannot get it. */
export class Accounts {
  private ctx: ModuleContext; private lines = new Lines();
  constructor(ctx: ModuleContext) { this.ctx = ctx; ctx.onStop(() => this.lines.close()); this.health(); }
  list(): Account[] { return (this.ctx.db.prepare('select * from mail_accounts order by created').all() as Row[]).map((r) => ({ id: r.id, address: r.address, name: r.name, provider: r.provider, imap: JSON.parse(r.imap) as MailServer, smtp: JSON.parse(r.smtp) as MailServer, user: r.user, state: r.state, ...(r.note ? { note: r.note } : {}), ...(r.checked ? { checked: r.checked } : {}) })); }
  info(a: Account): MailAccountInfo { const { user: _, ...rest } = a; return rest; }
  /** By id or address; the first one when nothing is said. */
  pick(which?: string): Account { const l = this.list(), w = which?.trim().toLowerCase(), a = w ? l.find((x) => x.id === w || x.address.toLowerCase() === w || x.name.toLowerCase() === w) : l[0]; if (!a) throw new MailError(l.length ? `There is no mail account "${which?.slice(0, 80)}". Accounts: ${l.map((x) => x.address).join(', ')}.` : 'No mail account is connected.'); return a; }
  private binding(a: Pick<Account, 'imap' | 'smtp' | 'address'>): string { const s = (x: MailServer) => `${x.host}:${x.port}/${x.tls}`; return `${a.address}|${s(a.imap)}|${s(a.smtp)}`; }
  login(a: Account): Login { const pass = this.ctx.secrets.get(`mail:${a.id}`, this.binding(a)); if (!pass) throw new MailError(`The password for ${a.address} is missing. Remove the account in Settings, Mail, and add it again.`, { login: true }); return { user: a.user, smtpUser: a.address, pass, imap: a.imap, smtp: a.smtp }; }
  use<T>(a: Account, signal: AbortSignal, work: (b: Box) => Promise<T>): Promise<T> {
    if (this.ctx.safety.state.halted) return Promise.reject(new MailError('Everything is stopped.'));
    return this.lines.use(a.id, () => this.login(a), signal, work).then((r) => { if (a.state !== 'ok') this.mark(a.id, 'ok'); return r; }, (e: unknown) => { if (e instanceof MailError && e.login) this.mark(a.id, 'bad', e.message); throw e; });
  }
  private mark(id: string, state: 'ok' | 'bad', note?: string): void { this.ctx.db.prepare('update mail_accounts set state=?, note=?, checked=? where id=?').run(state, note ?? null, Date.now(), id); this.health(); }
  health(): void { const l = this.list(), bad = l.find((a) => a.state === 'bad'); this.ctx.health.set({ part: 'mail', label: 'Mail', status: !l.length ? 'off' : bad ? 'broken' : 'ok', detail: !l.length ? 'No mail account. Jarvis writes mail through the website in your browser.' : bad ? `${bad.address}: ${bad.note}` : l.length === 1 ? `Connected to ${l[0]!.address}.` : `${l.length} accounts connected.`, ...(bad ? { fix: 'Open Settings, Mail. Remove the account and add it again with a new app password.' } : {}) }); }

  /** Signs in to both servers. Which name the incoming server wants is found out here. */
  private async check(l: Login, users: string[], signal: AbortSignal): Promise<string> {
    signal = AbortSignal.any([signal, AbortSignal.timeout(60_000)]); let user = '', last: unknown; for (const u of users) try { const c = await openImap({ ...l, user: u }, signal); c.close(); user = u; break; } catch (e) { last = e; if (!(e instanceof MailError && e.login)) break; } if (!user) throw last;
    await smtp({ ...l, user }, signal); return user;
  }
  async add(n: NewMailAccount, signal: AbortSignal): Promise<Account> {
    const address = n.address.trim(), p = MAIL_PROVIDERS.find((x) => x.id === n.provider)!; if (!MAIL_ADDRESS.test(address)) throw new MailError('That is not a mail address.');
    const known = mailProviderFor(address); if (!p.works || !known.works) throw new MailError((p.works ? known : p).note); if (this.list().some((a) => a.address.toLowerCase() === address.toLowerCase())) throw new MailError(`${address} is already connected.`);
    const imap = server(n.imap ?? p.imap, 'incoming'), out = server(n.smtp ?? p.smtp, 'outgoing');
    // Google and Yahoo show it in groups with spaces that do not belong to it.
    const pass = p.id === 'gmail' || p.id === 'yahoo' || p.id === 'zoho' || /^(?:[a-z]{4} ){3}[a-z]{4}$/.test(n.password.trim()) ? n.password.replace(/\s+/g, '') : n.password.trim(); if (!pass) throw new MailError('The app password is empty.');
    const user = await this.check({ user: address, smtpUser: address, pass, imap, smtp: out }, p.id === 'icloud' ? [address.split('@')[0]!, address] : [address], signal);
    const a: Account = { id: randomUUID().slice(0, 8), address, name: n.name?.replace(/[\r\n"<>]+/g, ' ').trim() ?? '', provider: p.id, imap, smtp: out, user, state: 'ok', checked: Date.now() };
    this.ctx.secrets.set(`mail:${a.id}`, pass, this.binding(a)); this.ctx.db.prepare("insert into mail_accounts values(?,?,?,?,?,?,?,'ok',null,?,?)").run(a.id, a.address, a.name, a.provider, JSON.stringify(imap), JSON.stringify(out), user, Date.now(), Date.now()); this.health(); return a;
  }
  async test(id: string, signal: AbortSignal): Promise<{ ok: boolean; message: string }> {
    const a = this.pick(id); this.lines.drop(a.id); try { await this.check(this.login(a), [a.user], signal); this.mark(a.id, 'ok'); return { ok: true, message: 'Reading and sending both work.' }; } catch (e) { const m = signal.aborted ? 'Stopped.' : e instanceof MailError ? e.message : 'That did not work.'; /* no internet for a moment says nothing about the account */ if (!signal.aborted && e instanceof MailError && e.login) this.mark(a.id, 'bad', m); return { ok: false, message: m }; }
  }
  remove(id: string): boolean { this.lines.drop(id); this.ctx.secrets.delete(`mail:${id}`); const ok = this.ctx.db.prepare('delete from mail_accounts where id=?').run(id).changes === 1; this.health(); return ok; }
}
