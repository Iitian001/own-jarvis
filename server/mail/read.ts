import type { ImapFlow, FetchMessageObject, MessageAddressObject, MessageStructureObject } from 'imapflow';
import { visible } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { zone } from '../tools/info.ts';
import type { Account, Accounts } from './accounts.ts';
import { MailError, type Box } from './client.ts';
import { hideCodes, hideLine, isSecret } from './hide.ts';
import type { Known } from './known.ts';
import { htmlText, line, ownPart, tidy } from './text.ts';

export type Person = { name: string; address: string };
export type Part = { part: string; type: string; name: string; size: number; text: boolean; inline: boolean; charset?: string; /** the plain copy of a web page that stands beside it: mail programs show the page */ copy?: boolean };
/** What a list shows. `subject` has codes taken out already; the plain one never leaves this file and the owner's own questions. */
export type Head = { id: string; account: string; folder: string; uid: number; from: Person[]; to: Person[]; cc: Person[]; reply: Person[]; subject: string; rawSubject: string; at: number; unread: boolean; flagged: boolean; answered: boolean; mid?: string; irt?: string; thread?: string; parts: Part[]; bulk: boolean; important: boolean; forged: boolean };
export type Mail = Head & { text: string; cut: boolean; secret: boolean; refs: string[] };
export const MAX_TEXT = 200_000, PAGE = 18_000; const MAX_PART = 2_000_000;

/** An id says where the mail is, so it still works after a restart. */
const idOf = (a: string, folder: string, valid: bigint, uid: number): string => `${a}.${valid}.${uid}.${encodeURIComponent(folder)}`;
export function parseId(id: string): { account: string; valid: string; uid: number; folder: string } { const m = /^([a-z0-9]{4,12})\.(\d{1,20})\.(\d{1,10})\.(.{1,400})$/.exec(id.trim()); if (!m) throw new MailError('That is not the id of a mail. Take it from mail_list or mail_search.'); let folder = ''; try { folder = decodeURIComponent(m[4]!); } catch { /* refused below */ } if (!folder || folder !== visible(folder) || /[\r\n]/.test(folder)) throw new MailError('That is not the id of a mail.'); return { account: m[1]!, valid: m[2]!, uid: +m[3]!, folder }; }

const people = (l?: MessageAddressObject[]): Person[] => (l ?? []).slice(0, 200).filter((x) => x.address).map((x) => ({ name: hideLine(line(x.name, 80)).text, address: line(x.address, 200) }));
const mixed = (s: string): boolean => (s.match(/\p{L}+/gu) ?? []).some((w) => /\p{Script=Latin}/u.test(w) && /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}]/u.test(w));
/** A name can pretend to be another address, so the real one always stands beside it. */
export const who = (p: Person): string => {
  const name = p.name && p.name.toLowerCase() !== p.address.toLowerCase() ? p.name.replace(/[<>]/g, '') : '', shown = name.normalize('NFKC').toLowerCase().match(/[^\s(),;:"']+@[^\s(),;:"']+\.[^\s(),;:"']+/g) ?? [], odd = [...(shown.some((x) => x !== p.address.toLowerCase()) ? ['the name shows another address'] : []), ...(/[^\x20-\x7e]|@(?:.*\.)?xn--/i.test(p.address) ? ['this address uses letters of another alphabet that can look like known ones'] : []), ...(mixed(name) ? ['the name mixes letters of two alphabets'] : [])];
  return `${name ? `${name} <${p.address}>` : p.address}${odd.length ? ` (careful: ${odd.join('; ')})` : ''}`;
};
export const size = (n: number): string => (n === 1 ? '1 byte' : n < 1024 ? `${n} bytes` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** A file without a name is still a file: it must not get lost without a word. */
const NAMELESS: Record<string, string> = { 'text/calendar': 'invite.ics', 'text/plain': 'text.txt', 'application/pdf': 'file.pdf', 'image/jpeg': 'picture.jpg', 'image/png': 'picture.png' };
function parts(s: MessageStructureObject | undefined): Part[] {
  const out: Part[] = [], made = new Set<Part>(); const page = (n: MessageStructureObject, deep = 0): boolean => (deep < 20 && !!n.childNodes?.some((c) => page(c, deep + 1))) || /^text\/html$/i.test(n.type), walk = (n: MessageStructureObject, deep: number, copy = false): void => {
    if (out.length >= 100 || deep > 20) return; if (n.childNodes?.length && !/^message\//i.test(n.type)) { const alt = copy || (/^multipart\/alternative$/i.test(n.type) && page(n)); for (const c of n.childNodes) walk(c, deep + 1, alt); return; }
    const type = n.type.toLowerCase(), full = line(n.dispositionParameters?.filename ?? n.parameters?.name ?? '', 5000), name = full.length > 180 ? `${full.slice(0, 120)}...${full.slice(-50)}`.toWellFormed() : full, /* the end says what kind of file it is */ att = n.disposition?.toLowerCase() === 'attachment';
    out.push({ part: n.part ?? '1', type, name: name || (/^message\//.test(type) ? 'mail.eml' : att || !/^(?:text\/(?!calendar)|image\/|multipart\/)/.test(type) ? NAMELESS[type] ?? 'file without a name' : ''), size: Math.round((n.size ?? 0) * (n.encoding?.toLowerCase() === 'base64' ? 0.73 : 1)), text: !att && !name && (type === 'text/plain' || type === 'text/html'), inline: !att, ...(copy && type === 'text/plain' ? { copy: true } : {}), ...(n.parameters?.charset ? { charset: line(n.parameters.charset, 40).toLowerCase() } : {}) }); if (!name && type === 'text/calendar') made.add(out.at(-1)!);
  }; if (s) walk(s, 0); const ics = out.filter((p) => /\.ics$/i.test(p.name)); /* an invitation comes twice: once named, once not */ return out.filter((p) => !made.has(p) || !ics.some((x) => x !== p && (!made.has(x) || ics.indexOf(x) > ics.indexOf(p))));
}
/** What a person would call an attachment: not the text itself, and not the little pictures inside a web page. */
export const files = (h: Pick<Head, 'parts'>): Part[] => h.parts.filter((p) => !p.text && p.name && !(p.inline && /^image\//.test(p.type) && p.size < 20_000) && !/^application\/(?:pgp|pkcs7|x-pkcs7)-signature$/.test(p.type));

/** The name of a file for a list, without a code that stands in it. */
export const fileLabel = (h: Pick<Head, 'rawSubject'>, p: Part): string => hideLine(p.name, h.rawSubject).text;

/** Bytes without a named alphabet: UTF-8 when they are that, else what the page says about itself, else the usual western one. */
export function words(d: Buffer, page = false): string {
  const read = (as: string, strict = false): string | undefined => { try { return new TextDecoder(as, { fatal: strict }).decode(d, { stream: true }); } catch { return undefined; } };
  return read('utf-8', true) ?? (page ? read(/<meta[^>]{0,200}charset\s{0,9}=\s{0,9}["']?([\w-]{2,30})/i.exec(d.toString('latin1', 0, 4000))?.[1] ?? '?') : undefined) ?? read('windows-1252')!;
}
const HEADERS = ['list-unsubscribe', 'list-id', 'precedence', 'auto-submitted', 'importance', 'x-priority', 'references', 'authentication-results'];
function headers(b?: Buffer): Map<string, string> { const m = new Map<string, string>(); for (const l of (b?.toString('latin1') ?? '').slice(0, 100_000).replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) { const i = l.indexOf(':'); if (i > 0) { const k = l.slice(0, i).trim().toLowerCase(); if (!m.has(k)) m.set(k, l.slice(i + 1).trim()); } } return m; }
const ROBOT = /^(?:no-?_?\.?reply|do-?not-?reply|noreply|mailer-daemon|notifications?|newsletter|news|updates?|marketing|info-?mail|bounce)\b/i;
export const ref = (s: string | undefined): string | undefined => { const x = /<[^<>\s]{3,300}>/.exec(s ?? '')?.[0]; return x && /^[\x21-\x7e]+$/.test(x) && !/["\\]/.test(x) ? x : undefined; };

/** Anybody can write any Message-ID into a mail, so two mails with the same one are the same only when the rest fits too. */
const print = (h: Head): string => JSON.stringify([h.mid ?? h.id, h.from.map((p) => p.address.toLowerCase()), h.rawSubject, h.parts.map((p) => [p.type, p.name])]);

export class Reader {
  private ctx: ModuleContext; private acc: Accounts; private kept = new Map<string, Mail>(); private names = new Map<string, string>(); private known: Known;
  constructor(ctx: ModuleContext, acc: Accounts, known: Known) { this.ctx = ctx; this.acc = acc; this.known = known; }
  when(ms: number): string { if (!ms) return 'no date'; return new Date(ms).toLocaleString('en-GB', { timeZone: zone(this.ctx), weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  private head(a: Account, folder: string, valid: bigint, m: FetchMessageObject): Head {
    const e = m.envelope ?? {}, h = headers(m.headers), from = people(e.from), raw = line(e.subject, 400) || '(no subject)', flags = m.flags ?? new Set<string>(), bulk = h.has('list-unsubscribe') || h.has('list-id') || /bulk|list|junk/i.test(h.get('precedence') ?? '') || /^auto-(?!no)/i.test(h.get('auto-submitted') ?? '') || ROBOT.test(from[0]?.address ?? ''), to = people(e.to), cc = people(e.cc), flagged = flags.has('\\Flagged'), auth = h.get('authentication-results') ?? '', own = from.some((x) => x.address.toLowerCase() === a.address.toLowerCase());
    return { id: idOf(a.id, folder, valid, m.uid), account: a.id, folder, uid: m.uid, from, to, cc, reply: people(e.replyTo), subject: hideLine(raw, from[0]?.name).text, rawSubject: raw, at: +new Date(m.internalDate ?? e.date ?? 0) || 0, unread: !flags.has('\\Seen'), flagged, answered: flags.has('\\Answered'), mid: ref(e.messageId), irt: ref(e.inReplyTo), thread: m.threadId, parts: parts(m.bodyStructure), bulk,
      important: flagged || (!bulk && (to.concat(cc).some((p) => p.address.toLowerCase() === a.address.toLowerCase()) || /high/i.test(h.get('importance') ?? '') || /^[12]\b/.test(h.get('x-priority') ?? ''))), forged: /\bdmarc=(?:fail|temperror|permerror)\b/i.test(auth) || ((own || /\b(?:spf|dkim)=(?:fail|softfail)\b/i.test(auth)) && !!auth && !/\b(?:dmarc|dkim)=pass\b/i.test(auth)) };
  }
  /** The newest `max` of these mails in the folder that is open now. */
  async heads(b: Box, a: Account, folder: string, uids: number[], max: number): Promise<Head[]> { const box = b.c.mailbox; if (!box) return []; const l = [...uids].sort((x, y) => y - x).slice(0, max); return (await b.all(l, { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true, threadId: true, headers: HEADERS })).filter((m) => l.includes(m.uid)).map((m) => /* only what was asked for: some servers answer late, with another mail */ { const h = this.head(a, folder, box.uidValidity, m); this.names.delete(h.id); this.names.set(h.id, `${h.from.map(who)[0] ?? 'unknown'}: ${h.subject} (${this.when(h.at)})`); if (this.names.size > 2000) this.names.delete(this.names.keys().next().value!); return h; }).sort((x, y) => y.at - x.at || y.uid - x.uid); }
  /** Sender, subject and date of a mail that was looked up before. */
  name(id: string): string { const n = this.names.get(id); if (!n) throw new MailError('Look that mail up again with mail_list or mail_search first.'); return n; }
  /** Gmail keeps one copy with everything in it. To archive a mail found there, its place in the inbox is what counts. */
  async inInbox(ids: string[], signal: AbortSignal): Promise<string[]> {
    const out: string[] = []; let seen: string | undefined; for (const id of new Set(ids)) out.push(...await this.at(id, signal, false, async (b, a, uid, folder) => { if (folder !== await b.special('\\All')) return [id]; const [h] = await this.heads(b, a, folder, [uid], 1); seen = h && print(h); return h?.mid ? [h.mid] : []; }).then(async (l) => { if (!l[0]?.startsWith('<')) return l; const a = this.acc.pick(parseId(id).account); return this.acc.use(a, signal, (b) => b.in('INBOX', false, async () => (await this.heads(b, a, 'INBOX', await b.search({ header: { 'message-id': l[0]! } }), 20)).filter((h) => print(h) === seen).map((h) => h.id))); })); return out;
  }

  /** Where to look. Gmail has one folder with everything in it; elsewhere it is the inbox, the archive and what was sent. */
  async folders(b: Box, where: string): Promise<string[]> {
    const one = async (u: '\\Drafts' | '\\Sent' | '\\Trash' | '\\Archive' | '\\Junk') => { const p = await b.special(u); if (!p) throw new MailError('That mail account has no such folder.'); return [p]; };
    if (where === 'inbox') return ['INBOX']; if (where === 'sent') return one('\\Sent'); if (where === 'drafts') return one('\\Drafts'); if (where === 'trash') return one('\\Trash'); if (where === 'spam') return one('\\Junk'); if (where === 'archive') return [await b.special('\\Archive') ?? await b.special('\\All') ?? (await one('\\Archive'))[0]!];
    const all = await b.special('\\All'); return all ? [all] : ['INBOX', await b.special('\\Archive'), await b.special('\\Sent')].filter((x): x is string => !!x);
  }
  /** `partly`: only the newest mails were looked at one by one, because the server cannot answer `keep` by itself. */
  async find(a: Account, where: string, q: Parameters<ImapFlow['search']>[0], max: number, signal: AbortSignal, keep?: (h: Head) => boolean): Promise<{ list: Head[]; found: number; partly?: boolean }> {
    return this.acc.use(a, signal, async (b) => {
      let found = 0, partly = false; const out: Head[] = [], look = async (f: string) => b.in(f, false, async () => {
        const u = (await b.search(q)).sort((x, y) => y - x); if (!keep) { const l = await this.heads(b, a, f, u, max); if (u.length && !l.length) throw new MailError('The mail server found mails but did not hand them over. Try again in a moment.'); found += u.length; out.push(...l); return; }
        let n = 0; const got: Head[] = []; for (; n < u.length && n < 600 && got.length < max; n += 100) got.push(...(await this.heads(b, a, f, u.slice(n, n + 100), 100)).filter(keep)); if (n < u.length) partly = true; found += got.length; out.push(...got);
      });
      const usual = await this.folders(b, where);
      for (const f of usual) await look(f);
      // Owner folders such as "Invoices": in the same pass when the usual places found fewer than `max`, unless Gmail's All Mail already holds everything. One Inbox hit must not hide a mail that lives only in a custom folder. Each folder takes time, so at most 25, and the caller's time cap still applies.
      if (where === 'everywhere' && out.length < max && !(await b.special('\\All'))) { for (const f of (await b.folders()).filter((x) => !x.use && !usual.includes(x.path)).slice(0, 25)) await look(f.path); }
      return { list: out.sort((x, y) => y.at - x.at).slice(0, max), found, ...(partly ? { partly } : {}) };
    });
  }

  /** A mail that was read before in this session: exactly what was seen is what a reply or a forward is made of. */
  seen(id: string): Mail { const m = this.kept.get(id); if (!m) throw new MailError('Read that mail with mail_read first.'); return m; }
  private keep(m: Mail): Mail { this.kept.delete(m.id); this.kept.set(m.id, m); if (this.kept.size > 80) this.kept.delete(this.kept.keys().next().value!); return m; }
  async at<T>(id: string, signal: AbortSignal, write: boolean, fn: (b: Box, a: Account, uid: number, folder: string) => Promise<T>): Promise<T> {
    const p = parseId(id), a = this.acc.pick(p.account); return this.acc.use(a, signal, (b) => b.in(p.folder, write, (m) => { if (String(m.uidValidity) !== p.valid) throw new MailError('That mail is not there any more. Look it up again.'); return fn(b, a, p.uid, p.folder); }));
  }
  async read(id: string, signal: AbortSignal): Promise<Mail> { return this.at(id, signal, false, async (b, a, uid, folder) => { const [h] = await this.heads(b, a, folder, [uid], 1); if (!h) throw new MailError('That mail is not there any more. Look it up again.'); return this.body(b, h); }); }
  /** What a mail program would show: the web page when there is one, and every piece of text between the pictures. */
  private async body(b: Box, h: Head): Promise<Mail> {
    let cut = false; const get = async (p: Part): Promise<string> => { const known = !!p.charset && !/^(?:us-)?ascii$/.test(p.charset), d = await this.bytes(b, h.uid, p, MAX_PART, known); if (d.length > MAX_PART - 100_000 || (p.type === 'text/html' && d.length > 1_400_000)) cut = true; const s = known ? d.toString('utf8') : words(d, p.type === 'text/html'); return p.type === 'text/html' ? htmlText(s) : tidy(s); };
    const join = async (l: Part[]): Promise<string> => { const out: string[] = []; for (const p of l.slice(0, 12)) { const t = await get(p); if (t) out.push(t); } if (l.length > 12) cut = true; return out.join('\n\n'); }, t = h.parts.filter((p) => p.text), copies = t.filter((p) => p.copy);
    let text = await join(t.filter((p) => !p.copy)); if (copies.length && text.replace(/\[picture:[^\]]*\]/g, '').trim().length < 20) { const plain = await join(copies); if (plain) text = `${text ? text + '\n\n' : ''}(A mail program shows no words for this mail. Its plain copy says:)\n${plain}`; }
    if (!text) text = h.parts.some((p) => /encrypted|pkcs7-mime/.test(p.type)) ? '(This mail is encrypted. Jarvis cannot open it.)' : '(This mail has no text.)';
    const [m] = await b.all([h.uid], { uid: true, headers: ['references'] }), refs = [...(headers(m?.headers).get('references') ?? '').matchAll(/<[^<>\s]{3,300}>/g)].map((x) => ref(x[0])).filter((x): x is string => !!x);
    return this.keep({ ...h, text: text.slice(0, MAX_TEXT), cut: cut || text.length > MAX_TEXT, secret: isSecret(h.rawSubject, h.from[0]?.name ?? '', text), refs: refs.length > 30 ? [refs[0]!, ...refs.slice(-29)] : refs });
  }
  /** One part of a mail as it is. `text`: turned into UTF-8 words. */
  async bytes(b: Box, uid: number, p: Part, max: number, text = false): Promise<Buffer> {
    const d = await b.c.download(String(uid), p.part, { uid: true, maxBytes: max + 1, decodeText: text }); if (!d.content) throw new MailError('That part of the mail is not there.'); const out: Buffer[] = []; let n = 0;
    for await (const x of d.content as AsyncIterable<Buffer>) { n += x.length; if (n <= max) out.push(x); else if (!text) { d.content.destroy(); throw new MailError(`That file is larger than ${size(max)}.`); } } return Buffer.concat(out);
  }
  /** The mails of one conversation, oldest first: by the ids that mail programs write into every answer. */
  async thread(id: string, max: number, signal: AbortSignal): Promise<Mail[]> {
    const first = await this.read(id, signal), a = this.acc.pick(first.account), ids = [...new Set([first.refs[0], first.irt, first.mid, ...first.refs.slice(-6)])].filter((x): x is string => !!x).slice(0, 9);
    return this.acc.use(a, signal, async (b) => {
      const got = new Map<string, Mail>([[print(first), first]]);
      for (const f of new Set([...(await this.folders(b, 'all')), first.folder])) await b.in(f, false, async () => {
        const u = new Set<number>(); if (first.thread && b.c.capabilities.has('X-GM-EXT-1')) for (const x of await b.search({ threadId: first.thread })) u.add(x);
        else for (const r of ids) for (const k of ['message-id', 'references', 'in-reply-to']) for (const x of await b.search({ header: { [k]: r } })) u.add(x);
        for (const h of await this.heads(b, a, f, [...u], max)) if (!got.has(print(h)) && got.size < max) got.set(print(h), await this.body(b, h));
      }); return [...got.values()].sort((x, y) => x.at - y.at);
    });
  }
  /** The sender with everything that speaks against him. */
  private sender(h: Head): string { const l = h.from.slice(0, 3).map((p) => { const t = this.known.twin(p.address); return who(p) + (t ? ` (careful: this is not ${t}, only close to it)` : ''); }); return `${l.join(', ') || 'unknown'}${h.from.length > 3 ? ` and ${h.from.length - 3} more` : ''}`; }
  /** Text for the model. `codes`: the owner asked for them himself. */
  show(m: Mail, o: { codes?: boolean; part?: number; short?: boolean } = {}): string {
    const all = o.short ? ownPart(m.text) : m.text, hid = o.codes ? { text: all, count: 0 } : hideCodes(all, m.secret), sub = o.codes ? { text: m.rawSubject, count: 0 } : m.secret ? hideCodes(m.rawSubject, true) : hideLine(m.rawSubject, m.from[0]?.name), n = Math.max(1, Math.ceil(hid.text.length / PAGE)), at = Math.min(o.part ?? 1, n), body = o.short ? hid.text.slice(0, 5000) : hid.text.slice((at - 1) * PAGE, at * PAGE), f = files(m), hidden = hid.count + sub.count;
    return [`id: ${m.id}`, `From: ${this.sender(m)}${m.forged ? ' (careful: the mail provider could not confirm this sender)' : ''}`, ...(m.reply.some((x) => !m.from.some((y) => y.address.toLowerCase() === x.address.toLowerCase())) ? [`Answers go to: ${m.reply.slice(0, 10).map(who).join(', ')}${m.reply.length > 10 ? ` and ${m.reply.length - 10} more` : ''}`] : []), `To: ${m.to.slice(0, 20).map(who).join(', ') || 'nobody named'}${m.to.length > 20 ? ` and ${m.to.length - 20} more` : ''}`, ...(m.cc.length ? [`Cc: ${m.cc.slice(0, 20).map(who).join(', ')}${m.cc.length > 20 ? ` and ${m.cc.length - 20} more` : ''}`] : []), `Date: ${this.when(m.at)}`, `Subject: ${sub.text}`, ...(f.length ? [`Attachments: ${f.map((p, i) => `${i + 1}. ${fileLabel(m, p)} (${size(p.size)})`).join(', ')}`] : []), '', body, ...(o.short && hid.text.length > 5000 ? ['(cut here)'] : n > 1 && !o.short ? [`(part ${at} of ${n})`] : []), ...(m.cut ? ['(The mail is longer than Jarvis reads.)'] : []), ...(hidden ? ['', `(${hidden} ${hidden === 1 ? 'code or sign-in link is' : 'codes or sign-in links are'} hidden. Only the owner can ask for ${hidden === 1 ? 'it' : 'them'}, in his own words.)`] : [])].join('\n');
  }
  row(h: Head, many: boolean): string { const f = files(h); return `id: ${h.id}\n  ${h.unread ? 'NEW ' : ''}${h.flagged ? 'FLAGGED ' : ''}${this.when(h.at)}${many ? `, in ${this.acc.pick(h.account).address}` : ''}\n  From: ${this.sender(h)}${h.forged ? ' (sender not confirmed)' : ''}\n  Subject: ${h.subject}${f.length ? `\n  Attachments: ${f.slice(0, 6).map((p) => fileLabel(h, p)).join(', ')}` : ''}${h.bulk ? '\n  (newsletter or automatic mail)' : ''}`; }
}
