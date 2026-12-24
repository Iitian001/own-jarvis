import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { dayStart, when, type Calendars } from './calendar.ts';
import { news, weather, weatherText, zone } from './info.ts';
import { laptop } from './os/os.ts';

/** The morning briefing is put together by code, so it needs no model and costs nothing. */
export async function makeBriefing(ctx: ModuleContext, cals: Calendars, signal: AbortSignal): Promise<{ title: string; spoken: string; text: string; outside: boolean; private: boolean }> {
  const tz = zone(ctx), now = Date.now(), o = ctx.settings.get().owner, from = dayStart(tz), to = dayStart(tz, 1), h = Number(new Date(now).toLocaleString('en-GB', { timeZone: tz, hour: '2-digit' }));
  const maybe = async <T>(p: Promise<T>): Promise<T | undefined> => p.catch(() => undefined);
  const [w, ev, nw, bat, mail] = await Promise.all([o.place ? maybe(weather(ctx, undefined, 1, signal)) : undefined, cals.list().length ? maybe(cals.events(Math.max(from, now - 3600e3), to, signal)) : undefined, maybe(news(ctx, undefined, 5, signal)), maybe(laptop().battery()), maybe(ctx.services.tryGet('mail')?.brief(signal) ?? Promise.resolve(undefined))]);
  const jobs = (ctx.services.tryGet('schedule')?.list() ?? []).filter((j) => j.kind === 'remind' && j.enabled && j.nextAt && j.nextAt >= now && j.nextAt < to && !j.tools?.length).sort((a, b) => a.nextAt! - b.nextAt!);
  const hi = `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}${o.name ? `, ${o.name}` : ''}.`, date = new Date(now).toLocaleDateString('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }), unit = w?.units === 'imperial' ? 'degrees Fahrenheit' : 'degrees';
  const parts = [`${hi} It is ${date}.`]; const say = [...parts];
  if (w) { const d = w.days[0]; parts.push(`Weather\n${weatherText(w)}`); say.push(`In ${w.place.split(',')[0]} it is ${w.now.temp} ${unit} and ${w.now.sky}${d ? `, up to ${d.max} today` : ''}${d?.rain && d.rain >= 40 ? `, with a ${d.rain} percent chance of rain` : ''}.`); }
  if (ev) { parts.push(`Calendar\n${ev.events.length ? ev.events.map((e) => `${when(e, tz, false)} ${e.title}${e.where ? ` @ ${e.where}` : ''}`).join('\n') : ev.problems.length ? 'I could not read your calendar.' : 'Nothing today.'}`); say.push(ev.events.length ? `You have ${ev.events.length} ${ev.events.length === 1 ? 'event' : 'events'} today. ${ev.events.find((e) => !e.allDay) ? `Next: ${ev.events.find((e) => !e.allDay)!.title} at ${when(ev.events.find((e) => !e.allDay)!, tz, false).slice(0, 5)}.` : ''}` : ev.problems.length ? '' : 'Your calendar is empty today.'); }
  if (mail) { const n = mail.count, bad = mail.problems.length; parts.push(`Mail\n${n ? `${n} new important ${n === 1 ? 'mail' : 'mails'}\n${mail.lines.map((l) => `- ${l}`).join('\n')}${n > mail.lines.length ? `\n- and ${n - mail.lines.length} more` : ''}` : bad ? 'I could not read your mail.' : 'No new important mail.'}${n && bad ? '\nNot all accounts could be read.' : ''}`); say.push(n ? `You have ${n} new important ${n === 1 ? 'mail' : 'mails'}.` : ''); }
  if (jobs.length) { parts.push(`Reminders\n${jobs.map((j) => `${new Date(j.nextAt!).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' })} ${j.title}`).join('\n')}`); say.push(`${jobs.length} ${jobs.length === 1 ? 'reminder' : 'reminders'} for today.`); }
  if (nw?.length) { parts.push(`News\n${nw.map((n) => `- ${n.title}${n.source ? ` (${n.source})` : ''}`).join('\n')}`); say.push(`Top story: ${nw[0]!.title}.`); }
  if (bat?.has && !bat.plugged && (bat.percent ?? 100) < 30) { parts.push(`Battery: ${bat.percent}%, not charging.`); say.push(`Your battery is at ${bat.percent} percent.`); }
  if (parts.length === 1) parts.push('I have no weather, calendar or news to show. Save your town in Settings to get the weather.');
  return { title: `Briefing, ${date}`, spoken: say.filter(Boolean).join(' '), text: parts.join('\n\n'), outside: !!(ev?.events.length || nw?.length || mail?.count), private: !!(ev || mail || jobs.length) };
}
export function briefingTool(ctx: ModuleContext, cals: Calendars): void {
  ctx.tools.register(defineTool({
    name: 'morning_briefing', title: 'Briefing', risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 45_000, description: 'Today at a glance: weather, calendar, reminders and top news. To get it every morning, use the remind tool with briefing set to true.',
    input: z.object({}), preview: () => 'Put together your briefing', run: async (_a, c) => { const b = await makeBriefing(ctx, cals, c.signal); c.card({ kind: 'text', title: b.title, text: b.text }); return b.text; },
  }));
}
