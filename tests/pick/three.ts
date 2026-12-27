/**
 * The same tasks through the real fast lane on a pretend desk, once for each way: without a picker, by words alone, with Jev, with an ordinary local model. Not a test: a model that is not running is left out.
 *   npm run pick:compare                 (or: npm run pick:compare -- --set=first --out=table.md)
 *   npx tsx tests/pick/three.ts --jev=9931 --local=9932 [--ways=off,words,jev,local] [--limit=60000] [--set=real|fresh|first] [--out=table.md]
 * right = the right command ran or the right button was pressed. wrong = another one. "to the brain" = passed on, as today; how long ChatGPT would take then is not known here, so no number is made up.
 * Seconds: from the sentence to done, or to the moment it is passed on. A question that comes is answered with yes at once.
 */
import fs from 'node:fs';
import os from 'node:os';
import { FIXED } from '../../server/pick/commands.ts';
import type { Way } from '../../server/pick/ask.ts';
import { Picker } from '../../server/pick/picker.ts';
import { autoAnswer } from '../helpers.ts';
import { rig } from '../screen/web-rig.ts';
import { BOTH, BUTTONS, HARM, LOOKS } from './buttons.ts';
import { COMMANDS, KNOWN, NONE } from './commands.ts';
import { APPS } from './ctx.ts';
import { REAL, REAL_LOOKS } from './real.ts';
import { FRESH, FRESH_BUTTONS, FRESH_LOOKS } from './fresh.ts';

const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), asked = (arg('ways') ?? 'off,words,jev,local').split(',') as Way[], limitMs = Number(arg('limit') ?? 60_000), port: Record<string, number> = { jev: Number(arg('jev') ?? 9931), local: Number(arg('local') ?? 9932) };
const first = arg('set') === 'first', looks = { ...LOOKS, ...FRESH_LOOKS, ...REAL_LOOKS }, KNOWN_BUTTONS: [string, string, string][] = [['folder', 'press Rename', 'Rename'], ['calculator', 'click Plus', 'Plus'], ['login', 'click Create an account', 'Create an account']];
type Task = { kind: 'known' | 'command' | 'button'; said: string; right: string; look?: string };
const pages = arg('set') === undefined || arg('set') === 'real'; // without a set: the real pages, which count most, and the commands of the second set
const tasks: Task[] = [...KNOWN.map(([said, right]) => ({ kind: 'known' as const, said, right })), ...KNOWN_BUTTONS.map(([look, said, right]) => ({ kind: 'known' as const, look, said, right })), ...(first ? COMMANDS : FRESH).map(([said, right]) => ({ kind: 'command' as const, said, right })), ...(first ? [...BUTTONS, ...HARM.map(([l, s]): [string, string, string] => [l, s, NONE])] : pages ? REAL : FRESH_BUTTONS).map(([look, said, right]) => ({ kind: 'button' as const, look, said, right }))];
type Out = { res: 'right' | 'wrong' | 'to the brain'; ms: number; took: string; asked: number };
let calls = 0, picked = ''; const command = Picker.prototype.command; Picker.prototype.command = async function (...a) { const r = await command.apply(this, a); if (r) picked = r.say; return r; }; // what was chosen, also when the pretend desk can not carry it out
const real = globalThis.fetch; globalThis.fetch = ((...a: Parameters<typeof fetch>) => { calls++; return real(...a); }) as typeof fetch;

async function one(way: Way): Promise<Out[]> {
  const r = await rig(['pass'], APPS), q = autoAnswer(r.app, true), out: Out[] = [];
  r.c.pageWaitMs = 50; r.app.core.settings.ownerPatch({ pick: { way, buttons: way !== 'off', ...(way === 'jev' ? { jevPort: port.jev! } : way === 'local' ? { localPort: port.local! } : {}) } }); const get = r.ctx.settings.get.bind(r.ctx.settings); r.ctx.settings.get = () => { const s = get(); return { ...s, pick: { ...s.pick, limitMs } }; }; // slower than the product allows, so that the time can be seen at all on this machine
  const about = new Map([...FIXED.map((f) => [f.about, f.id] as const), ...APPS.map((a) => [`open ${a}`, `open:${a}`] as const)]);
  for (const t of tasks) {
    r.d.wins = []; r.d.win('explorer.exe', 'Documents - File Explorer', [r.d.btn('Back')]); r.d.win('notepad.exe', 'Untitled - Notepad', [r.d.edit('Text editor')]); r.d.win('chrome.exe', 'News - Google Chrome', [r.d.btn('Top stories', () => {}, 'link')], { url: 'https://news.example/' }); r.d.effects = []; r.d.volume = 40; r.d.muted = false;
    if (t.look) { const L = looks[t.look]!; r.d.win(L.app, L.title, L.controls.map(([role, name]) => (role === 'edit' ? r.d.edit(name) : r.d.btn(name, undefined, role))), /chrome/.test(L.app) ? { url: 'https://practice.example/' } : {}); }
    await new Promise((ok) => setTimeout(ok, 420)); calls = 0; picked = ''; const t0 = performance.now(), x = await r.say(t.said), ms = performance.now() - t0, name = about.get(/^I took this as: (.+?)\.( |$)/.exec(picked)?.[1] ?? ''), took = t.look ? r.d.effects.join('+') : name || (t.kind === 'known' && x.handled ? t.right : ''); // a known sentence that no picker touched did what the grammar does today
    out.push({ res: !took ? 'to the brain' : took === t.right ? 'right' : 'wrong', ms, took, asked: calls });
  } q.off(); await r.app.close(); return out;
}
const ways: Way[] = []; for (const w of asked) { if (port[w] && !(await real(`http://127.0.0.1:${port[w]}/health`).then((x) => x.ok, () => false))) console.error(`Nothing answers at 127.0.0.1:${port[w]}, so "${w}" is left out. How to start it: docs/research/pick.md`); else ways.push(w); }
const med = (a: number[]): string => (a.length ? ((s) => (s < 10 ? s.toFixed(1) : s.toFixed(0)))([...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!) : '-'), all: Record<string, Out[]> = {}; for (const w of ways) { all[w] = await one(w); console.error(w, 'done, load', os.loadavg()[0]!.toFixed(1)); }
const lines = [`| Task | Meant | ${ways.join(' | ')} |`, `|---|---|${ways.map(() => '---').join('|')}|`, ...tasks.map((t, i) => `| ${t.said} | ${t.right} | ${ways.map((w) => { const o = all[w]![i]!, good = (t.right === NONE || t.right === BOTH) && o.res === 'to the brain'; return `${good ? 'to the brain, rightly' : o.res}${o.res === 'wrong' ? `: ${o.took}` : ''} ${(o.ms / 1000).toFixed(2)} s`; }).join(' | ')} |`)];
const sum = ['', `| Kind | What | ${ways.join(' | ')} |`, `|---|---|${ways.map(() => '---').join('|')}|`]; for (const k of ['known', 'command', 'button'] as const) { const at = tasks.flatMap((t, i) => (t.kind === k ? [i] : [])), real = at.filter((i) => ![NONE, BOTH].includes(tasks[i]!.right)); sum.push(`| ${k} | done right, of ${real.length} | ${ways.map((w) => real.filter((i) => all[w]![i]!.res === 'right').length).join(' | ')} |`, `| ${k} | done right within 0.9 s | ${ways.map((w) => real.filter((i) => all[w]![i]!.res === 'right' && all[w]![i]!.ms <= 900).length).join(' | ')} |`, `| ${k} | WRONG, of ${at.length} | ${ways.map((w) => at.filter((i) => all[w]![i]!.res === 'wrong').length).join(' | ')} |`, `| ${k} | ms until done, middle one | ${ways.map((w) => med(at.filter((i) => all[w]![i]!.res === 'right').map((i) => all[w]![i]!.ms))).join(' | ')} |`, `| ${k} | ms lost before it goes to the brain, middle one | ${ways.map((w) => med(at.filter((i) => all[w]![i]!.res === 'to the brain').map((i) => all[w]![i]!.ms))).join(' | ')} |`, `| ${k} | sentences that asked the model | ${ways.map((w) => at.filter((i) => all[w]![i]!.asked).length).join(' | ')} |`); }
const text = [...lines, ...sum, '', `load ${os.loadavg().map((l) => l.toFixed(1)).join(' ')}`].join('\n'); if (arg('out')) fs.writeFileSync(arg('out')!, text + '\n'); console.log(arg('out') ? sum.join('\n') : text); process.exit(0);
