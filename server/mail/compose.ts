import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import MailComposer from 'nodemailer/lib/mail-composer';
import { canon, MAIL_ADDRESS, visible } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { canRunCode } from '../tools/places.ts';
import { shareTools } from '../tools/shared.ts';
import type { Account, Accounts } from './accounts.ts';
import { MailError, smtp } from './client.ts';
import { hideCodes, hideLine } from './hide.ts';
import type { Known } from './known.ts';
import { fileLabel, files, size, who, type Mail, type Part, type Reader } from './read.ts';
import { line } from './text.ts';

const MAX_FILES = 20_000_000;
type FileRef = { name: string; size: number; path?: string; from?: { id: string; part: Part } };
/** A mail as the owner sees it before it goes out. Everything that leaves is in here, and nothing else. */
export type Letter = { account: Account; to: string[]; cc: string[]; bcc: string[]; subject: string; text: string; files: FileRef[]; irt?: string; refs?: string[]; answers?: string; look: string[]; again: boolean };
export type Loaded = { letter: Letter; bytes: Buffer[]; digest: string };
export type Out = { id: string; at: number; state: 'sending' | 'sent' | 'unsure' | 'failed'; to_all: string; subject: string; mid: string; account: string };

const list = (l: string[] | undefined): string[] => { const out = new Map<string, string>(); for (const x of l ?? []) { const a = x.trim(); if (!MAIL_ADDRESS.test(a)) throw new MailError(`"${line(a, 80)}" is not a full mail address. Write each one as name@example.com.`); out.set(a.toLowerCase(), a); } return [...out.values()]; };
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
/** Line ends as they are sent; what cannot be seen is taken out, so nothing is in the mail that the owner was not shown. Long gaps are closed: they can push words out of sight. */
const clean = (s: string): string => visible(s.replace(/\r\n?|[\u2028\u2029]/g, '\n')).split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n(?:(?:[^\S\n]|\u2800)*\n){4,}/g, '\n\n\n\n').replace(/(?:[^\S\n]|\u2800){40,}/g, ' ').trim();

export class Post {
  private ctx: ModuleContext; private acc: Accounts; private rd: Reader; private known: Known;
  constructor(ctx: ModuleContext, acc: Accounts, rd: Reader, known: Known) { this.ctx = ctx; this.acc = acc; this.rd = rd; this.known = known; }
  private watch(l: Letter): string[] {
    const all = [...l.to, ...l.cc, ...l.bcc], fresh = all.filter((a) => !this.known.has(a) && !same(a, l.answers ?? '')), out: string[] = [];
    for (const a of all) { const t = this.known.has(a) ? undefined : this.known.twin(a, true); if (t) out.push(`Careful: ${a} is not ${t}, only close to it.`); }
    if (fresh.length) out.push(`New: ${fresh.join(', ')}. You have not written ${fresh.length === 1 ? 'this address' : 'these addresses'} to me, and I have never sent mail there. Check ${fresh.length === 1 ? 'it' : 'them'} letter by letter.`);
    const odd = all.filter((a) => /@(?:.*\.)?xn--/i.test(a)); if (odd.length) out.push(`${odd.join(', ')} uses letters from another alphabet. It can look like a different address.`);
    const open = this.ctx.db.prepare("select at, to_all, subject from mail_out where state='unsure' and at>? order by at desc limit 50").all(Date.now() - 7 * 864e5) as Out[], before = open.find((o) => o.to_all.split(', ').some((x) => all.some((a) => same(a, x))));
    if (before) out.push(`An earlier mail to ${line(before.to_all, 120)}, "${line(before.subject, 80)}", of ${this.rd.when(before.at)} may already have arrived. It was never certain. If this is the same matter, it may arrive twice.`);
    if (hideCodes(`${l.subject}\n${l.text}`).count) out.push('This text seems to hold a one-time code, a password or a sign-in link. Whoever gets it can use it.'); return out;
  }
  disk(paths: string[] | undefined): FileRef[] { const places = shareTools.get(this.ctx).places; return (paths ?? []).map((x) => { const f = places.allow(x); let s: fs.Stats; try { s = fs.statSync(f); } catch { throw new MailError(`There is no file "${f}".`); } if (!s.isFile()) throw new MailError(`"${f}" is not a file.`); return { name: line(path.basename(f), 200), size: s.size, path: f }; }); }
  letter(o: { account?: string; to?: string[]; cc?: string[]; bcc?: string[]; subject: string; text: string; attach?: string[]; again?: boolean; reply?: { mail: Mail; all: boolean }; forward?: { mail: Mail; files: boolean } }): Letter {
    const about = o.reply?.mail ?? o.forward?.mail, account = this.acc.pick(about ? about.account : o.account), look: string[] = [], f = this.disk(o.attach); let to = list(o.to), cc = list(o.cc), text = clean(o.text), answers: string | undefined;
    if (o.reply) {
      const m = o.reply.mail, back = (m.from.some((p) => same(p.address, account.address)) ? m.to : m.reply.length ? m.reply : m.from).map((p) => p.address); to = list([...to, ...back]); const from = m.from[0]?.address; answers = from;
      const others = back.filter((x) => !m.from.some((p) => same(p.address, x))); if (from && others.length && !same(from, account.address)) look.push(`The mail came from ${from}, but its answers ${others.length < back.length ? 'also ' : ''}go to ${others.join(', ')}.`); if (m.forged) look.push(`The mail provider could not confirm that the mail really came from ${from}.`);
      if (o.reply.all) cc = list([...cc, ...[...m.to, ...m.cc].map((p) => p.address)]).filter((x) => !same(x, account.address) && !to.some((t) => same(t, x)));
    }
    if (o.forward) {
      const m = o.forward.mail; if (hideCodes(m.text, m.secret).count + hideCodes(m.rawSubject, m.secret).count) throw new MailError('That mail holds a code or a sign-in link. Jarvis does not forward those. The owner can forward it in his mail program.'); if (o.forward.files && files(m).some((p) => fileLabel(m, p) !== p.name)) throw new MailError('The name of a file in that mail holds a code. Forward it without its files.'); if (m.cut) throw new MailError('That mail is too long to show in full, so Jarvis does not forward it.');
      text = clean(`${text}\n\n---------- Forwarded message ----------\nFrom: ${m.from.map(who).join(', ')}\nDate: ${this.rd.when(m.at)}\nSubject: ${m.rawSubject}\nTo: ${m.to.map(who).join(', ')}${m.cc.length ? `\nCc: ${m.cc.map(who).join(', ')}` : ''}\n\n${m.text}`);
      if (o.forward.files) for (const p of files(m)) { if (canRunCode(p.name)) look.push(`Not included: ${p.name}. Jarvis does not pass on programs, scripts or file types it does not know.`); else f.push({ name: p.name, size: p.size, from: { id: m.id, part: p } }); }
    }
    if (about && hideLine(o.subject.replace(/^(?:\s*(?:re|aw|sv|antw|fwd?|wg)\s*:)+\s*/i, ''), about.from[0]?.name).count) throw new MailError('The subject of that mail looks like a code, so Jarvis does not send it on. Write a new mail with a subject of its own instead.');
    cc = cc.filter((x) => !to.some((t) => same(t, x))); const bcc = list(o.bcc).filter((x) => ![...to, ...cc].some((t) => same(t, x)));
    if (f.reduce((n, x) => n + x.size, 0) > MAX_FILES) throw new MailError(`The attachments are larger than ${size(MAX_FILES)} together. Mail providers refuse that.`);
    // The question hides saved keys. A mail with one in it would then not be what the owner saw.
    for (const x of [text, o.subject, ...f.map((y) => y.name), ...to, ...cc, ...bcc]) if (this.ctx.secrets.redact(x) !== x) throw new MailError('That text holds a password or key. Jarvis does not mail those.');
    const l: Letter = { account, to, cc, bcc, subject: line(o.subject, 300), text, files: f, look, again: !!o.again, answers }; if (o.reply) { l.irt = o.reply.mail.mid; l.refs = [...o.reply.mail.refs, ...(o.reply.mail.mid ? [o.reply.mail.mid] : [])].slice(-30); }
    return l;
  }
  /** Everything that goes out, for the question. Warnings stand above the text, where the text cannot imitate them. */
  show(l: Letter, draft = false): string {
    const f = l.files.map((x) => `${x.name} (${size(x.size)})${x.path ? ` from ${visible(x.path)}` : ''}`), look = [...this.watch(l), ...l.look]; if (!draft && l.again) look.push('This goes out even if you sent exactly this mail before.');
    return `From: ${l.account.address}${l.account.name ? ` (${line(l.account.name, 80)})` : ''}\nTo: ${l.to.join(', ') || 'nobody'}\nCc: ${l.cc.join(', ') || 'nobody'}\nBcc: ${l.bcc.join(', ') || 'nobody'}\nSubject: ${l.subject || '(none)'}\nAttachments: ${f.join(', ') || 'none'}${look.length ? `\n\nPlease check\n${look.map((x) => `- ${x}`).join('\n')}` : ''}\n\nText\n${l.text || '(empty)'}`;
  }
  /** Reads the attachments and makes the fingerprint of the whole mail. */
  async load(l: Letter, signal: AbortSignal): Promise<Loaded> {
    const bytes: Buffer[] = []; let n = 0;
    for (const f of l.files) { const b = f.path ? await fs.promises.readFile(f.path) : await this.rd.at(f.from!.id, signal, false, (x, _a, uid) => this.rd.bytes(x, uid, f.from!.part, MAX_FILES)); if ((n += b.length) > MAX_FILES) throw new MailError(`The attachments are larger than ${size(MAX_FILES)} together.`); bytes.push(b); }
    const digest = createHash('sha256').update(canon([l.account.address, l.to, l.cc, l.bcc, l.subject, l.text, l.irt ?? '', l.files.map((f, i) => [f.name, createHash('sha256').update(bytes[i]!).digest('hex')])])).digest('hex'); return { letter: l, bytes, digest };
  }
  /** The same mail went out, or may have: the second one needs the owner's own wish. */
  twice(d: Loaded): void { if (d.letter.again) return; const o = this.ctx.db.prepare("select at, state from mail_out where digest=? and state<>'failed' and at>? order by at desc").get(d.digest, Date.now() - 7 * 864e5) as Pick<Out, 'at' | 'state'> | undefined; if (o) throw new MailError(`Exactly this mail ${o.state === 'sent' ? 'already went out' : 'may already have gone out'} on ${this.rd.when(o.at)}. Tell the owner. Only if he wants it sent once more, set again to true.`); }
  private node(d: Loaded, mid: string, at: number, bcc: boolean) {
    const l = d.letter, a = l.account, n = new MailComposer({ from: a.name ? { name: a.name, address: a.address } : a.address, to: l.to, cc: l.cc, bcc: l.bcc, subject: l.subject, text: l.text + '\n', messageId: mid, date: new Date(at), ...(l.irt ? { inReplyTo: l.irt } : {}), ...(l.refs?.length ? { references: l.refs } : {}), attachments: l.files.map((f, i) => ({ filename: f.name, content: d.bytes[i]!, contentDisposition: 'attachment' })), disableFileAccess: true, disableUrlAccess: true }).compile(); n.keepBcc = bcc; return n;
  }
  private set(id: string, state: Out['state']): void { this.ctx.db.prepare('update mail_out set state=? where id=?').run(state, id); }
  /** Written down before the first byte leaves, so that a crash can never lead to a second copy. Nothing here ever tries again. */
  async send(d: Loaded, signal: AbortSignal): Promise<{ refused: string[]; kept: boolean }> {
    const l = d.letter, all = [...l.to, ...l.cc, ...l.bcc], id = randomUUID(), at = Date.now(), mid = `<${id}@${l.account.address.split('@')[1]!.toLowerCase()}>`; if (!all.length) throw new MailError('Nobody is named as a recipient.');
    const raw = await this.node(d, mid, at, false).build(), login = this.acc.login(l.account); this.twice(d); signal.throwIfAborted();
    this.ctx.db.prepare("insert into mail_out values(?,?,?,?,?,?,'sending',?)").run(id, l.account.id, mid, d.digest, all.join(', '), l.subject, at);
    let refused: string[]; try { refused = (await smtp(login, signal, { from: l.account.address, to: all, raw })).refused; } catch (e) { const sure = e instanceof MailError ? e.sure : false; this.set(id, sure ? 'failed' : 'sending'); if (sure) throw e; const there = await this.inSent(l.account, mid, 3000).catch(() => false); this.set(id, there ? 'sent' : 'unsure'); if (!there) {
      const where = this.selfKept(l.account) ? 'Ask the owner to look in his Sent folder.' : 'It may have arrived although it is not in the Sent folder: that copy is made only afterwards. The owner can ask the recipient.';
      // Stopped, or out of time: nobody reads the answer of this call any more, so the owner is told directly.
      if (signal.aborted) this.ctx.bus.emit({ type: 'notice', level: 'warn', text: `Stopped while a mail to ${line(l.to.concat(l.cc, l.bcc).join(', '), 80)} was going out. It may have been sent. I will not send it again by myself.` });
      throw new MailError(`The connection broke off while the mail was going out, so it is not certain whether it was sent. Do not send it again. ${where}`);
    } refused = []; }
    this.set(id, 'sent'); let kept = true; if (!this.selfKept(l.account)) kept = await this.copy(d, mid, at).catch(() => false); return { refused, kept };
  }
  /** Gmail puts every sent mail into Sent by itself. */
  private selfKept(a: Account): boolean { return a.provider === 'gmail' || /(^|\.)(?:gmail|google|googlemail)\.com$/.test(a.smtp.host); }
  /** Most providers do not keep a copy by themselves. Bcc is in the owner's copy only. */
  private async copy(d: Loaded, mid: string, at: number): Promise<boolean> {
    const a = d.letter.account; if (await this.inSent(a, mid, 1500)) return true; const raw = await this.node(d, mid, at, true).build();
    return this.acc.use(a, AbortSignal.timeout(20_000), async (b) => { const f = await b.special('\\Sent'); return f ? !!(await b.c.append(f, raw, ['\\Seen'], new Date(at))) : false; });
  }
  async inSent(a: Account, mid: string, wait = 0): Promise<boolean> { if (wait) await new Promise((r) => setTimeout(r, wait)); return this.acc.use(a, AbortSignal.timeout(20_000), async (b) => { const f = await b.special('\\Sent') ?? await b.special('\\All'); return f ? b.in(f, false, async () => (await b.search({ header: { 'message-id': mid } })).length > 0) : false; }); }
  async draft(d: Loaded, signal: AbortSignal): Promise<{ mid: string; folder: string }> {
    const l = d.letter, mid = `<${randomUUID()}@${l.account.address.split('@')[1]!.toLowerCase()}>`, raw = await this.node(d, mid, Date.now(), true).build();
    return this.acc.use(l.account, signal, async (b) => { const f = await b.special('\\Drafts'); if (!f) throw new MailError('That mail account has no folder for drafts.'); if (!(await b.c.append(f, raw, ['\\Draft', '\\Seen']))) throw new MailError('The mail server did not take the draft.'); return { mid, folder: f }; });
  }
  /** Mails that were on their way when Jarvis was closed: look whether they arrived in Sent. They are never sent again. */
  async recover(): Promise<void> {
    this.ctx.db.prepare('delete from mail_out where at<?').run(Date.now() - 180 * 864e5); const l = this.ctx.db.prepare("select * from mail_out where state='sending'").all() as Out[]; if (!l.length) return; for (const o of l) this.set(o.id, 'unsure');
    for (const o of l) { const a = this.acc.list().find((x) => x.id === o.account), there = a ? await this.inSent(a, o.mid).catch(() => false) : false; if (there) this.set(o.id, 'sent'); this.ctx.bus.emit({ type: 'notice', level: there ? 'info' : 'warn', text: there ? `The mail to ${line(o.to_all, 80)} went out before Jarvis was closed.` : `Jarvis was closed while a mail to ${line(o.to_all, 80)} was going out. ${a && !this.selfKept(a) ? 'It may have arrived even if it is not in your Sent folder.' : 'Look in your Sent folder.'} I will not send it again by myself.` }); }
  }
}
