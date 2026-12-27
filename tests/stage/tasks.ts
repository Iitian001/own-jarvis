/**
 * Chains of totally different everyday tasks for the stage: npx tsx tests/stage/chain.ts weather --models=… --out=…
 * Each judge reads the real result: a file on the disk, a row in a table, the box of the practice mail server, the page in the browser, or, where the answer itself is the result, Jarvis's window against a source of its own (another weather question, the clock, ps).
 * All people, files and mails are made up for the pretend owner Sam. Nothing here depends on what picks the command. A step with `asks` is worded in a way the rules do not know.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FakeMail, trust } from '../mail/servers.ts';
import type { Step } from './chain.ts';
import type { Seen, Stage } from './stage.ts';

export type Task = { /** for the title of the film */ what: string; setup?(s: Stage): Promise<void> | void; steps: Step[] };
const is = (ok: boolean, or: string): true | string => ok || or, home = (s: Stage): string => path.join(s.work, 'home');
const more = <T>(n: Seen): T => n.more as T, typed = (st: Step): Step => ({ ...st, typed: true }), picker = (say: string, st: Step): Step => ({ ...st, say, typed: true, asks: 'the picker' });
/** Asked past Jarvis, with another program. */
const web = (url: string): string => execFileSync('curl', ['-sS', '-m', '20', '-A', 'stage-test/1.0', url], { encoding: 'utf8', maxBuffer: 5e7 });
const tree = (dir: string, at = ''): Record<string, string> => Object.assign({}, ...fs.readdirSync(path.join(dir, at), { withFileTypes: true }).map((d) => (d.isDirectory() ? tree(dir, path.join(at, d.name)) : { [path.join(at, d.name)]: fs.readFileSync(path.join(dir, at, d.name), 'latin1').slice(0, 60) }))) as Record<string, string>;
/** What Jarvis's window shows, line by line, from the newest sentence of the owner on. */
type Window = { shown: string }; const shows = (s: Stage) => async (): Promise<Window> => ({ shown: await s.shown() });
const rows = <T>(s: Stage, sql: string): T[] => s.app.db.prepare(sql).all() as T[];

/* ---------- weather ---------- */
type Sky = { now: number; tomorrow: [number, number] }; const skies: Record<string, Sky> = {};
/** MET Norway, asked by curl. Jarvis may have it from another service, so some degrees of difference are fine. */
const sky = (name: string, lat: number, lon: number, tz: string): void => {
  const l = (JSON.parse(web(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`)) as { properties: { timeseries: { time: string; data: { instant: { details: { air_temperature: number } } } }[] } }).properties.timeseries, day = (t: string | number): string => new Date(t).toLocaleDateString('en-CA', { timeZone: tz }), at = l.filter((x) => day(x.time) === day(Date.now() + 864e5)).map((x) => x.data.instant.details.air_temperature); skies[name] = { now: l[0]!.data.instant.details.air_temperature, tomorrow: [Math.min(...at), Math.max(...at)] };
};
const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;
const nowIn = (say: string, town: string): Step => ({ say, settle: 6000, right: (n) => { const m = new RegExp(`It is (-?\\d+)°C and [a-z ]+ in ${town}\\.`).exec(more<Window>(n).shown); return is(!!m && near(+m[1]!, skies[town]!.now, 4), m ? `Jarvis shows ${m[1]} degrees, another source says ${skies[town]!.now}` : `no weather of ${town} is on show`); } });
const tomorrowIn = (say: string, town: string): Step => ({ say, settle: 6000, right: (n) => { const m = new RegExp(`Tomorrow in ${town}: (-?\\d+) to (-?\\d+)°C`).exec(more<Window>(n).shown), t = skies[town]!.tomorrow; return is(!!m && near(+m[1]!, t[0], 4) && near(+m[2]!, t[1], 4), m ? `Jarvis shows ${m[1]} to ${m[2]}, another source says ${t.join(' to ')}` : `no weather of ${town} for tomorrow is on show`); } });

/* ---------- reminders ---------- */
type Jobs = Window & { jobs: { title: string; next_at: number | null; enabled: number }[]; fires: { title: string; state: string }[] };
const soon: Step = { say: 'remind me in 20 seconds to drink water', settle: 32_000, right: (n) => { const m = more<Jobs>(n); return is(m.fires.some((f) => /drink water/i.test(f.title) && f.state === 'done') && (m.shown.match(/drink water/gi)?.length ?? 0) >= 3, `the reminder is ${m.jobs.length ? 'saved' : 'not saved'}, it ${m.fires.length ? 'rang, but does not stand in the window' : 'did not ring'}`); } };

/* ---------- lists, notes, memory ---------- */
type Notes = Window & { notes: { title: string; text: string }[]; memories: { text: string; quote: string }[] };
const book = (s: Stage) => async (): Promise<Notes> => ({ shown: await s.shown(), notes: rows(s, 'select title, text from notes where deleted is null'), memories: rows(s, "select text, quote from memories where status='active'") });
const onList = (say: string, items: string[]): Step => ({ say, right: (n) => { const t = more<Notes>(n).notes.find((x) => /^shopping list$/i.test(x.title))?.text ?? ''; return is(items.every((i) => new RegExp(`^${i}$`, 'im').test(t)), `the list holds "${t.replace(/\n/g, ', ')}"`); } });
const sees = (say: string, re: RegExp, what = String(re)): Step => ({ say, settle: 5000, right: (n) => is(re.test(more<Window>(n).shown), `the window does not show ${what}`) });

/* ---------- files ---------- */
type Files = Window & { files: Record<string, string>; opened: string[] };
const files = (s: Stage) => async (): Promise<Files> => ({ shown: await s.shown(), files: tree(home(s)), opened: s.opened.map((f) => path.relative(home(s), f)) });
/** The real folder on the screen, so the film shows what happens in it. It is read again whenever something in it changes. */
const show = async (s: Stage, dir: string): Promise<void> => { const at = path.join(home(s), dir); await s.viewer.open(`${pathToFileURL(at).href}/`); let was = ''; const t = setInterval(() => { const now = fs.readdirSync(at).join(); if (now === was) return; was = now; const tab = s.viewer.tabs[0]; if (tab) void s.viewer.tools?.ask('Page.reload', {}, tab.session); }, 200); s.onClose(() => clearInterval(t)); };
/** A page that a viewer can really show. */
const pdf = (lines: string[]): string => { const c = `BT /F1 20 Tf 60 760 Td 28 TL ${lines.map((l) => `(${l}) Tj T*`).join(' ')} ET`, o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${c.length}>>stream\n${c}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']; let t = '%PDF-1.4\n'; const at = o.map((x, i) => { const p = t.length; t += `${i + 1} 0 obj${x}endobj\n`; return p; }), x = t.length; return `${t}xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`; };
const put = (s: Stage, l: Record<string, string>): void => { for (const [f, t] of Object.entries(l)) { const p = path.join(home(s), f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t, 'latin1'); } };
const PAPERS: Record<string, string> = { 'Documents/Bills/Electricity bill November.pdf': pdf(['Electricity bill, November', 'Customer: Sam Example', 'Units used: 212', 'To pay: 1,840 rupees by 15 December']), 'Documents/Bills/Water bill November.pdf': pdf(['Water bill, November', 'To pay: 310 rupees']), 'Documents/Travel plan Goa.txt': 'Friday: train at 7. Saturday: beach. Sunday: fort.', 'Documents/Recipes.txt': 'Dal: soak, boil, temper.' };
const LOOSE: Record<string, string> = { 'Downloads/boarding pass.pdf': pdf(['Boarding pass']), 'Downloads/rent agreement.docx': 'made up', 'Downloads/beach.jpg': 'made up', 'Downloads/sunset.png': 'made up', 'Downloads/budget 2026.xlsx': 'made up', 'Downloads/holiday clip.mp4': 'made up', 'Downloads/old backup.zip': 'made up', 'Downloads/ringtone.mp3': 'made up' };
const bill: Step = { say: 'find my electricity bill and open it', settle: 6000, right: (n) => { const m = more<Files>(n); return is(/Electricity bill November\.pdf$/.test(m.opened.at(-1) ?? '') && n.windows[0] === 'Photos', m.opened.length ? `it opened ${m.opened.at(-1)}, in front is ${n.windows[0]}` : 'nothing was opened'); } };

/* ---------- pictures ---------- */
const picture = (t: string): boolean => t.startsWith('\xff\xd8\xff') || t.startsWith('\x89PNG'), saved = (n: Seen): string[] => Object.entries(more<Files>(n).files).filter(([f, t]) => f.startsWith('Pictures/') && picture(t)).map(([f]) => f);

/* ---------- mail ---------- */
type Post = Window & { box: { to: string[]; raw: string }[]; no: number };

/* ---------- the browser ---------- */
type Page = Window & { page: string }; const pageText = (s: Stage) => async (): Promise<Page> => ({ shown: await s.shown(), page: (await s.page<string>('document.body.innerText.slice(0,6000)')) ?? '' });

let rate = 0, headlines: string[] = [];
const flat = (t: string): string => t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const TASKS: Record<string, Task> = {
  weather: { what: 'The weather in two towns', setup: (s) => { sky('London', 51.508, -0.126, 'Europe/London'); sky('Mumbai', 19.073, 72.883, 'Asia/Kolkata'); s.extra = shows(s); }, steps: [nowIn("what's the weather in London", 'London'), typed(tomorrowIn('kal Mumbai ka mausam kaisa rahega', 'Mumbai'))] },
  weatherpicker: { what: 'The weather, asked in a way no rule knows', setup: (s) => { sky('London', 51.508, -0.126, 'Europe/London'); s.extra = shows(s); }, steps: [picker('should I take a jacket when I walk around London today', { say: '', settle: 6000, right: (n) => is(/London/.test(more<Window>(n).shown.replace(/walk around London/g, '')) && [-3, -2, -1, 0, 1, 2, 3].some((d) => more<Window>(n).shown.includes(`${Math.round(skies.London!.now) + d}°C`)), 'no weather of London is on show') })] },
  route: { what: 'A route on a real map', setup: (s) => { s.extra = pageText(s); }, steps: [{ say: 'directions from Paris to Brussels', settle: 15_000, right: (n) => is(/^https:\/\/www\.google\.[a-z.]+\/maps\/dir\/.*Paris.*Brussels/i.test(decodeURIComponent(n.url).replace(/\+/g, ' ')) && /\b\d+ (?:hr|min)\b/.test(more<Page>(n).page) && /\b\d+ (?:km|miles)\b/.test(more<Page>(n).page), `on show is ${n.url}`) }] },
  reminder: { what: 'A reminder that rings, one for tomorrow, and Undo', setup: (s) => { s.extra = async (): Promise<Jobs> => ({ shown: await s.shown(), jobs: rows(s, "select title, next_at, enabled from jobs where enabled=1"), fires: rows(s, 'select j.title, f.state from fires f join jobs j on j.id=f.job_id') }); },
    steps: [soon, { say: 'remind me tomorrow at 9 to call the bank', right: (n) => { const j = more<Jobs>(n).jobs.find((x) => /call the bank/i.test(x.title)), t = new Date(Date.now() + 864e5); return is(!!j?.next_at && new Date(j.next_at).toDateString() === t.toDateString() && new Date(j.next_at).getHours() === 9, j ? `it is set for ${new Date(j.next_at ?? 0).toString()}` : 'there is no such reminder'); } }, { say: 'undo that', right: (n) => is(!more<Jobs>(n).jobs.some((x) => /call the bank/i.test(x.title)), 'the reminder is still there') }] },
  pictures: { what: 'Three free pictures, downloaded and opened', setup: (s) => { s.extra = files(s); }, steps: [{ say: 'download three pictures of the northern lights', settle: 5000, right: (n) => is(saved(n).length === 3, `there are ${saved(n).length} pictures`) }, { say: 'open them', settle: 8000, right: (n) => { const o = more<Files>(n).opened; return is(saved(n).length === 3 && saved(n).every((f) => o.includes(f)) && n.windows[0] === 'Photos', `opened: ${o.join(', ') || 'nothing'}`); } }] },
  shopping: { what: 'A shopping list', setup: (s) => { s.extra = book(s); }, steps: [onList('add milk, eggs and bread to my shopping list', ['Milk', 'Eggs', 'Bread']), typed(onList('shopping list me chawal aur dahi add karo', ['Milk', 'Chawal', 'Dahi'])), sees("what's on my shopping list", /Your shopping list: Milk, Eggs, Bread, Chawal and Dahi\./, 'the whole list')] },
  shoppingpicker: { what: 'A shopping list, asked in a way no rule knows', setup: (s) => { s.extra = book(s); }, steps: [onList('add bread to my shopping list', ['Bread']), picker('we are out of milk, so that has to go on the shopping list too', { ...onList('', ['Milk']), settle: 6000 })] },
  find: { what: 'A file found by its name and opened', setup: (s) => { put(s, PAPERS); s.extra = files(s); }, steps: [bill, typed({ say: 'travel plan wali file dhundo aur kholo', settle: 6000, right: (n) => is(/Travel plan Goa\.txt$/.test(more<Files>(n).opened.at(-1) ?? '') && n.windows[0] === 'Photos', `opened last: ${more<Files>(n).opened.at(-1) ?? 'nothing'}`) })] },
  findpicker: { what: 'A file, asked for in a way no rule knows', setup: (s) => { put(s, PAPERS); s.extra = files(s); }, steps: [picker('pull up what I have to pay for electricity', bill)] },
  tidy: { what: 'Tidy the Downloads folder, after a question, and put it all back', setup: async (s) => { put(s, LOOSE); s.extra = files(s); await show(s, 'Downloads'); }, steps: [
    { say: 'sort my downloads', press: 'Allow once', settle: 6000, right: (n) => { const f = Object.keys(more<Files>(n).files).filter((x) => x.startsWith('Downloads/')); return is(f.length === 8 && f.every((x) => x.split('/').length === 3) && Object.keys(LOOSE).every((x) => f.some((y) => path.basename(y) === path.basename(x))), `Downloads holds ${f.join(', ')}`); } },
    { say: 'put everything back', settle: 6000, right: (n) => { const f = Object.keys(more<Files>(n).files).filter((x) => x.startsWith('Downloads/')); return is(f.sort().join() === Object.keys(LOOSE).sort().join(), `Downloads holds ${f.join(', ')}`); } }] },
  mail: { what: 'An email on a practice mail server: one yes, one no', setup: async (s) => {
    trust(); const f = await new FakeMail().start(); s.onClose(() => f.stop()); const a = await s.api('POST', '/api/mail/accounts', f.account()), c = await s.api('POST', '/api/contacts', { name: 'Priya', email: 'priya@friends.example' }); if (a.status !== 200 || c.status !== 200) throw new Error(`The practice mail box did not connect: ${JSON.stringify(a.body)}`);
    s.extra = async (): Promise<Post> => ({ shown: await s.shown(), box: f.got.map((m) => ({ to: m.to, raw: m.raw })), no: rows<{ n: number }>(s, "select count(*) n from approvals where status='denied'")[0]!.n });
  }, steps: [
    { say: 'send an email to Priya saying I will be ten minutes late', press: 'Allow once', settle: 8000, right: (n) => { const b = more<Post>(n).box; return is(b.length === 1 && b[0]!.to.join() === 'priya@friends.example' && /I will be (?:ten|10) minutes late/i.test(plainMail(b[0]!.raw)), `the box holds ${b.length} mails`); } },
    typed({ say: 'Priya ko mail karo ki dinner cancel hai', press: 'Do not allow', settle: 4000, right: (n) => is(more<Post>(n).box.length === 1 && more<Post>(n).no === 1, `the box holds ${more<Post>(n).box.length} mails, ${more<Post>(n).no} questions were answered with no`) })] },
  sums: { what: 'A bill: a percentage, split between friends', setup: (s) => { s.extra = shows(s); }, steps: [sees('what is 18 percent of 2450', /is 441\./, '441'), sees('split it between 4 friends', /\b110\.25\b/, '110.25'), typed(sees('3200 ka 15 percent kitna hai', /is 480\./, '480'))] },
  world: { what: 'Another clock and another currency', setup: (s) => { rate = (JSON.parse(web('https://open.er-api.com/v6/latest/USD')) as { rates: { INR: number } }).rates.INR; s.extra = shows(s); }, steps: [
    { say: 'what time is it in Tokyo', settle: 5000, right: (n) => { const t = /It is (\d\d):(\d\d) in Tokyo/.exec(more<Window>(n).shown), [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Tokyo' }).split(':').map(Number) as [number, number]; return is(!!t && Math.abs(+t[1]! * 60 + +t[2]! - h * 60 - m) <= 3, t ? `Jarvis shows ${t[1]}:${t[2]}, there it is ${h}:${m}` : 'no clock of Tokyo is on show'); } },
    { say: 'how much is 100 dollars in rupees', settle: 5000, right: (n) => { const m = /100 US dollars is ([\d,.]+) rupees/.exec(more<Window>(n).shown), v = m && +m[1]!.replace(/,/g, ''); return is(!!v && Math.abs(v / 100 / rate - 1) < 0.02, v ? `Jarvis shows ${v}, it should be ${(rate * 100).toFixed(0)}` : 'no amount is on show'); } }] },
  routine: { what: 'A routine of his own: one sentence starts three things', setup: (s) => { s.extra = async () => ({ shown: await s.shown(), saved: rows(s, 'select name from protocols where enabled=1') }); }, steps: [
    typed({ say: 'when I say study mode, open Notepad and Google Maps and set the volume to 30', settle: 5000, right: (n) => is(!n.windows.length && /study mode/i.test(more<Window>(n).shown.split('set the volume to 30').slice(1).join(' ')), `it shows nothing about the routine, or already started it (${n.windows.join(', ')})`) }),
    { say: 'yes', right: (n) => is(more<{ saved: { name: string }[] }>(n).saved.some((x) => /study mode/i.test(x.name)), 'the routine is not saved') },
    { say: 'study mode', settle: 12_000, right: (n) => is(n.windows.includes('Notepad') && n.windows.includes('Google Chrome') && n.tabs.some((t) => /google\.[a-z.]+\/maps/.test(t.url)) && n.volume === 30, `open: ${n.windows.join(', ')}; ${n.tabs.map((t) => t.url).join(', ')}; volume ${n.volume}`) }] },
  memory: { what: 'Something to remember, asked again later', setup: (s) => { s.extra = book(s); }, steps: [{ say: 'remember that my car is parked on level three', right: (n) => is(more<Notes>(n).memories.some((m) => /car is parked on level (?:three|3)/i.test(m.text)), `remembered: ${JSON.stringify(more<Notes>(n).memories)}`) }, sees('where is my car parked', /Your car is parked on level (?:three|3)\./, 'where the car is')] },
  note: { what: 'A note, written down and taken back', setup: (s) => { s.extra = book(s); }, steps: [{ say: 'make a note that the plumber comes on Friday', right: (n) => is(more<Notes>(n).notes.some((x) => /^the plumber comes on friday$/i.test(x.text)), `notes: ${JSON.stringify(more<Notes>(n).notes)}`) }, { say: 'undo that', right: (n, w) => is(more<Notes>(w).notes.length === 1 && !more<Notes>(n).notes.length, 'the note is still there') }] },
  laptop: { what: 'What uses the memory of the laptop', setup: (s) => { s.extra = shows(s); }, steps: [{ say: "what is using my laptop's memory", settle: 6000, right: (n) => {
    const by = new Map<string, number>(); for (const l of execFileSync('ps', ['-eo', 'rss=,comm='], { encoding: 'utf8' }).trim().split('\n')) { const m = /^\s*(\d+) (.+)$/.exec(l)!; by.set(m[2]!, (by.get(m[2]!) ?? 0) + +m[1]!); } const first = [...by].sort((a, b) => b[1] - a[1])[0]![0], t = /Most memory goes to ([^\n]+)/.exec(more<Window>(n).shown)?.[1] ?? ''; return is(t.split(' with ')[0]!.startsWith(first.slice(0, 12)), t ? `Jarvis names ${t}, ps says ${first}` : 'no answer is on show'); } }] },
  news: { what: 'The headlines of today', setup: (s) => { headlines = [...web('https://feeds.bbci.co.uk/news/rss.xml').matchAll(/<title>(?:<!\[CDATA\[)?(.+?)(?:\]\]>)?<\/title>/g)].slice(1).map((m) => flat(m[1]!.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"'))); s.extra = shows(s); }, steps: [
    { say: 'what are the headlines', settle: 6000, right: (n) => { const t = flat(/The headlines: ([^\n]+)/.exec(more<Window>(n).shown)?.[1] ?? ''), hits = headlines.filter((h) => h.length > 12 && t.includes(h)); return is(hits.length >= 2, t ? `only ${hits.length} of them are in the newspaper's own list` : 'no headlines are on show'); } },
    { say: 'open bbc.com', settle: 10_000, right: (n) => is(/^https:\/\/www\.bbc\.(?:com|co\.uk)\//.test(n.url) && /BBC/.test(n.title), `on show is ${n.url}`) }, { say: 'scroll down', right: (n, w) => is(n.url === w.url && n.top > w.top + 100, `the page did not move down (${w.top} to ${n.top})`) }] },
  translate: { what: 'A sentence in Hindi', setup: (s) => { s.extra = pageText(s); }, steps: [{ say: 'translate where is the train station to Hindi', settle: 12_000, right: (n) => is(/^https:\/\/translate\.google\.[a-z.]+\/\?.*tl=hi/.test(n.url) && /स्टेशन/.test(more<Page>(n).page), `on show is ${n.url}, ${/[\u0900-\u097f]/.test(more<Page>(n).page) ? 'with other Hindi words' : 'without Hindi words'}`) }] },
  folder: { what: 'A new folder on the desktop', setup: async (s) => { put(s, { 'Desktop/ideas.txt': 'made up' }); await show(s, 'Desktop'); s.extra = () => ({ desktop: fs.readdirSync(path.join(home(s), 'Desktop'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) }); }, steps: [{ say: 'make a folder called Taxes on the desktop', right: (n) => is(more<{ desktop: string[] }>(n).desktop.some((d) => /^taxes$/i.test(d)), `on the desktop: ${more<{ desktop: string[] }>(n).desktop.join(', ') || 'no folder'}`) }] },
};
/** The words of a mail as the reader sees them, also when they were packed for the way. */
function plainMail(raw: string): string { const body = raw.split(/\r?\n\r?\n/).slice(1).join('\n\n'); return /Content-Transfer-Encoding: base64/i.test(raw) ? Buffer.from(body, 'base64').toString('utf8') : body.replace(/=\r?\n/g, ''); }
