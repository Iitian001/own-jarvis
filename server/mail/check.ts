import { randomUUID } from 'node:crypto';
import type { Labels, MailBrief } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import type { ModuleContext } from '../core/module.ts';
import { hhmm } from '../tools/calendar.ts';
import { zone } from '../tools/info.ts';
import { laptop } from '../tools/os/os.ts';
import type { Accounts } from './accounts.ts';
import { MailError } from './client.ts';
import type { Head, Reader } from './read.ts';
import { line } from './text.ts';

const name = (h: Head): string => line(h.from[0]?.name || h.from[0]?.address || 'unknown', 40) + (h.forged ? ' (sender not confirmed)' : '');
/** New important mail, for the briefing and for a quiet notice. Plain code, no model. */
export class Check {
  private ctx: ModuleContext; private acc: Accounts; private rd: Reader; private timer?: NodeJS.Timeout; private last = 0;
  constructor(ctx: ModuleContext, acc: Accounts, rd: Reader) { this.ctx = ctx; this.acc = acc; this.rd = rd; }
  /** Through the gate, so the kill switch, the lock and the activity log count here too. */
  private gated<T>(preview: string, signal: AbortSignal, fn: () => Promise<T>): Promise<T> { const labels: Labels = { untrusted: false, private: false, urls: [], sites: [] }; return this.ctx.gate.execute({ tool: 'mail_list', args: {}, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, preview }, { runId: `job:${randomUUID()}`, origin: 'proactive', labels, signal }, fn); }
  async brief(signal: AbortSignal): Promise<MailBrief | undefined> {
    const l = this.acc.list(); if (!l.length || !this.ctx.settings.get().mail.briefing) return undefined; const problems: string[] = [], stop = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
    const all = (await Promise.all(l.map((a) => /* a refused password is not tried over and over: providers lock the account */ a.state === 'bad' ? (problems.push(`${a.address}: ${a.note ?? 'does not work'}`), [] as Head[]) : this.rd.find(a, 'inbox', { seen: false, since: new Date(Date.now() - 2 * 864e5) }, 40, stop, (h) => h.important && h.at > Date.now() - 36 * 3600e3).then((r) => r.list, (e: unknown) => { problems.push(`${a.address}: ${e instanceof MailError ? e.message : 'could not be read'}`); return [] as Head[]; })))).flat().sort((x, y) => y.at - x.at);
    return { count: all.length, lines: all.slice(0, 6).map((h) => `${name(h)}: ${line(h.subject, 100)}`), problems };
  }
  private quiet(): boolean { const b = this.ctx.settings.get().background, t = hhmm(Date.now(), zone(this.ctx)); return b.quietFrom <= b.quietTo ? t >= b.quietFrom && t < b.quietTo : t >= b.quietFrom || t < b.quietTo; }
  start(): void { const go = () => { void this.look().catch((e: unknown) => this.ctx.log.warn('mail check', e instanceof MailError ? e.message : 'failed')).finally(() => { if (this.timer) this.timer = setTimeout(go, 60_000).unref(); }); }; this.timer = setTimeout(go, 30_000).unref(); }
  close(): void { clearTimeout(this.timer); this.timer = undefined; }
  /** Says who wrote, never what. The first look only remembers where the inbox stands. */
  async look(now = Date.now()): Promise<number> {
    const s = this.ctx.settings.get(), l = this.acc.list(); if (!s.mail.check || !s.background.proactive || !l.length || this.ctx.safety.state.halted || this.quiet() || now - this.last < s.mail.everyMinutes * 60_000 - 5000) return 0; this.last = now;
    const signal = AbortSignal.any([this.ctx.safety.signal, AbortSignal.timeout(60_000)]), fresh: Head[] = [], old = JSON.parse(kv.get(this.ctx.db, 'mail.seen') ?? '{}') as Record<string, { valid: string; next: number }>, seen: typeof old = {};
    await this.gated('Look for new mail', signal, () => Promise.all(l.map(async (a) => { const was = old[a.id]; if (was) seen[a.id] = was; if (a.state === 'bad' && now - (a.checked ?? 0) < 12 * 3600e3) return; try { await this.acc.use(a, signal, (b) => b.in('INBOX', false, async () => { /* asked fresh: an open connection keeps the old number */ const m = await b.c.status('INBOX', { uidNext: true, uidValidity: true }); if (!m || !m.uidNext) return; const valid = String(m.uidValidity); if (was?.valid === valid && m.uidNext > was.next) fresh.push(...(await this.rd.heads(b, a, 'INBOX', (await b.search({ uid: `${was.next}:*`, seen: false })).filter((u) => u >= was.next), 40)).filter((h) => !h.bulk || h.flagged)); seen[a.id] = { valid, next: m.uidNext }; })); } catch (e) { if (!(e instanceof MailError)) throw e; } })));
    kv.set(this.ctx.db, 'mail.seen', JSON.stringify(seen)); if (!fresh.length || signal.aborted || this.quiet()) return 0;
    const from = [...new Set(fresh.map(name))], text = `${fresh.length === 1 ? 'New mail' : `${fresh.length} new mails`} from ${from.slice(0, 3).join(', ')}${from.length > 3 ? ` and ${from.length - 3} more` : ''}.`;
    this.ctx.bus.emit({ type: 'notice', level: 'info', text }); if (laptop().can('notify') === true) await laptop().notify('Jarvis', text, { silent: true }).catch(() => {}); return fresh.length;
  }
}
