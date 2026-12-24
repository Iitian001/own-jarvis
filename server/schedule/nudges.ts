import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import * as z from 'zod';
import type { GateAction } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import type { ModuleContext } from '../core/module.ts';
import { hhmm } from '../tools/calendar.ts';
import { zone } from '../tools/info.ts';
import { laptop } from '../tools/os/os.ts';
import { shareTools } from '../tools/shared.ts';

type Tools = { quiet(): boolean; gated<T>(a: Pick<GateAction, 'tool' | 'preview'> & { args: unknown; url?: string }, origin: 'proactive', signal: AbortSignal, fn: () => Promise<T>): Promise<T> };
export type Idea = { topic: string; sort: string; level: 'badge' | 'card' | 'spoken'; text: string };
/**
 * Small hints nobody asked for. Off until the owner turns them on. Plain code finds them, no model.
 * Each matter once, at most 3 a day and 1 an hour (an event about to start does not wait), never in quiet hours.
 */
export class Nudges {
  private ctx: ModuleContext; private t: Tools; private timer?: NodeJS.Timeout; private at = 0;
  constructor(ctx: ModuleContext, t: Tools) {
    this.ctx = ctx; this.t = t;
    ctx.http.route('GET /api/nudges', {}, () => ctx.db.prepare("select id, topic_key topic, level, text, status, created from nudges where status='shown' order by created desc limit 20").all());
    ctx.http.route('POST /api/nudges/:id', { body: z.object({ answer: z.enum(['seen', 'less', 'never']) }) }, (r) => { const n = ctx.db.prepare('select topic_key from nudges where id=?').pluck().get(r.params.id!) as string | undefined; if (!n) return { ok: false }; ctx.db.prepare('update nudges set status=? where id=?').run(r.body.answer, r.params.id!); const sort = n.split(':')[0]!; if (r.body.answer === 'never') this.mute(sort, 3650); else if (r.body.answer === 'less' && (ctx.db.prepare("select count(*) from nudges where status='less' and topic_key like ? and created>?").pluck().get(`${sort}:%`, Date.now() - 30 * 864e5) as number) >= 2) this.mute(sort, 30); return { ok: true }; });
  }
  private muted(): Record<string, number> { return JSON.parse(kv.get(this.ctx.db, 'nudges.muted') ?? '{}') as Record<string, number>; }
  private mute(sort: string, days: number): void { kv.set(this.ctx.db, 'nudges.muted', JSON.stringify({ ...this.muted(), [sort]: Date.now() + days * 864e5 })); }
  start(): void { const go = () => { void this.look().catch((e: unknown) => this.ctx.log.warn('nudges', e)).finally(() => { if (this.timer) this.timer = setTimeout(go, 60_000).unref(); }); }; this.timer = setTimeout(go, 20_000).unref(); }
  close(): void { clearTimeout(this.timer); this.timer = undefined; }
  async look(): Promise<void> {
    const c = this.ctx; if (!c.settings.get().background.proactive || c.safety.state.halted || this.t.quiet()) return; const now = Date.now(), tz = zone(c), day = new Date(now).toLocaleDateString('en-CA', { timeZone: tz }), ideas: Idea[] = [], cals = shareTools.get(c).cals;
    if (cals.list().length) { const r = await this.t.gated({ tool: 'calendar_events', args: { next_minutes: 15 }, preview: 'Look at the next 15 minutes of your calendar' }, 'proactive', c.safety.signal, () => cals.events(now, now + 15 * 60_000, c.safety.signal)); for (const e of r.events) if (!e.allDay && e.start > now) ideas.push({ topic: `event:${e.start}:${e.title.slice(0, 60)}`, sort: 'event', level: 'spoken', text: `${e.title} starts at ${hhmm(e.start, tz)}${e.where ? `, ${e.where}` : ''}.` }); }
    if (now - this.at > 300_000) { this.at = now; const b = await laptop().battery().catch(() => undefined); if (b?.has && !b.plugged && b.percent! <= 15) ideas.push({ topic: `battery:${day}`, sort: 'battery', level: 'card', text: `Your battery is at ${b.percent}%. Plug the laptop in soon.` }); const d = await fs.promises.statfs(c.config.dataDir).catch(() => undefined); if (d && d.bavail / d.blocks < 0.05) ideas.push({ topic: `disk:${day.slice(0, 7)}`, sort: 'disk', level: 'card', text: `Your disk is almost full: ${Math.round((d.bavail * d.bsize) / 1073741824)} GB left.` }); }
    for (const i of ideas) this.offer(i, now);
  }
  offer(i: Idea, now = Date.now()): boolean {
    const c = this.ctx, since = (ms: number) => c.db.prepare("select count(*) from nudges where topic_key not like 'event:%' and created>?").pluck().get(now - ms) as number; if ((this.muted()[i.sort] ?? 0) > now) return false; if (i.sort !== 'event' && (since(864e5) >= 3 || since(3600e3) >= 1)) return false;
    const id = randomUUID(); if (c.db.prepare("insert or ignore into nudges values(?,?,?,?,'shown',?)").run(id, i.topic, i.level, i.text, now).changes !== 1) return false;
    c.bus.emit({ type: 'nudge', id, level: i.level, text: i.text, topic: i.topic }); if (i.level === 'spoken') { const v = c.settings.get().voice; if (v.enabled && v.speakReplies) c.services.tryGet('voice')?.say(i.text); if (laptop().can('notify') === true) void laptop().notify('Jarvis', i.text).catch(() => {}); } return true;
  }
}
