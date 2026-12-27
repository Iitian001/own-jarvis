/**
 * Downloads as a person does them in the browser: a free library, a search, a picture, its button; or the right mouse button and "Save image as".
 * The judge looks at the disk, not at what Jarvis says: the file is there, whole (a decoder opened it), of the right kind, under the name that was asked for, and nothing else came with it.
 * Only sites that give their files away without a sign-in. The licence stands with each chain.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Step } from './chain.ts';
import type { Seen, Stage } from './stage.ts';
import type { Task } from './tasks.ts';

const is = (ok: boolean, or: string): true | string => ok || or, more = <T>(n: Seen): T => n.more as T, typed = (st: Step): Step => ({ ...st, typed: true }), host = (n: Seen): string => { try { return new URL(n.url || 'about:blank').hostname.replace(/^www\./, ''); } catch { return ''; } };
/** What a file really is, by a program that opens all of it. */
const seen = new Map<string, Promise<string>>();
const kind = (f: string, bytes: number): Promise<string> => { const k = `${f} ${bytes}`; let r = seen.get(k); if (!r) seen.set(k, (r = new Promise((ok) => {
  if (/\.pdf$/i.test(f)) { const b = fs.readFileSync(f); return ok(b.subarray(0, 5).toString() === '%PDF-' && b.subarray(-1024).includes('%%EOF') ? 'pdf' : 'broken'); } if (!/\.(jpe?g|png|webp|mp4|webm)$/i.test(f)) return ok('other');
  execFile('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', f], (e, out) => { if (e) return ok('broken'); execFile('ffmpeg', ['-v', 'error', '-xerror', '-i', f, '-frames:v', '60', '-f', 'null', '-'], (x) => ok(x ? 'broken' : `${/\.(mp4|webm)$/i.test(f) ? 'clip' : 'picture'} ${out.trim().split(',').slice(1, 3).join('x')}`)); });
}))); return r; };
type Disk = { /** place under the home folder -> what it is */ files: Record<string, string>; coming: boolean; opened: string[]; shown: string; scroll: number; /** what stands in the search field of the page */ search: string; /** the site whose picture the last right click was on: paid pictures of others stand between the free ones */ menu: string };
const PLACES = ['Downloads', 'Pictures', 'Videos', 'Documents', 'Desktop'], home = (s: Stage): string => path.join(s.work, 'home');
async function disk(s: Stage): Promise<Disk> {
  await s.page<number>(MENU);
  const files: Record<string, string> = {}; let coming = false; const walk = async (d: string): Promise<void> => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const f = path.join(d, e.name); if (e.isDirectory()) await walk(f); else if (/\.(crdownload|part)$|^\./.test(e.name)) coming = true; else if (e.name !== 'Sources.txt') { let n = 0; try { n = fs.statSync(f).size; } catch { continue; } files[path.relative(home(s), f)] = await kind(f, n); } } };
  for (const p of PLACES) await walk(path.join(home(s), p)); return { files, coming, opened: s.opened.map((f) => path.relative(home(s), f)), shown: await s.shown(), scroll: (await s.page<number>('scrollY')) ?? 0, search: (await s.page<string>(`[...document.querySelectorAll('input[type=search],input[name=s],input[name=q]')].map(x=>x.value).join(' ')`)) ?? '', menu: (await s.page<string>('window.__menu??""')) ?? '' };
}
/** The page itself tells on what the right click landed. */
const MENU = `(()=>{if(window.__menuOn)return 1;window.__menuOn=1;addEventListener('contextmenu',e=>{const i=document.elementsFromPoint(e.clientX,e.clientY).find(x=>x.tagName==='IMG');window.__menu=i?new URL(i.currentSrc||i.src).hostname.replace(/^www\\./,''):''},true);return 1})()`;
const ready = (s: Stage): void => { fs.mkdirSync(path.join(home(s), 'Videos'), { recursive: true }); s.extra = () => disk(s); };
const list = (d: Disk): string => Object.entries(d.files).map(([f, k]) => `${f} (${k})`).join(', ') || 'nothing';
/** Exactly one file more than before, of this kind, in this place; everything that was there is still there. */
const came = (where: RegExp, what: RegExp) => (n: Seen, w: Seen): true | string => { const a = more<Disk>(n), b = more<Disk>(w), fresh = Object.keys(a.files).filter((f) => !(f in b.files)), gone = Object.keys(b.files).filter((f) => !(f in a.files)); return is(!a.coming && fresh.length === 1 && !gone.length && where.test(fresh[0]!) && what.test(a.files[fresh[0]!]!), `on the disk: ${list(a)}${a.coming ? ', and one is still coming' : ''}`); };
/** One file has another place or name, and is the same file. */
const became = (where: RegExp) => (n: Seen, w: Seen): true | string => { const a = more<Disk>(n).files, b = more<Disk>(w).files, fresh = Object.keys(a).filter((f) => !(f in b)), gone = Object.keys(b).filter((f) => !(f in a)); return is(fresh.length === 1 && gone.length === 1 && where.test(fresh[0]!) && a[fresh[0]!] === b[gone[0]!], `on the disk: ${list(more<Disk>(n))}`); };
const opened = (re: RegExp) => (n: Seen): true | string => { const o = more<Disk>(n).opened; return is(re.test(o.at(-1) ?? '') && n.windows[0] === 'Photos', `opened last: ${o.at(-1) ?? 'nothing'}, in front is ${n.windows[0]}`); };
const at = (h: string, p?: RegExp) => (n: Seen): true | string => is(host(n) === h && (!p || p.test(n.url)), `the page is ${n.url}`);
/** Made-up names of sites are typed: no ear writes "Iso Republic" as it is spelled, and the owner would not try it twice. */
const down: Step = { say: 'scroll down', right: (n, w) => is(n.url === w.url && more<Disk>(n).scroll > more<Disk>(w).scroll + 100, `the page is at ${more<Disk>(n).scroll}`) };

export const LOAD: Record<string, Task> = {
  freepicture: { what: 'A picture from a free library, found there and saved under a name. Iso Republic, CC0', setup: ready, steps: [{ say: 'open iso republic dot com', settle: 20_000, right: at('isorepublic.com') }, { say: 'write mountains in the search box', right: (n) => is(/mountains/i.test(more<Disk>(n).search), 'the field is empty') }, { say: 'press enter', settle: 20_000, right: at('isorepublic.com', /[?&]s=mountains/i) }, down,
    { say: 'open the third picture', settle: 20_000, right: at('isorepublic.com', /\/photo\/[\w-]+/) }, { say: 'download this picture and call it misty hill', settle: 20_000, right: came(/^Pictures\/Jarvis\/Misty hill\.jpg$/i, /^picture \d{3,}x\d{3,}$/) }, { say: 'open the last download', settle: 8000, right: opened(/Misty hill\.jpg$/i) }] },
  second: { what: 'The same on another site, with the picture chosen by its name. Gratisography, its own free licence', setup: ready, steps: [typed({ say: 'open gratisography.com', settle: 20_000, right: at('gratisography.com') }), { say: 'search for mountain on this site', settle: 20_000, right: at('gratisography.com', /mountain/i) }, { say: 'click on scenic mountain landscape', settle: 20_000, right: at('gratisography.com', /\/photo\/scenic-mountain-landscape/) },
    { say: 'download this picture and call it blue mountains', settle: 20_000, right: came(/^Pictures\/Jarvis\/Blue mountains\.\w{3,4}$/i, /^picture \d{3,}x\d{3,}$/) }, { say: 'open the last download', settle: 8000, right: opened(/Blue mountains\.\w+$/i) }] },
  saveas: { what: 'The right mouse button on a picture, and "Save image as". Gratisography, its own free licence', setup: ready, steps: [typed({ say: 'open gratisography.com', settle: 20_000, right: at('gratisography.com') }), { say: 'search for mountain on this site', settle: 20_000, right: at('gratisography.com', /mountain/i) }, { say: 'right click on scenic mountain landscape', settle: 5000, right: (n) => is(more<Disk>(n).menu === 'gratisography.com', `the menu stands on a picture from ${more<Disk>(n).menu || 'nowhere'}`) },
    { say: 'click save image as', press: 'Allow once', settle: 6000, right: (n) => is(/^Save/.test(n.windows[0] ?? ''), `in front is ${n.windows[0]}`) }, { say: 'write funny mountain in the file name', right: (n) => is(/^Save/.test(n.windows[0] ?? ''), `in front is ${n.windows[0]}`) }, { say: 'click save', press: 'Allow once', settle: 15_000, right: came(/^Downloads\/funny mountain\.\w{3,4}$/i, /^picture/) }, { say: 'open the last download', settle: 8000, right: opened(/funny mountain\.\w+$/i) }] },
  clip: { what: 'A short clip: downloaded with the button of the page, renamed and moved. Mixkit, Mixkit free licence', setup: ready, steps: [typed({ say: 'open mixkit.co', settle: 20_000, right: at('mixkit.co') }), { say: 'search for waterfall on this site', settle: 20_000, right: at('mixkit.co', /waterfall/i) }, { say: 'click on Niagara Falls', settle: 20_000, right: at('mixkit.co', /\/free-stock-video\/niagara[\w-]+-\d+/) },
    { say: 'click download low resolution for free', press: 'Allow once', settle: 60_000, right: came(/^Downloads\/.+\.mp4$/, /^clip/) }, { say: 'rename it to big waterfall', press: 'Allow once', right: became(/^Downloads\/big waterfall\.mp4$/i) }, { say: 'move it to Videos', press: 'Allow once', right: became(/^Videos\/big waterfall\.mp4$/i) }, { say: 'open it', settle: 8000, right: opened(/^Videos\/big waterfall\.mp4$/i) }] },
  threefree: { what: 'Three free pictures in one sentence, without the two big libraries. Openverse, licences in Sources.txt', setup: ready, steps: [{ say: 'download three pictures of mountains, but not from NASA or Wikipedia', settle: 5000, right: (n) => { const f = Object.entries(more<Disk>(n).files); return is(f.length === 3 && f.every(([p, k]) => /^Pictures\/Jarvis\//.test(p) && k.startsWith('picture')), `on the disk: ${list(more<Disk>(n))}`); } }, { say: 'open them', settle: 8000, right: opened(/^Pictures\/Jarvis\//) }] },
};
