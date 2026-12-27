/**
 * Does the wishes of direct-words.ts with the tools Jarvis has, through the gate like every other step: a mail still shows itself whole and waits for the owner's yes, a reminder can be undone.
 * The answer is one short sentence. What is not sure enough here (an unknown person, nothing remembered) goes on to the thinking part.
 */
import { PARTLY } from './downloads.ts';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { type FastResult, type RunHandle, type ToolResult } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { direct, weatherSay, type Want } from './direct-words.ts';
import { zone } from '../tools/info.ts';

export type Told = Pick<Extract<FastResult, { handled: true }>, 'ok' | 'say' | 'why' | 'labels' | 'long'>;
type Ask = { text: string; conversationId: string; source: 'typed' | 'voice'; signal: AbortSignal };
/** What the next sentence may go on with: "and tomorrow?", "split it between four". */
type Last = { conversation: string; until: number; place?: string; value?: string; list?: string; files?: string[] };
const GOES_ON = 120_000, UNDO_FOR = 15 * 60_000, NO: Told = { ok: false, why: 'no', say: 'Okay, I did not do it.' };
const and = (l: string[]): string => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`), figureSay = (s: string): string => (Number.isFinite(+s) ? (+s).toLocaleString('en-US', { maximumFractionDigits: 2 }) : s);
const textOf = (r: ToolResult): string => r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'), why = (r: ToolResult): string => { const s = textOf(r).replace(/^It did not work: /, ''); return r.untrusted ? 'That did not work.' : s; };
/** "The owner's car is …" said to the owner himself. */
export const toOwner = (s: string): string => s.replace(/^In the owner's words: "(.+)"$/s, 'You told me: $1').replace(/^The owner's\b/, 'Your').replace(/\b[Tt]he owner's\b/g, 'your').replace(/^The owner is\b/, 'You are').replace(/\b[Tt]he owner is\b/g, 'you are').replace(/^The owner has\b/, 'You have').replace(/\b[Tt]he owner has\b/g, 'you have');
const stop = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`), low = (s: string): string => s.replace(/^(Your|You)\b/, (x) => x.toLowerCase());

/** A file that came this short a time ago is what "it" means after a download. */
const JUST = 180_000;
/** The answer of list_folder, newest first: the folder with its last slash, and the files in it. */
const listed = (t: string): { at: string; files: string[] } | undefined => { const i = t.indexOf('{"folder"'); if (i < 0) return undefined; const l = JSON.parse(t.slice(i, t.lastIndexOf('}') + 1)) as { folder: string; items: { name: string }[] }; return { at: l.folder + (l.folder.includes('\\') ? '\\' : '/'), files: l.items.map((x) => x.name).filter((n) => !n.endsWith('/')) }; };

export class Direct {
  private ctx: ModuleContext; private last: Last | undefined; private paper: () => boolean;
  /** paper: a text or a document is in front, so "undo that" is meant for it */
  constructor(ctx: ModuleContext, paper: () => boolean) { this.ctx = ctx; this.paper = paper; }
  async heard(o: Ask): Promise<Told | undefined> {
    const w = direct(o.text); if (!w) return undefined; if ((w.do === 'moveIt' || w.do === 'renameIt') && !this.prior(o)?.files) await this.arrived(o); if (!this.can(w, o)) return undefined;
    const run = this.ctx.runs.create({ origin: o.source === 'voice' ? 'voice' : 'owner', conversationId: o.conversationId, ownerText: o.text, title: o.text.slice(0, 80), signal: o.signal, maxToolCalls: 5 });
    try {
      const r = await this.act(w, run, o), l = run.labels, over = run.signal.aborted; run.finish(over ? 'stopped' : r.ok ? 'done' : 'failed', r.say); if (over) return { ok: false, why: 'stopped', say: 'Stopped.' };
      return { ...r, ...(l.untrusted || l.private ? { labels: l } : {}) }; // what stood in a file or on a news page stays words from outside, also in the chat after this
    } catch (e) { this.ctx.log.error('[direct]', e); run.finish('failed', 'That did not work.'); return { ok: false, say: 'That did not work.' }; }
  }
  /** "Rename it" with nothing named before: the one file that came into Downloads just now. Two at once, or one still on its way, is no guess. The question before the change shows its name. */
  private async arrived(o: Ask): Promise<void> {
    if (this.ctx.tools.usable('list_folder') !== true) return; const run = this.ctx.runs.create({ origin: o.source === 'voice' ? 'voice' : 'owner', conversationId: o.conversationId, ownerText: o.text, title: 'Look at the last download', signal: o.signal, maxToolCalls: 1 });
    try { const r = await run.exec({ callId: `direct-${randomUUID()}`, name: 'list_folder', input: { folder: 'Downloads', max: 5 } }); if (!r.ok) return; const l = listed(textOf(r)); if (!l) return; const now = Date.now(), fresh = l.files.filter((f) => { try { return now - fs.statSync(l.at + f).mtimeMs < JUST; } catch { return false; } }); if (fresh.length === 1 && !PARTLY.test(fresh[0]!)) this.keep(o, { files: [l.at + fresh[0]!] }); } finally { run.finish('done'); }
  }
  private prior(o: Ask): Last | undefined { return this.last?.conversation === o.conversationId && this.last.until > Date.now() ? this.last : undefined; }
  private keep(o: Ask, more: Omit<Last, 'conversation' | 'until'>): void { this.last = { conversation: o.conversationId, until: Date.now() + GOES_ON, ...more }; }
  /** Looks only, so a sentence that belongs to the thinking part goes on at once. */
  private can(w: Want, o: Ask): boolean {
    const s = this.ctx.services, tool = (n: string): boolean => this.ctx.tools.usable(n) === true, p = this.prior(o);
    switch (w.do) {
      case 'weather': return tool('weather') && (w.more ? !!p?.place : !!w.place || !!this.ctx.settings.get().owner.place);
      case 'remind': return tool('remind'); case 'timer': return tool('set_timer'); case 'add': return tool('save_note') && !!(w.list ?? p?.list); case 'note': return tool('save_note'); case 'list': return tool('find_notes');
      case 'remember': return tool('remember'); case 'recall': return tool('memory_search') && (!!w.sure || !!this.known(w.about));
      case 'sum': return tool('calculate') && (!w.more || p?.value !== undefined); case 'money': return tool('convert_currency'); case 'clock': return tool('world_time'); case 'now': return true; case 'laptop': return tool('system_status');
      case 'latest': return tool('list_folder') && (!w.open || tool('open_file')); case 'moveIt': case 'renameIt': return tool('move_file') && p?.files?.length === 1;
      case 'find': return tool('find_files'); case 'which': return !!p?.files?.[w.nth - 1] && (!w.only || p.files.length === 1); case 'news': return tool('news');
      case 'mail': return tool('mail_send') && !!s.tryGet('mail')?.accounts().length && !!s.tryGet('contacts')?.one(w.to)?.email; // whom he means has to be one saved person with an address
      case 'undo': return (!!w.sure || !this.paper()) && !!this.undoable(o.conversationId);
    }
  }
  /** The one memory that holds all these words. None or two: the thinking part looks. */
  private known(about: string[]): string | undefined { const l = (this.ctx.services.tryGet('memory')?.recall(about.join(' '), 12) ?? []).filter((m) => about.every((a) => m.text.toLowerCase().includes(a.length > 5 ? a.slice(0, -2) : a))); return l.length === 1 ? l[0]!.text : undefined; }
  /** The last thing Jarvis changed in this chat, when it is not long ago and can go back. */
  private undoable(conversation: string): string | undefined {
    const c = this.ctx.db.prepare("select t.id, t.undo, t.undone, t.ended from tool_calls t join runs r on r.id=t.run_id where r.conversation_id=? and t.state='done' and t.risk>0 order by t.started desc, t.rowid desc limit 1").get(conversation) as { id: string; undo: string | null; undone: number | null; ended: number } | undefined;
    return c?.undo && !c.undone && Date.now() - c.ended < UNDO_FOR ? c.id : undefined;
  }
  private async act(w: Want, run: RunHandle, o: Ask): Promise<Told> {
    const use = (name: string, input: unknown): Promise<ToolResult> => run.exec({ callId: `direct-${randomUUID()}`, name, input }), p = this.prior(o);
    const bad = (r: ToolResult): Told => (r.refused === 'owner' ? NO : r.refused === 'expired' ? { ok: false, why: 'no', say: 'Nobody answered my question, so I did not do it.' } : { ok: false, ...(r.refused === 'rule' ? { why: 'refused' as const } : {}), say: why(r) });
    switch (w.do) {
      case 'weather': { const place = w.place ?? (w.more ? p?.place : undefined), r = await use('weather', { ...(place ? { place } : {}), days: 3 }); if (!r.ok) return bad(r); this.keep(o, { place: place ?? this.ctx.settings.get().owner.place }); return { ok: true, say: weatherSay(textOf(r), w.day, w.rain) }; }
      case 'remind': { const r = await use('remind', { text: cap(w.text), when: w.when }); if (!r.ok) return bad(r); return { ok: true, say: `I will remind you ${spoken(/": (.+)\. Tell the owner/s.exec(textOf(r))?.[1] ?? w.when)}: ${stop(w.text)}` }; }
      case 'timer': { const r = await use('set_timer', { seconds: w.seconds, ...(w.label ? { label: w.label } : {}) }); return r.ok ? { ok: true, say: `Timer set for ${/set for (.+?), until/.exec(textOf(r))?.[1] ?? `${w.seconds} seconds`}.` } : bad(r); }
      case 'add': { const list = w.list ?? p!.list!, r = await use('save_note', { title: list, text: w.items.join('\n'), add: true }); if (!r.ok) return bad(r); this.keep(o, { list }); return { ok: true, say: `${and(w.items)} ${w.items.length > 1 ? 'are' : 'is'} on your ${list.toLowerCase()}.` }; }
      case 'list': { const r = await use('find_notes', { query: w.list, max: 20 }); if (!r.ok) return bad(r); const at = textOf(r).split(/^## /m).find((x) => x.toLowerCase().startsWith(`${w.list.toLowerCase()} (`)), items = at?.split('\n').slice(1).map((x) => x.trim()).filter(Boolean) ?? []; this.keep(o, { list: w.list }); return { ok: true, say: items.length ? `Your ${w.list.toLowerCase()}: ${and(items)}.` : `Your ${w.list.toLowerCase()} is empty.` }; }
      case 'note': { const r = await use('save_note', { title: w.text.length > 60 ? `${w.text.slice(0, 60).replace(/\s+\S*$/, '')}…` : w.text, text: w.text }); return r.ok ? { ok: true, say: 'I wrote it down in your notes.' } : /already a note/.test(textOf(r)) ? { ok: true, say: 'That is in your notes already.' } : bad(r); }
      case 'remember': { const r = await use('remember', { text: w.text, quote: w.quote }); return r.ok ? { ok: true, say: /^In the owner's words/.test(w.text) ? 'I will remember that.' : `I will remember that ${stop(low(toOwner(w.text)))}` } : bad(r); }
      case 'recall': { const known = this.known(w.about); await use('memory_search', { query: w.about.join(' ') }); return { ok: true, say: known ? stop(toOwner(known)) : 'You did not tell me anything about that yet.' }; }
      case 'sum': { const expression = w.more ? `${p!.value}${w.expression}` : w.expression, r = await use('calculate', { expression }); if (!r.ok) return bad(r); const v = textOf(r).split(' = ').at(-1)!; this.keep(o, { value: v }); return { ok: true, say: w.more ? `That is ${figureSay(v)} each.` : `${expression.replace(/\d+(?:\.\d+)?/g, figureSay).replace(/ %/g, '%')} is ${figureSay(v)}.` }; }
      case 'money': { const r = await use('convert_currency', { amount: w.amount, from: w.from, to: w.to }); if (!r.ok) return bad(r); const m = /= ([\d.,]+) [A-Z]{3}/.exec(textOf(r)); if (m) this.keep(o, { value: m[1]!.replace(/,/g, '') }); return { ok: true, say: m ? `${figureSay(String(w.amount))} ${named(w.from, w.amount)} is ${m[1]} ${named(w.to, 2)} today.` : textOf(r) }; }
      case 'now': return { ok: true, say: w.what === 'time' ? `It is ${new Date().toLocaleTimeString('en-GB', { timeZone: zone(this.ctx), hour: '2-digit', minute: '2-digit' })}.` : `Today is ${new Date().toLocaleDateString('en-GB', { timeZone: zone(this.ctx), weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.` };
      case 'clock': { const r = await use('world_time', { place: w.place }); if (!r.ok) return bad(r); const m = /^(.+?): (.+?),? (?:at )?(\d\d:\d\d) \((.+)\)$/s.exec(textOf(r)); return { ok: true, say: m ? `It is ${m[3]} in ${m[1]!.split(',')[0]}, ${m[2]!.replace(/,/g, '')}: ${m[4]}.` : textOf(r) }; }
      case 'laptop': { const r = await use('system_status', {}); if (!r.ok) return bad(r); return { ok: true, say: laptopSay(JSON.parse(textOf(r)) as Status, w.what) }; }
      case 'find': {
        const r = await use('find_files', { name: w.name, max: 20 }); if (!r.ok) return bad(r); const t = textOf(r), at = t.indexOf('{"files"'), hits = at < 0 ? [] : (JSON.parse(t.slice(at, t.lastIndexOf('}') + 1)) as { files: { path: string }[] }).files.map((f) => f.path);
        if (!hits.length) return { ok: false, say: `I found no file called "${w.name}" in your folders.` }; this.keep(o, { files: hits.slice(0, 3) }); const name = (f: string): string => f.split(/[\\/]/).pop()!;
        if (hits.length > 1) return { ok: !w.open, ...(w.open ? { why: 'unclear' as const } : {}), say: `I found ${hits.length} that fit: ${and(hits.slice(0, 3).map(name))}${hits.length > 3 ? ', and more' : ''}.${w.open ? ' Which one shall I open?' : ''}` };
        return w.open ? this.open(hits[0]!, use, bad) : { ok: true, say: `${name(hits[0]!)} is in ${path.basename(path.dirname(hits[0]!.replaceAll('\\', '/')))}.` };
      }
      case 'latest': {
        const r = await use('list_folder', { folder: 'Downloads', max: 20 }); if (!r.ok) return bad(r); const l = listed(textOf(r)), files = l?.files ?? [];
        const file = files.find((n) => !PARTLY.test(n)); if (files[0] && PARTLY.test(files[0])) return { ok: false, say: 'The last download is not finished yet.' }; if (!file) return { ok: false, say: 'There is no file in your Downloads folder.' };
        const full = l!.at + file; this.keep(o, { files: [full] }); return w.open ? this.open(full, use, bad) : { ok: true, say: `The last download is ${file}.` };
      }
      case 'moveIt': case 'renameIt': {
        const from = p!.files![0]!, name = from.split(/[\\/]/).pop()!, dir = from.slice(0, -name.length), ext = /\.[^.]+$/.exec(name)?.[0] ?? '', sep = dir.at(-1)!;
        const to = w.do === 'moveIt' ? `${w.to}${sep}${name}` : dir + w.name + (ext && !w.name.toLowerCase().endsWith(ext.toLowerCase()) ? ext : ''), r = await use('move_file', { from, to }); if (!r.ok) return bad(r); // the kind of file stays: a picture renamed to something.exe would be another thing
        const now = /^Moved to (.+)$/m.exec(textOf(r))?.[1] ?? to; this.keep(o, { files: [now] }); return { ok: true, say: w.do === 'moveIt' ? `It is in ${w.to} now.` : `It is called ${now.split(/[\\/]/).pop()} now.` };
      }
      case 'which': return this.open(p!.files![w.nth - 1]!, use, bad);
      case 'news': { const r = await use('news', { ...(w.topic ? { topic: w.topic } : {}), count: 5 }); if (!r.ok) return bad(r); const l = [...textOf(r).matchAll(/^\d+\. (.+?)(?: \(([^()]+)\))?(?:, \d{4}-\d\d-\d\d \d\d:\d\d UTC)?$/gm)].slice(0, 3); return l.length ? { ok: true, say: `${w.topic ? `News about ${w.topic}` : 'The headlines'}: ${l.map((m) => stop(m[1]!)).join(' ')}` } : { ok: false, say: 'I found no news.' }; }
      case 'mail': { const to = this.ctx.services.get('contacts').one(w.to)!, r = await use('mail_send', { to: [to.email!], subject: w.subject ?? subject(w.text), text: stop(w.text) }); return { ...(r.ok ? { ok: true, say: `Sent to ${to.name}.` } : r.refused === 'owner' ? { ...NO, say: 'Okay, I did not send it.' } : bad(r)), long: true }; }
      case 'undo': { const r = await this.ctx.runs.undo(this.undoable(o.conversationId)!); return r.ok ? { ok: true, say: 'Undone. It is as it was before.' } : { ok: false, say: r.why ?? 'This cannot be undone.' }; }
    }
  }
  private async open(file: string, use: (name: string, input: unknown) => Promise<ToolResult>, bad: (r: ToolResult) => Told): Promise<Told> { const r = await use('open_file', { path: file }); return r.ok ? { ok: true, say: `I opened ${file.split(/[\\/]/).pop()}.` } : bad(r); }
}
/** "20 seconds from now, at 09:00" and "tomorrow, Monday 28 December, 09:00" as one says them. */
export const spoken = (t: string): string => t.replace(/^(\d+ (?:seconds|minutes)) from now/, 'in $1').replace(/^in 1 minutes/, 'in 1 minute').replace(/, (\d\d:\d\d)$/, ', at $1');
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** The first words of the letter. The question shows it, so he sees what stands there. */
const subject = (t: string): string => { const s = t.split(/[.!?\n]/)[0]!.trim(); return s.length > 60 ? `${s.slice(0, 57).replace(/\s+\S*$/, '')}…` : s; };
const MONEY: Record<string, [string, string]> = { USD: ['US dollar', 'US dollars'], INR: ['rupee', 'rupees'], EUR: ['euro', 'euros'], GBP: ['pound', 'pounds'], JPY: ['yen', 'yen'], AED: ['dirham', 'dirhams'], CNY: ['yuan', 'yuan'] }, named = (c: string, n: number): string => MONEY[c]?.[n === 1 ? 0 : 1] ?? c;
type Status = { cpu?: string; memory?: string; disks?: string[]; battery?: string; busiest?: string[]; most_memory?: string[] };
export function laptopSay(s: Status, what: 'memory' | 'busy' | 'battery' | 'disk'): string {
  const top = (l: string[] | undefined, re: RegExp): string => and((l ?? []).slice(0, 3).map((x) => { const m = re.exec(x); return m ? `${m[1]!.replace(/\.exe$/i, '')} with ${m[2]}` : x; }));
  if (what === 'battery') return s.battery && s.battery !== 'none' ? `The battery is at ${s.battery}.` : 'This computer has no battery.'; if (what === 'disk') return s.disks?.length ? `${and(s.disks.slice(0, 3))}.` : 'I cannot read the disks.';
  if (what === 'memory') return s.most_memory?.length ? `Most memory goes to ${top(s.most_memory, /^(.+): (.+)$/)}.${s.memory ? ` In all, ${s.memory}.` : ''}` : 'I cannot read the memory.';
  return s.cpu ? `The processor is at ${s.cpu}${s.memory ? `, the memory at ${s.memory}` : ''}. Busiest: ${top(s.busiest, /^(.+): (\d+% CPU)/)}.` : 'I cannot read how busy it is.';
}
