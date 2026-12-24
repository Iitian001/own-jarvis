import { ImapFlow, type FetchMessageObject, type MailboxObject } from 'imapflow';
import SMTPConnection from 'nodemailer/lib/smtp-connection';
import { Readable } from 'node:stream';
import type { MailServer } from '../../shared/index.ts';

/** What signing in needs. Lives in memory only while it is used. */
export type Login = { user: string; smtpUser: string; pass: string; imap: MailServer; smtp: MailServer };
/** `sure: false` = the mail may have gone out. */
export class MailError extends Error { readonly sure: boolean; readonly login: boolean; constructor(text: string, o: { sure?: boolean; login?: boolean } = {}) { super(text); this.name = 'MailError'; this.sure = o.sure ?? true; this.login = o.login ?? false; } }

/** Our own words for what went wrong. A server's text is outside text, so it is never passed on. */
export function plain(e: unknown, host: string, smtp = false): MailError {
  if (e instanceof MailError) return e; const x = e as { code?: string; cause?: { code?: string }; message?: string; authenticationFailed?: boolean; responseCode?: number; serverResponseCode?: string; originalCode?: string }, all = `${x.code ?? ''} ${x.originalCode ?? ''} ${x.cause?.code ?? ''} ${x.message ?? ''}`;
  if (x.authenticationFailed || x.code === 'EAUTH' || x.responseCode === 535) return new MailError(`${host} did not accept the address and the app password. Most providers want an app password, not your normal one.`, { login: true });
  if (/CERT|SELF_SIGNED|ALTNAME|certificate|UNABLE_TO|ISSUER/i.test(all)) return new MailError(`The certificate of ${host} is not valid for that name, so the password was not sent. Check the server name.`);
  if (/STARTTLS|TLS|SSL|EPROTO|wrong version/i.test(all)) return new MailError(`${host} did not offer an encrypted connection, so nothing was sent. Check the port and the kind of encryption.`);
  if (/ENOTFOUND|EAI_AGAIN|EDNS/.test(all)) return new MailError(`There is no answer for the name ${host}. Check the server name and your internet connection.`);
  if (/ECONNREFUSED|EHOSTUNREACH|ENETUNREACH/.test(all)) return new MailError(`${host} does not accept connections on that port.`);
  if (/TIMEOUT|ETIMEDOUT|timed? ?out/i.test(all)) return new MailError(`${host} did not answer in time.`);
  if (smtp && x.responseCode) return new MailError(`${host} refused the mail (code ${x.responseCode}).`);
  return new MailError(`The connection to ${host} broke off.`);
}
const strict = { rejectUnauthorized: true, minVersion: 'TLSv1.2' } as const;

/** One signed-in connection for reading. Encrypted with a checked certificate, or none at all. */
export async function openImap(l: Login, signal: AbortSignal): Promise<ImapFlow> {
  const c = new ImapFlow({ host: l.imap.host, port: l.imap.port, secure: l.imap.tls === 'tls', ...(l.imap.tls === 'starttls' ? { doSTARTTLS: true } : {}), auth: { user: l.user, pass: l.pass }, tls: strict, logger: false, disableAutoIdle: true, clientInfo: { name: 'Jarvis', version: false, os: false, vendor: false, 'support-url': false }, connectionTimeout: 15_000, greetingTimeout: 10_000, socketTimeout: 45_000, maxLiteralSize: 60_000_000, maxResponseSize: 80_000_000, maxLineLength: 20_000_000, maxResponseTokens: 400_000 });
  c.on('error', () => {}); const stop = () => c.close(); signal.addEventListener('abort', stop, { once: true });
  try { if (signal.aborted) throw new Error('Stopped.'); await c.connect(); return c; } catch (e) { c.close(); if (signal.aborted) throw new MailError('Stopped.'); throw plain(e, l.imap.host); } finally { signal.removeEventListener('abort', stop); }
}

/** Signs in for sending. With `mail` it hands over exactly these bytes, once. Never tries again by itself. */
export function smtp(l: Login, signal: AbortSignal, mail?: { from: string; to: string[]; raw: Buffer }): Promise<{ refused: string[] }> {
  return new Promise((ok, no) => {
    const c = new SMTPConnection({ host: l.smtp.host, port: l.smtp.port, secure: l.smtp.tls === 'tls', requireTLS: l.smtp.tls === 'starttls', tls: strict, name: 'jarvis.local', connectionTimeout: 15_000, greetingTimeout: 10_000, socketTimeout: 60_000, logger: false, disableFileAccess: true, disableUrlAccess: true } as ConstructorParameters<typeof SMTPConnection>[0]);
    let over = false, begun = false;
    const end = (e?: unknown, refused: string[] = []): void => { if (over) return; over = true; signal.removeEventListener('abort', stop); if (e) c.close(); else c.quit(); if (!e) return ok({ refused }); const p = signal.aborted ? new MailError('Stopped.') : plain(e, l.smtp.host, true), said = (e as { responseCode?: number }).responseCode; no(begun && !(said && said >= 400) ? new MailError(p.message, { sure: false }) : p); };
    const stop = (): void => end(new Error('Stopped.')); signal.addEventListener('abort', stop, { once: true }); if (signal.aborted) return stop();
    c.on('error', (e: unknown) => end(e ?? new Error('closed'))); c.on('end', () => end(new Error('closed')));
    c.connect((e?: unknown) => { if (e) return end(e); if (!c.secure) return end(new Error('no TLS')); c.login({ user: l.smtpUser, pass: l.pass }, (e2: unknown) => {
      if (e2) return end(e2); if (!mail) return end();
      // The server asks for the text only after it accepted the addresses. From then on a broken connection leaves it open whether the mail went out.
      const raw = Readable.from((function* () { begun = true; yield mail.raw; })(), { objectMode: false });
      c.send({ from: mail.from, to: mail.to }, raw, (e3: unknown, info?: { rejected?: (string | { address?: string })[] }) => end(e3, (info?.rejected ?? []).map((x) => (typeof x === 'string' ? x : x.address ?? ''))));
    }); });
  });
}

export type Folder = { path: string; use?: string };
/** Keeps one connection per account for a minute. Work on an account goes one after another, so stopping one never cuts off another. */
export class Lines {
  private open = new Map<string, { c: ImapFlow; timer?: NodeJS.Timeout; folders?: Folder[] }>(); private queue = new Map<string, Promise<unknown>>();
  use<T>(id: string, login: () => Login, signal: AbortSignal, work: (box: Box) => Promise<T>): Promise<T> {
    const go = async (): Promise<T> => {
      if (signal.aborted) throw new MailError('Stopped.'); const l = login(); let o = this.open.get(id); clearTimeout(o?.timer);
      if (!o?.c.usable) { this.drop(id); o = { c: await openImap(l, signal) }; this.open.set(id, o); }
      const mine = o, stop = () => this.drop(id); signal.addEventListener('abort', stop, { once: true });
      try { return await work(new Box(mine.c, mine)); } catch (e) { if (signal.aborted) throw new MailError('Stopped.'); if (e instanceof MailError) throw e; this.drop(id); throw plain(e, l.imap.host); }
      finally { signal.removeEventListener('abort', stop); if (this.open.get(id) === mine) mine.timer = setTimeout(() => this.drop(id), 60_000).unref(); }
    };
    const p = (this.queue.get(id) ?? Promise.resolve()).then(go, go); this.queue.set(id, p.catch(() => {})); return p;
  }
  drop(id: string): void { const o = this.open.get(id); if (!o) return; this.open.delete(id); clearTimeout(o.timer); o.c.close(); }
  close(): void { for (const id of [...this.open.keys()]) this.drop(id); }
}
/** One mailbox on an open connection. */
export class Box {
  readonly c: ImapFlow; private o: { folders?: Folder[] };
  constructor(c: ImapFlow, o: { folders?: Folder[] }) { this.c = c; this.o = o; }
  async folders(): Promise<Folder[]> { return (this.o.folders ??= (await this.c.list()).filter((f) => !f.flags.has('\\Noselect') && !f.flags.has('\\NonExistent')).map((f) => ({ path: f.path, use: f.path.toUpperCase() === 'INBOX' ? '\\Inbox' : f.specialUse }))); }
  /** The provider's own folder for this, such as "[Gmail]/Bin". */
  async special(use: '\\Drafts' | '\\Sent' | '\\Trash' | '\\Archive' | '\\All' | '\\Junk'): Promise<string | undefined> { return (await this.folders()).find((f) => f.use === use)?.path; }
  forget(): void { this.o.folders = undefined; }
  async in<T>(path: string, write: boolean, fn: (m: MailboxObject) => Promise<T>): Promise<T> {
    const box = this.c.mailbox, again = !!box && box.path === path && !!box.readOnly === !write; let lock; try { lock = await this.c.getMailboxLock(path, { readOnly: !write, maxLockHoldTime: false }); } catch (e) { if (this.c.usable) throw new MailError(`The folder "${path.slice(0, 80)}" is not there.`); throw e; }
    // A folder that stayed open hears of new mail only when the server is given a chance to say so.
    try { if (again) await this.c.noop(); return await fn(this.c.mailbox as MailboxObject); } finally { lock.release(); }
  }
  async search(q: Parameters<ImapFlow['search']>[0]): Promise<number[]> { const r = await this.c.search(q, { uid: true }); if (!Array.isArray(r)) throw new MailError('The mail server could not search for that.'); return r; }
  async all(uids: number[], q: Parameters<ImapFlow['fetchAll']>[1]): Promise<FetchMessageObject[]> { return uids.length ? this.c.fetchAll(uids, q, { uid: true }) : []; }
}
