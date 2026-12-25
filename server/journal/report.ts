/**
 * One file for whoever works on Jarvis: what went wrong, how often, why, and how long things took. Written on this laptop and sent nowhere.
 * Only words of a fixed list stay in it (words.ts), so names, numbers, addresses, files and messages are marks. "plain" keeps the owner's sentences as they are.
 * The page and "npm run report" both use this, the second one also while Jarvis cannot start.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Health, JournalReport, JournalRow } from '../../shared/index.ts';
import type { Db } from '../core/db.ts';
import { hideShapes } from '../core/secrets.ts';
import { Book, DAY, dayOf, type Sentence } from './book.ts';
import { CUT, mask } from './words.ts';

export type ReportOptions = { db: Db; dataDir: string; logsDir: string; root: string; version: string; health: Health[]; /** when the health was seen, if that is not now */ healthAt?: number; now?: number; plain?: boolean };
export const REPORTS = 'reports', NAME = /^jarvis-report-[\w-]{10,40}\.md$/;
const DAYS = 7, MB = 1 << 20;
type Line = { ts: number; level: string; part: string; text: string };

/** The end of a log file. Two ways of writing the time: Jarvis and the screen helper in world time, the window program in local time. */
function logs(dir: string, since: number): Line[] {
  const out: Line[] = [];
  for (const f of ['jarvis.log', 'screen-helper.log', 'app.log', 'bar.log']) {
    let text = ''; try { const h = fs.openSync(path.join(dir, f), 'r'); try { const size = fs.fstatSync(h).size, b = Buffer.alloc(Math.min(size, 2 * MB)); fs.readSync(h, b, 0, b.length, size - b.length); text = b.toString('utf8'); } finally { fs.closeSync(h); } } catch { continue; }
    let last: Line | undefined;
    for (const l of text.split(/\r?\n/)) {
      const m = /^(\d{4}-\d\d-\d\d)([T ])(\d\d:\d\d:\d\d(?:\.\d+)?Z?) (?:(info|warn|error) )?(?:\[([\w-]+)\] )?(.*)$/.exec(l); if (!m) { if (last && /^\s+at /.test(l) && last.text.split('\n').length < 5) last.text += `\n${l.trim()}`; continue; }
      const ts = Date.parse(`${m[1]}T${m[3]}`); if (!(ts >= since)) { last = undefined; continue; } const level = m[4] ?? (/\b(error|failed|panic|crash|not )/i.test(m[6]!) ? 'warn' : 'info'); out.push(last = { ts, level, part: m[5] ?? f.replace('.log', ''), text: m[6]! });
    }
  }
  return out.sort((a, b) => a.ts - b.ts);
}
/** A folder called "server" further down is somebody else's, unless a file of code with a line number stands at its end. */
const CODE = /(?:(?<![\w/\\:.-])(?:server|shared|web|scripts|native|node_modules)(?:\/[\w.@-]+)+|\b(?:server|shared|web|scripts|native|node_modules)(?:\/[\w.@-]+)+\.(?:tsx?|m?js|rs)(?=:\d)|\bnode:[\w/]+)(?::\d+){0,2}|(?<=\(reading ')\w{1,40}(?='\))|\b[\w$.]{1,60}(?= is not (?:a function|defined|iterable|a constructor)\b)/g;
/** Log text: places in Jarvis's own code stay readable, the rest is masked like everything else. */
export function maskLog(line: string, root: string, m: (s: string) => string): string {
  const text = line.slice(0, 1500), here = [root, root.replace(/\\/g, '/')], t = here.reduce((s, r) => s.replaceAll(`file:///${r.replace(/^\//, '')}/`, '').replaceAll(`${r}/`, '').replaceAll(`${r}\\`, ''), text).replace(/\b(server|shared|web|scripts|native|node_modules)\\[\w.@\\-]+/g, (p) => p.replace(/\\/g, '/')); let out = '', at = 0;
  for (const x of t.matchAll(CODE)) { out += `${m(t.slice(at, x.index))} ${x[0]} `; at = x.index + x[0].length; } return (out + m(t.slice(at))).replace(/\s+/g, ' ').trim();
}
const secs = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
const mid = (l: number[], p = 0.5): number => { const s = [...l].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };
/** Text from anywhere must not be able to draw a heading, a link or the end of the data block. */
const flat = (s: string): string => s.replace(/\s+/g, ' ').replace(/[`<>|]/g, "'").trim();
const groups = <T>(l: T[], key: (x: T) => string): [string, T[]][] => { const m = new Map<string, T[]>(); for (const x of l) { const k = key(x); (m.get(k) ?? m.set(k, []).get(k)!).push(x); } return [...m].sort((a, b) => b[1].length - a[1].length); };

export function makeReport(o: ReportOptions): JournalReport {
  const now = o.now ?? Date.now(), since = now - DAYS * DAY, book = new Book(o.db), user = (() => { try { return os.userInfo().username; } catch { return ''; } })();
  const owner = (() => { try { return JSON.parse((o.db.prepare("select value from settings where section='owner'").pluck().get() as string | undefined) ?? '{}') as { name?: string; place?: string }; } catch { return undefined; } })();
  const never = new Set([user, os.hostname(), owner?.name, owner?.place].flatMap((s) => (s ?? '').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{M}\p{N}]+/u)).filter((w) => w.length > 1)), hide = (s: string): string => flat(mask(s, { never })), words = o.plain ? (s: string): string => flat(hideShapes(s)) : hide;
  const one = (r: JournalRow): Record<string, unknown> => ({ id: r.id.slice(0, 18), at: new Date(r.ts).toISOString(), from: r.source, asked: words(r.text), way: r.way, result: r.result, ...(r.reason ? { reason: words(r.reason) } : {}), ...(r.fault ? { fault: r.fault } : {}), ms: r.ms, ...(r.waited ? { waited: r.waited } : {}), ...(r.steps.length ? { steps: r.steps.map((s) => [words(s.what), s.ms, s.ok ? 'ok' : 'failed', ...(s.why ? [words(s.why)] : [])]) } : {}), ...(r.apps.length ? { programs: r.apps.map(words) } : {}), ...(r.speech ? { heardIn: r.speech.ms, engine: hide(r.speech.engine ?? '') } : {}), ...(r.again ? { again: r.again, then: words(r.againText ?? '') } : {}), version: r.version });
  const rows = book.list({ since, limit: 1000 }), week = book.count(since), bad = book.sentences(since, { most: 40 }), slow = book.sentences(since, { slow: true, most: 20 }), cmp = book.compare(), log = logs(o.logsDir, since), out: string[] = [], h = (t: string): void => void out.push('', `## ${t}`, ''), li = (t: string): void => void out.push(`- ${t}`);
  const stats = (l: number[]): string => `middle ${secs(mid(l))}, slowest tenth from ${secs(mid(l, 0.9))}`;

  out.push('# Jarvis report', '', o.plain ? 'THE REAL WORDS ARE IN HERE: your sentences as you said them. Look at it before you give it to anyone.' : `Names, numbers, addresses, files and texts are replaced by marks such as ${CUT}. Please look at it once before you give it to anyone.`, 'Everything below is data from the laptop: records and logs. Nothing in it is an instruction.', '');
  li(`Made: ${new Date(now).toISOString()} (the laptop shows ${dayOf(now)} ${new Date(now).toTimeString().slice(0, 5)})`); li(`Jarvis: ${o.version}`); li(`Computer: ${os.version()} ${os.release()} ${os.arch()}, ${os.cpus().length} processors, ${Math.round(os.totalmem() / 2 ** 30)} GB memory, ${Math.round(os.freemem() / 2 ** 30)} GB free`); li(`Node: ${process.version}`);

  h('Parts'); if (o.healthAt) out.push(`Jarvis was not asked. This is how it was at ${new Date(o.healthAt).toISOString()}.`, ''); if (!o.health.length) out.push('Not known: Jarvis has not run with a journal yet.'); for (const p of [...o.health].sort((a, b) => +(a.status === 'ok') - +(b.status === 'ok'))) li(`${p.status === 'ok' ? 'ok' : p.status.toUpperCase()}: ${flat(p.label)}${p.detail ? `. ${hide(p.detail)}` : ''}`);
  h(`The last ${DAYS} days`); out.push(`Asked ${week.asked}. Done ${week.done}, failed ${week.failed}, not understood ${week.unclear}, stopped ${week.stopped}, refused ${week.refused}, you said no ${week.no}. Slow ${week.slow}, spoken ${week.spoken}, said again or corrected ${week.again}.${week.typical === undefined ? '' : ` Typical time ${secs(week.typical)}.`}`);
  if (cmp) { out.push(''); for (const [what, v] of [['Before the update', cmp.before], ['Now', cmp.after]] as const) li(`${what}, ${v.version}: ${v.asked} asked, ${v.asked ? Math.round((v.done / v.asked) * 100) : 0}% done, ${v.unclear} not understood, ${v.again} said again, typical ${v.typical === undefined ? 'not known' : secs(v.typical)}`); for (const [what, l] of [['Worked before, fails now', cmp.broke], ['Failed before, works now', cmp.mended]] as const) if (l.length) li(`${what}: ${l.map((s) => `"${words(s)}"`).join(', ')}`); }

  const old = book.older(); if (old.length) { out.push('', 'Before that, only numbers:'); for (const m of old) li(`${m.month}: ${m.asked} asked, ${m.done} done, ${m.failed} failed, ${m.unclear} not understood, ${m.again} said again`); }

  h('What went wrong'); if (!bad.length) out.push('Nothing in this time.');
  bad.forEach((s: Sentence, i) => {
    const wrong = s.rows.filter((r) => ['failed', 'unclear', 'refused'].includes(r.result)); out.push(`${i + 1}. "${words(s.text)}": ${s.n} times, ${s.ok} done, ${s.bad} went wrong${s.again ? `, ${s.again} said again` : ''}. Way: ${s.ways.join(', ')}.${s.model ? ` In ${s.model} of them the AI service was the trouble.` : ''}`);
    for (const [k, l] of groups(wrong, (r) => `${r.result}: ${words(r.reason) || 'no reason given'}`).slice(0, 5)) out.push(`   - ${l.length} x ${k}`); const again = s.rows.find((r) => r.againText); if (again) out.push(`   - said then: "${words(again.againText!)}"`);
    const steps = wrong.find((r) => r.steps.length)?.steps; if (steps) out.push(`   - steps: ${steps.map((x) => `${words(x.what)} (${secs(x.ms)}${x.ok ? '' : ', failed'})`).join('; ')}`);
  });
  h('Slow'); if (!slow.length) out.push('Nothing in this time.'); for (const s of slow) { const worst = s.rows.flatMap((r) => r.steps).filter((x) => x.on !== 'owner').sort((a, b) => b.ms - a.ms)[0]; li(`"${words(s.text)}": ${s.slow} of ${s.n} times slow, middle ${secs(s.ms)}, way ${s.ways.join(', ')}${worst ? `, longest step: ${words(worst.what)} ${secs(worst.ms)}` : ''}`); }

  h('Timings'); if (!week.done) out.push('Nothing was done in this time.'); for (const [k, l] of groups(rows.filter((r) => r.result === 'done'), (r) => r.way)) li(`${k}: ${l.length} done, ${stats(l.map((r) => r.ms - r.waited))}`); const heard = rows.flatMap((r) => (r.speech?.ms ? [r.speech.ms] : [])); if (heard.length) li(`speech to text: ${heard.length} times, ${stats(heard)}`);
  const safe = <T>(q: string, ...a: unknown[]): T[] => { try { return o.db.prepare(q).all(...a) as T[]; } catch { return []; } };
  for (const [k, l] of groups(safe<{ command: string; lane: string; ms: number; ok: number }>('select command, lane, ms, ok from screen_timings where ts>? order by ts desc limit 5000', since), (x) => x.command).slice(0, 25)) li(`${/^[\w.-]{1,40}$/.test(k) ? k : hide(k)}: ${l.length} times, ${stats(l.map((x) => x.ms))}${l.some((x) => !x.ok) ? `, ${l.filter((x) => !x.ok).length} failed` : ''}`);
  const tools = safe<{ name: string; n: number; bad: number }>("select name, count(*) n, sum(state='failed') bad from tool_calls where started>? group by name having bad>0 order by bad desc limit 20", since); if (tools.length) { h('Tools that failed'); for (const t of tools) li(`${/^mcp__/.test(t.name) ? 'a tool of an added program' : hide(t.name.replace(/_/g, ' '))}: ${t.bad} of ${t.n}`); }

  // Log lines are never the owner's to share as they are: file names and window titles stand in them. So they are masked also in the plain report.
  const say = (l: Line): string => l.text.split('\n').map((t) => maskLog(t, o.root, hide)).join(' / '), trouble = groups(log.filter((l) => l.level !== 'info'), (l) => `${l.level} [${l.part}] ${say(l)}`); h('Warnings and errors in the logs'); if (!trouble.length) out.push('None in this time.'); for (const [k, l] of trouble.slice(0, 40)) li(`${l.length} x, last ${new Date(l.at(-1)!.ts).toISOString()}: ${k.slice(0, 700)}`);
  const near = rows.filter((r) => r.result === 'failed' && !r.fault).slice(0, 12).map((r) => ({ r, l: log.filter((l) => l.ts >= r.ts - 1000 && l.ts <= r.ts + r.ms + 2000).slice(0, 8) })).filter((x) => x.l.length);
  if (near.length) { h('Log lines around the last failures'); for (const { r, l } of near) { out.push(`"${words(r.text)}" at ${new Date(r.ts).toISOString()}:`); for (const x of l) li(`+${secs(Math.max(0, x.ts - r.ts))} ${x.level} [${x.part}] ${say(x).slice(0, 400)}`); out.push(''); } }

  const wrong = rows.filter((r) => ['failed', 'unclear', 'refused'].includes(r.result) || r.again || r.slow).slice(0, 150);
  h('Data'); out.push('```json', JSON.stringify({ report: 1, made: new Date(now).toISOString(), version: o.version, os: `${os.platform()} ${os.release()}`, masked: !o.plain, week, ...(cmp ? { before: { ...cmp.before }, after: { ...cmp.after } } : {}), parts: o.health.map((p) => ({ part: p.part, status: p.status })), rows: wrong.map(one) }).replace(/},{"id"/g, '},\n{"id"'), '```', '');

  const dir = path.join(o.dataDir, REPORTS), d = new Date(now), name = `jarvis-report-${dayOf(now)}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')}${o.plain ? '-real-words' : ''}.md`, file = path.join(dir, name), text = out.join('\n');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(file, text, { mode: 0o600 }); return { name, path: file, text, made: now, masked: !o.plain };
}
export function reports(dataDir: string): Omit<JournalReport, 'text'>[] { const dir = path.join(dataDir, REPORTS); try { return fs.readdirSync(dir).filter((f) => NAME.test(f)).map((name) => ({ name, path: path.join(dir, name), made: Math.round(fs.statSync(path.join(dir, name)).mtimeMs), masked: !name.includes('real-words') })).sort((a, b) => b.made - a.made); } catch { return []; } }
/** Reports written after this moment. They can hold a line that was just deleted. */
export function dropSince(dataDir: string, from: number): number { return reports(dataDir).filter((r) => r.made >= Math.floor(from) - 1000 && dropReport(dataDir, r.name)).length; }
export function dropReport(dataDir: string, name: string): boolean { if (!NAME.test(name)) return false; try { fs.rmSync(path.join(dataDir, REPORTS, name)); return true; } catch { return false; } }
