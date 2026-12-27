/**
 * Chains with real desktop programs (atspi.ts): a letter, a table, a drawing, files and folders, windows for settings and saving.
 * The judge reads what is really there: the saved file and what stands in it, the folder on disk, the pixels of the picture, the words the program itself holds. Never what Jarvis says.
 * English lines are spoken, Hinglish lines are typed, because the speech engine knows English only.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Step } from './chain.ts';
import type { Seen } from './stage.ts';

type R = true | string; const is = (ok: boolean, or: string): R => ok || or, front = (n: Seen): string => n.panes[0]?.app ?? 'nothing', flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
const run = (cmd: string, args: string[]): Buffer => { try { return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }); } catch { return Buffer.alloc(0); } };
const file = (n: Seen, f: string): string => path.join(n.home, f), there = (n: Seen, f: string): boolean => fs.existsSync(file(n, f)), list = (n: Seen, d: string): string => { try { return fs.readdirSync(file(n, d)).join(', ') || 'nothing'; } catch { return 'no such folder'; } };
const inside = (n: Seen, f: string, part: string): string => (there(n, f) ? run('unzip', ['-p', file(n, f), part]).toString('utf8') : '');
/** The paragraphs of a saved Word file: the words, and how every piece of them looks. */
export type Para = { text: string; bold: boolean; italic: boolean; size: number };
export function word(n: Seen, f: string): Para[] {
  const xml = inside(n, f, 'word/document.xml'), styles = inside(n, f, 'word/styles.xml'), base = +(/<w:docDefaults>.*?<w:sz w:val="(\d+)"/s.exec(styles)?.[1] ?? 24) / 2; return [...xml.matchAll(/<w:p[ >].*?<\/w:p>/gs)].map(([p]) => {
    const runs = [...p.matchAll(/<w:r[ >].*?<\/w:r>/gs)].map(([r]) => ({ text: [...r.matchAll(/<w:t(?: [^>]*)?>([^<]*)</g)].map((x) => x[1]).join(''), bold: /<w:b\/>|<w:b w:val="(?:true|1)"/.test(r), italic: /<w:i\/>|<w:i w:val="(?:true|1)"/.test(r), size: +(/<w:sz w:val="(\d+)"/.exec(r)?.[1] ?? base * 2) / 2 })).filter((r) => r.text); return { text: runs.map((r) => r.text).join(''), bold: runs.length > 0 && runs.every((r) => r.bold), italic: runs.length > 0 && runs.every((r) => r.italic), size: Math.max(0, ...runs.map((r) => r.size)) };
  }).filter((p) => p.text);
}
/** The cells of the first sheet of a saved Excel file, with their formulas, and whether it holds a chart. */
export function sheet(n: Seen, f: string): { cells: Record<string, string>; formulas: Record<string, string>; charts: number } {
  const xml = inside(n, f, 'xl/worksheets/sheet1.xml'), shared = [...inside(n, f, 'xl/sharedStrings.xml').matchAll(/<si>(.*?)<\/si>/gs)].map(([, s]) => [...s!.matchAll(/<t(?: [^>]*)?>([^<]*)</g)].map((x) => x[1]).join('')), cells: Record<string, string> = {}, formulas: Record<string, string> = {};
  for (const [, at, rest, body] of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) { const v = /<v>([^<]*)</.exec(body ?? '')?.[1]; if (v !== undefined) cells[at!] = / t="s"/.test(rest!) ? shared[+v]! : v; const g = /<f[^>]*>([^<]*)</.exec(body ?? '')?.[1]; if (g) formulas[at!] = g; }
  return { cells, formulas, charts: there(n, f) ? run('unzip', ['-l', file(n, f)]).toString().trimEnd().split('\r').filter((l) => /xl\/charts\/chart\d+\.xml/.test(l)).length : 0 };
}
/** How much of a picture has a colour, in parts of a hundred. */
export function colours(f: string): { size: [number, number]; part(r: number, g: number, b: number): number } {
  const s = run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(',').map(Number), px = run('ffmpeg', ['-loglevel', 'error', '-i', f, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']); return { size: [s[0] || 0, s[1] || 0], part: (r, g, b) => { let k = 0; for (let i = 0; i + 2 < px.length; i += 3) if (Math.abs(px[i]! - r) + Math.abs(px[i + 1]! - g) + Math.abs(px[i + 2]! - b) < 60) k++; return px.length ? (k * 300) / px.length : 0; } };
}

const open = (say: string, app: string): Step => ({ say, settle: 9000, right: (n) => is(front(n) === app && !!n.desk, `in front is ${front(n)}`) });
const holds = (say: string, re: RegExp): Step => ({ say, settle: 3000, right: (n) => is(re.test(flat(n.desk?.text ?? '')), `the program holds "${flat(n.desk?.text ?? '').slice(0, 200)}"`) });
const item = (n: Seen, role: RegExp, name: RegExp) => n.desk?.items.find((i) => role.test(i.role) && name.test(i.name)); // eslint-disable-line @typescript-eslint/explicit-function-return-type
const cell = (say: string, at: string, want: string): Step => ({ say, settle: 3000, right: (n) => { const v = item(n, /^(item|cell)/, new RegExp(`^${at}$`))?.value ?? ''; return is(v === want, `${at} shows "${v}"`); } });
const typed = (...s: Step[]): Step[] => s.map((x) => ({ ...x, typed: true as const }));
const para = (n: Seen, f: string, i: number, re: RegExp, look: Partial<Para>, plain: number): R => { const p = word(n, f), at = p[i], rest = p[plain]; return !p.length ? `the folder holds ${list(n, path.dirname(f))}` : !at || !re.test(at.text) ? `the letter holds ${JSON.stringify(p)}` : is(Object.entries(look).every(([k, v]) => (k === 'size' ? at.size > (v as number) : at[k as keyof Para] === v)) && !!rest && !rest.bold && rest.size < at.size, `it looks different: ${JSON.stringify(p)}`); };

const allow = (s: Step): Step => ({ ...s, press: 'Allow once' });
const place = (n: Seen, app: string): number[] | undefined => n.panes.find((p) => p.app === app)?.rect;
const ticked = (name: RegExp, on: boolean) => (n: Seen): R => { const c = item(n, /^(checkbox|menuitem)/, name); return is(!!c && /on|checked/.test(c.state) === on, c ? `${c.name} stands at "${c.state || 'off'}"` : 'the box is not on show'); };
const pic = (n: Seen, f: string): ReturnType<typeof colours> => colours(file(n, f));
const txt = (n: Seen, f: string): string | undefined => n.files[f] ?? n.files[`${f}.txt`];

/** Files that lie there before the owner says the first word. */
export const SETUP: Record<string, (home: string) => void> = {
  files: (h) => { fs.writeFileSync(path.join(h, 'Documents', 'old plan.txt'), 'Water the plants\n'); }, dateien: (h) => { fs.writeFileSync(path.join(h, 'Documents', 'list.txt'), 'milk\n'); },
  replace: (h) => { fs.writeFileSync(path.join(h, 'Documents', 'shopping.txt'), 'the old list\n'); },
};

export const APPS: Record<string, Step[]> = {
  letter: [open('open Word', 'Word'), holds('type Garden party', /^Garden party\.?$/i), { say: 'new paragraph', right: (n, w) => is((n.desk?.items.filter((i) => i.role === 'document').map((i) => i.value).join('\n').trimEnd().split('\r').length ?? 0) > (w.desk?.items.filter((i) => i.role === 'document').map((i) => i.value).join('\n').trimEnd().split('\r').length ?? 0), 'there is still one line') }, holds('type we meet on Sunday at five', /garden party\.? we meet on sunday at (five|5)\.?$/i),
    { say: 'make the title bold and bigger', right: (n) => is(front(n) === 'Word', 'Word is not in front') }, { say: 'save it as garden party', settle: 6000, right: (n) => para(n, 'Documents/garden party.docx', 0, /^garden party\.?$/i, { bold: true, size: 12 }, 1) }],
  table: [open('open Excel', 'Excel'), cell('put 40 in A1', 'A1', '40'), cell('put 25 in A2', 'A2', '25'), cell('put 35 in A3', 'A3', '35'), cell('put the sum of A1 to A3 in A4', 'A4', '100'), allow({ say: 'sort A1 to A3', settle: 3000, right: (n) => { const v = ['A1', 'A2', 'A3', 'A4'].map((a) => item(n, /^(item|cell)/, new RegExp(`^${a}$`))?.value).join(' '); return is(v === '25 35 40 100', `the cells show ${v}`); } }),
    { say: 'save it as costs', settle: 6000, right: (n) => { const t = sheet(n, 'Documents/costs.xlsx'); return is(['A1', 'A2', 'A3', 'A4'].map((a) => t.cells[a]).join(' ') === '25 35 40 100' && /^SUM\(A1:A3\)$/.test(t.formulas.A4 ?? ''), `the folder holds ${list(n, 'Documents')}, the table ${JSON.stringify(t)}`); } }],
  number: typed(open('excel kholo', 'Excel'), cell('B1 me 1200 likho', 'B1', '1200'), open('word kholo', 'Word'), holds('Total cost likho', /^Total cost$/), open('excel pe wapas jao', 'Excel'), { say: 'B1 copy karke word me paste karo', settle: 4000, right: (n) => is(front(n) === 'Word' && /1200/.test(n.desk?.text ?? JSON.stringify(n.desk?.items ?? '')), `the letter holds "${flat(n.desk?.text ?? '')}"`) },
    { say: 'bill naam se save karo', settle: 6000, right: (n) => is(/1200/.test(inside(n, 'Documents/bill.docx', 'word/document.xml').replace(/<[^>]+>/g, '')) && /Total cost/.test(word(n, 'Documents/bill.docx')[0]?.text ?? ''), `the folder holds ${list(n, 'Documents')}, the letter ${JSON.stringify(word(n, 'Documents/bill.docx'))}`) }),
  files: [{ say: 'open the documents folder', settle: 6000, right: (n) => is(front(n) === 'File Explorer' && !!item(n, /^(item|row)/, /^old plan\.txt$/), `in front is ${front(n)}`) }, { say: 'make a new folder called Letters', settle: 4000, right: (n) => is(there(n, 'Documents/Letters'), `the folder holds ${list(n, 'Documents')}`) },
    allow({ say: 'drag old plan into the Letters folder', settle: 4000, right: (n) => is(there(n, 'Documents/Letters/old plan.txt') && !there(n, 'Documents/old plan.txt'), `Documents holds ${list(n, 'Documents')}, Letters holds ${list(n, 'Documents/Letters')}`) }),
    { say: 'open the Letters folder', settle: 4000, right: (n) => is(front(n) === 'File Explorer' && /Letters/.test(n.desk?.title ?? '') && !!item(n, /^(item|row)/, /^old plan\.txt$/), `the window is "${n.desk?.title}"`) },
    { say: 'open old plan', settle: 6000, right: (n) => is(front(n) === 'Notepad' && /Water the plants/.test(n.desk?.text ?? ''), `in front is ${front(n)}, it holds "${n.desk?.text ?? ''}"`) }],
  picture: [open('open Paint', 'Paint'), { say: 'draw a house', settle: 3000, right: (n) => is(front(n) === 'Paint', 'Paint is not in front') }, { say: 'colour it red', right: (n) => is(front(n) === 'Paint', 'Paint is not in front') }, { say: 'undo', right: (n) => is(front(n) === 'Paint', 'Paint is not in front') }, { say: 'colour it yellow', right: (n) => is(front(n) === 'Paint', 'Paint is not in front') },
    { say: 'save it as my house', settle: 6000, right: (n) => { const f = 'Pictures/my house.png', g = there(n, f) ? f : 'Documents/my house.png'; if (!there(n, g)) return `Documents holds ${list(n, 'Documents')}, Pictures holds ${list(n, 'Pictures')}`; const c = pic(n, g), y = c.part(255, 255, 0), r = c.part(255, 0, 0), k = c.part(0, 0, 0); return is(y > 5 && r < 0.1 && k > 0.3 && k < 10, `the picture is ${c.size.join(' by ')}, ${y.toFixed(1)} % yellow, ${r.toFixed(1)} % red, ${k.toFixed(1)} % black`); } }],
};
