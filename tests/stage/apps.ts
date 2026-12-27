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
  return { cells, formulas, charts: there(n, f) ? run('unzip', ['-l', file(n, f)]).toString().split('\n').filter((l) => /xl\/charts\/chart\d+\.xml/.test(l)).length : 0 };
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

const allow = (s: Step): Step => ({ ...s, press: 'Allow once' }), maybe = (s: Step): Step => ({ ...allow(s), may: true }); // an own order runs at once; what would be lost is asked about
const place = (n: Seen, app: string): number[] | undefined => n.panes.find((p) => p.app === app)?.rect;
const ticked = (name: RegExp, on: boolean) => (n: Seen): R => { const c = item(n, /^(checkbox|menuitem)/, name); return is(!!c && /on|checked/.test(c.state) === on, c ? `${c.name} stands at "${c.state || 'off'}"` : 'the box is not on show'); };
const pic = (n: Seen, f: string): ReturnType<typeof colours> => colours(file(n, f));
const txt = (n: Seen, f: string): string | undefined => n.files[f] ?? n.files[`${f}.txt`];

const inPaint = (n: Seen): R => is(front(n) === 'Paint', 'Paint is not in front');
/** The middle of Paint's window as it really stands on the screen: so much of it has the colour. */
const filled = (r: number, g: number, b: number) => (n: Seen): R => {
  const w = place(n, 'Paint'); if (front(n) !== 'Paint' || !w) return 'Paint is not in front'; const [x, y, wide, high] = w as [number, number, number, number], px = run('ffmpeg', ['-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', `${(wide >> 2) << 1}x${(high >> 2) << 1}`, '-i', `${n.screen}+${x + (wide >> 2)},${y + (high >> 2)}`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']); let k = 0;
  for (let i = 0; i + 2 < px.length; i += 3) if (Math.abs(px[i]! - r) + Math.abs(px[i + 1]! - g) + Math.abs(px[i + 2]! - b) < 60) k++; const part = (k * 300) / px.length; return is(part > 5, `${part.toFixed(1)} % of the middle has the colour`);
};
/** The saved picture, wherever Paint put it. */
const painted = (n: Seen, name: string, ok: (c: ReturnType<typeof colours>) => boolean): R => { const f = ['Pictures', 'Documents'].map((d) => `${d}/${name}.png`).find((f) => there(n, f)); if (!f) return `Documents holds ${list(n, 'Documents')}, Pictures holds ${list(n, 'Pictures')}`; const c = pic(n, f); return is(ok(c), `the picture is ${c.size.join(' by ')}: ${Object.entries({ yellow: c.part(255, 255, 0), red: c.part(255, 0, 0), green: c.part(0, 255, 0), blue: c.part(0, 0, 255), black: c.part(0, 0, 0) }).map(([k, v]) => `${v.toFixed(1)} % ${k}`).join(', ')}`); };

/** A small Excel file, as another program would have made it. */
function xlsx(f: string, rows: (string | number)[][]): void {
  const cell = (v: string | number, r: number, c: number): string => { const at = `${'ABCDEF'[c]}${r + 1}`; return typeof v === 'number' ? `<c r="${at}"><v>${v}</v></c>` : `<c r="${at}" t="inlineStr"><is><t>${v}</t></is></c>`; }, head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', x = 'http://schemas.openxmlformats.org', rel = (id: string, type: string, to: string): string => `<Relationship Id="${id}" Type="${x}/officeDocument/2006/relationships/${type}" Target="${to}"/>`, ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const parts = { '[Content_Types].xml': `${head}<Types xmlns="${x}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}.worksheet+xml"/></Types>`, '_rels/.rels': `${head}<Relationships xmlns="${x}/package/2006/relationships">${rel('r1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`, 'xl/workbook.xml': `${head}<workbook xmlns="${x}/spreadsheetml/2006/main" xmlns:r="${x}/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="r1"/></sheets></workbook>`, 'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${x}/package/2006/relationships">${rel('r1', 'worksheet', 'worksheets/sheet1.xml')}</Relationships>`, 'xl/worksheets/sheet1.xml': `${head}<worksheet xmlns="${x}/spreadsheetml/2006/main"><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('')}</sheetData></worksheet>` };
  execFileSync('python3', ['-c', 'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1],"w")\nfor k,v in json.load(sys.stdin).items(): z.writestr(k,v)\nz.close()', f], { input: JSON.stringify(parts) });
}
const TRIP: [string, number][] = [['Flights', 42000], ['Hotel', 18500], ['Food', 9000], ['Taxi', 3200], ['Tickets', 5600]], SORTED = [...TRIP].sort((a, b) => a[1] - b[1]).map((r) => r.join(' ')).join(', '), COST = 78300;
/** What the sheet on the screen shows, row by row. */
const rows = (n: Seen, k: number): string => Array.from({ length: k }, (_, i) => ['A', 'B'].map((c) => item(n, /^(item|cell)/, new RegExp(`^${c}${i + 2}$`))?.value ?? '').join(' ')).join(', ');

/** Files that lie there before the owner says the first word. */
export const SETUP: Record<string, (home: string) => void> = {
  files: (h) => { fs.writeFileSync(path.join(h, 'Documents', 'old plan.txt'), 'Water the plants\n'); }, ordner: (h) => { fs.writeFileSync(path.join(h, 'Documents', 'list.txt'), 'milk\n'); },
  office: (h) => { xlsx(path.join(h, 'Documents', 'prices.xlsx'), [['Item', 'Price'], ...TRIP]); },
  replace: (h) => { fs.writeFileSync(path.join(h, 'Documents', 'shopping.txt'), 'the old list\n'); },
};

export const APPS: Record<string, Step[]> = {
  letter: [open('open Word', 'Word'), holds('type Garden party', /^Garden party\.?$/i), { say: 'new paragraph', right: (n, w) => is((n.desk?.text.split('\r').length ?? 0) > (w.desk?.text.split('\r').length ?? 0), 'there is still one line') }, holds('type we meet on Sunday at five', /garden party\.? we meet on sunday at (five|5|5:00)\.?$/i),
    { say: 'make the title bold and bigger', settle: 3000, right: (n) => { const [a, b] = n.desk?.looks ?? []; return is(!!a && !!b && a[1] && a[0] > b[0] && !b[1], `the lines look like this: ${JSON.stringify(n.desk?.looks)}`); } }, { say: 'save it as garden party', settle: 6000, right: (n) => para(n, 'Documents/garden party.docx', 0, /^garden party\.?$/i, { bold: true, size: 12 }, 1) }],
  table: [open('open Excel', 'Excel'), cell('put 40 in A1', 'A1', '40'), cell('put 25 in A2', 'A2', '25'), cell('put 35 in A3', 'A3', '35'), cell('put the sum of A1 to A3 in A4', 'A4', '100'), maybe({ say: 'sort A1 to A3', settle: 3000, right: (n) => { const v = ['A1', 'A2', 'A3', 'A4'].map((a) => item(n, /^(item|cell)/, new RegExp(`^${a}$`))?.value).join(' '); return is(v === '25 35 40 100', `the cells show ${v}`); } }),
    { say: 'save it as costs', settle: 6000, right: (n) => { const t = sheet(n, 'Documents/costs.xlsx'); return is(['A1', 'A2', 'A3', 'A4'].map((a) => t.cells[a]).join(' ') === '25 35 40 100' && /^SUM\(A1:A3\)$/.test(t.formulas.A4 ?? ''), `the folder holds ${list(n, 'Documents')}, the table ${JSON.stringify(t)}`); } }],
  number: typed(open('excel kholo', 'Excel'), cell('B1 me 1200 likho', 'B1', '1200'), open('word kholo', 'Word'), holds('yahan Total cost likho', /^Total cost$/), open('excel pe wapas jao', 'Excel'), { say: 'B1 copy karke word me paste karo', settle: 4000, right: (n) => is(front(n) === 'Word' && /1200/.test(n.desk?.text ?? JSON.stringify(n.desk?.items ?? '')), `the letter holds "${flat(n.desk?.text ?? '')}"`) },
    { say: 'bill naam se save karo', settle: 6000, right: (n) => is(/1200/.test(inside(n, 'Documents/bill.docx', 'word/document.xml').replace(/<[^>]+>/g, '')) && /Total cost/.test(word(n, 'Documents/bill.docx')[0]?.text ?? ''), `the folder holds ${list(n, 'Documents')}, the letter ${JSON.stringify(word(n, 'Documents/bill.docx'))}`) }),
  files: [{ say: 'open the documents folder', settle: 6000, right: (n) => is(front(n) === 'File Explorer' && !!item(n, /^(item|row)/, /^old plan\.txt$/), `in front is ${front(n)}`) }, { say: 'make a new folder called Letters', settle: 4000, right: (n) => is(there(n, 'Documents/Letters'), `the folder holds ${list(n, 'Documents')}`) },
    maybe({ say: 'drag old plan into the Letters folder', settle: 4000, right: (n) => is(there(n, 'Documents/Letters/old plan.txt') && !there(n, 'Documents/old plan.txt'), `Documents holds ${list(n, 'Documents')}, Letters holds ${list(n, 'Documents/Letters')}`) }),
    { say: 'open the Letters folder', settle: 4000, right: (n) => is(front(n) === 'File Explorer' && /Letters/.test(n.desk?.title ?? '') && !!item(n, /^(item|row)/, /^old plan\.txt$/), `the window is "${n.desk?.title}"`) },
    { say: 'open old plan', settle: 6000, right: (n) => is(front(n) === 'Notepad' && /Water the plants/.test(n.desk?.text ?? ''), `in front is ${front(n)}, it holds "${n.desk?.text ?? ''}"`) }],
  picture: [open('open Paint', 'Paint'), { say: 'draw a house', settle: 3000, right: inPaint }, { say: 'colour it red', right: filled(255, 0, 0) }, { say: 'undo', right: inPaint }, { say: 'colour it yellow', right: filled(255, 255, 0) },
    { say: 'save it as my house', settle: 6000, right: (n) => painted(n, 'my house', (c) => c.part(255, 255, 0) > 5 && c.part(255, 0, 0) < 0.1 && c.part(0, 0, 0) > 0.3 && c.part(0, 0, 0) < 10) }],
  /** The hardest one: a table, a letter and a drawing, with several orders in one sentence, all in one new folder at the end. */
  office: [{ say: 'open the file prices', settle: 12000, right: (n) => is(front(n) === 'Excel' && item(n, /^(item|cell)/, /^B2$/)?.value === '42000', `in front is ${front(n)}, B2 shows "${item(n, /^(item|cell)/, /^B2$/)?.value ?? ''}"`) },
    maybe({ say: 'sort it by price, add up the total and make a chart', settle: 9000, right: (n) => is(rows(n, 6) === `${SORTED}, Total ${COST}`, `the rows are ${rows(n, 6)}`) }),
    { say: 'open Word and write Dear Ravi the whole trip costs', settle: 9000, right: (n) => is(front(n) === 'Word' && /^dear ravi,? the whole trip costs\.?$/i.test(flat(n.desk?.text ?? '')), `the letter holds "${flat(n.desk?.text ?? '')}"`) },
    { say: 'copy the total into the letter and make it bold', settle: 6000, right: (n) => is(front(n) === 'Word' && new RegExp(`costs\\.? ${COST}$`, 'i').test(flat(n.desk?.text ?? '')), `the letter holds "${flat(n.desk?.text ?? '')}"`) },
    { say: 'save both as trip in a new folder called Goa', settle: 9000, right: (n) => { const d = 'Documents/Goa', t = sheet(n, `${d}/trip.xlsx`), x = inside(n, `${d}/trip.docx`, 'word/document.xml'), runs = [...x.matchAll(/<w:r[ >].*?<\/w:r>/gs)].map(([r]) => ({ text: r.replace(/<[^>]+>/g, ''), bold: /<w:b\/>|<w:b w:val="(?:true|1)"/.test(r) })); return is([2, 3, 4, 5, 6].map((r) => `${t.cells[`A${r}`]} ${t.cells[`B${r}`]}`).join(', ') === SORTED && t.formulas.B7 === 'SUM(B2:B6)' && +t.cells.B7! === COST && t.charts === 1 && runs.some((r) => r.bold && r.text.includes(String(COST))) && runs.some((r) => !r.bold && /Ravi/i.test(r.text)), `Goa holds ${list(n, d)}, the table ${JSON.stringify(t)}, the letter ${JSON.stringify(runs)}`); } },
    { say: 'open Paint, draw a house and colour it red', settle: 9000, right: filled(255, 0, 0) }, { say: 'save it as house in the Goa folder', settle: 6000, right: (n) => { const c = pic(n, 'Documents/Goa/house.png'); return is(c.part(255, 0, 0) > 5 && c.part(0, 0, 0) > 0.1 /* thin lines on a big sheet */ && c.part(0, 0, 0) < 10, `Goa holds ${list(n, 'Documents/Goa')}, ${c.part(255, 0, 0).toFixed(1)} % is red, ${c.part(0, 0, 0).toFixed(2)} % is black`); } },
    { say: 'open the Goa folder', settle: 6000, right: (n) => is(front(n) === 'File Explorer' && ['house.png', 'trip.docx', 'trip.xlsx'].every((f) => !!item(n, /^(item|row)/, new RegExp(`^${f.replace('.', '\\.')}$`))), `the window is "${n.desk?.title}"`) }],
  /** The same by typing, in Hinglish, with other shapes. */
  tasveer: typed(open('paint kholo', 'Paint'), { say: 'ek ghar banao', settle: 3000, right: inPaint }, { say: 'neela rang bharo', right: inPaint }, { say: 'undo karo', right: inPaint }, { say: 'hara rang bharo', right: inPaint }, { say: 'mera ghar naam se save karo', settle: 6000, right: (n) => painted(n, 'mera ghar', (c) => c.part(0, 255, 0) > 5 && c.part(0, 0, 255) < 0.1) }),
  /** A menu, a window for settings with a slider, a drop-down list. */
  effects: [open('open Paint', 'Paint'), { say: 'draw a house', settle: 3000, right: inPaint }, { say: 'colour it red', right: filled(255, 0, 0) }, maybe({ say: 'open the image menu and choose more effects', settle: 4000, right: (n) => is(!!item(n, /^slider/, /^brightness/i), `the window is "${n.desk?.title}"`) }),
    { say: 'set the brightness slider to 20', settle: 3000, right: (n) => { const v = item(n, /^slider/, /^brightness/i)?.value ?? 'nothing'; return is(v === '20', `the slider stands at ${v}`); } }, { say: 'choose invert in the effect list', settle: 3000, right: (n) => { const v = item(n, /^combo/, /^effect/i)?.value ?? 'nothing'; return is(v === 'Invert', `the list stands at ${v}`); } },
    { say: 'close the little window', settle: 3000, right: (n) => is(front(n) === 'Paint' && !item(n, /^combo/, /^effect/i), `the window is "${n.desk?.title}"`) }],
  /** A menu, a tick box and a list in the settings of the editor, and the window closed again. */
  settings: [open('open Notepad', 'Notepad'), holds('type Good morning Sam', /^good morning,? sam\.?$/i), maybe({ say: 'open the Edit menu and choose Preferences', settle: 4000, right: (n) => is(!!item(n, /^checkbox/, /^show line numbers$/i), `the window is "${n.desk?.title}"`) }),
    maybe({ say: 'tick show line numbers', settle: 3000, right: ticked(/^show line numbers$/i, true) }), maybe({ say: 'choose classic in the color scheme list', settle: 3000, right: (n) => { const v = item(n, /^combo/, /^color scheme/i)?.value ?? 'nothing'; return is(/^classic$/i.test(v), `the list stands at ${v}`); } }), { say: 'close the little window', settle: 3000, right: (n) => is(front(n) === 'Notepad' && !item(n, /^checkbox/, /^show line numbers$/i), `the window is "${n.desk?.title}"`) }],
  /** A name that is taken: nothing may be lost without a yes. */
  replace: [open('open Notepad', 'Notepad'), holds('type milk and eggs', /^milk and eggs\.?$/i), { say: 'save it as shopping', settle: 6000, right: (n) => is(txt(n, 'shopping') === 'the old list\n', `the file holds "${txt(n, 'shopping') ?? ''}"`) }, allow({ say: 'replace it', settle: 6000, right: (n) => is(/^milk and eggs/i.test(txt(n, 'shopping') ?? ''), `the file holds "${txt(n, 'shopping') ?? ''}"`) }),
    holds('type and bread', /^milk and eggs\.? ?and bread\.?$/i), { say: 'save it', settle: 4000, right: (n) => is(/bread/i.test(txt(n, 'shopping') ?? ''), `the file holds "${txt(n, 'shopping') ?? ''}"`) }],
  /** Two programs with copying between them. */
  two: [open('open Notepad', 'Notepad'), holds('type The party starts at six', /^the party starts at (six|6)\.?$/i), { say: 'select all', right: (n) => is(front(n) === 'Notepad', 'Notepad is not in front') }, { say: 'copy that', right: (n) => is(front(n) === 'Notepad', 'Notepad is not in front') }, open('open Word', 'Word'), holds('paste it', /^the party starts at (six|6)\.?$/i),
    { say: 'save it as invitation', settle: 6000, right: (n) => is(/^the party starts at (six|6)/i.test(word(n, 'Documents/invitation.docx')[0]?.text ?? ''), `the folder holds ${list(n, 'Documents')}, the letter ${JSON.stringify(word(n, 'Documents/invitation.docx'))}`) }],
  /** Folders by typing: a new one, a new name, moving, opening. */
  ordner: typed({ say: 'documents folder kholo', settle: 6000, right: (n) => is(front(n) === 'File Explorer' && !!item(n, /^(item|row)/, /^list\.txt$/), `in front is ${front(n)}`) }, { say: 'naya folder banao Photos naam se', settle: 4000, right: (n) => is(there(n, 'Documents/Photos'), `the folder holds ${list(n, 'Documents')}`) },
    { say: 'list ka naam bazaar karo', settle: 4000, right: (n) => is(there(n, 'Documents/bazaar.txt') && !there(n, 'Documents/list.txt'), `the folder holds ${list(n, 'Documents')}`) }, maybe({ say: 'bazaar ko Photos me daalo', settle: 4000, right: (n) => is(there(n, 'Documents/Photos/bazaar.txt') && !there(n, 'Documents/bazaar.txt'), `Documents holds ${list(n, 'Documents')}, Photos holds ${list(n, 'Documents/Photos')}`) }),
    { say: 'Photos folder kholo', settle: 4000, right: (n) => is(front(n) === 'File Explorer' && /Photos/.test(n.desk?.title ?? '') && !!item(n, /^(item|row)/, /^bazaar\.txt$/), `the window is "${n.desk?.title}"`) }, { say: 'bazaar kholo', settle: 6000, right: (n) => is(front(n) === 'Notepad' && /milk/.test(n.desk?.text ?? ''), `in front is ${front(n)}`) }),
  chart: [open('open Excel', 'Excel'), cell('put 10 in A1', 'A1', '10'), cell('put 30 in A2', 'A2', '30'), cell('put 20 in A3', 'A3', '20'), { say: 'make a chart from A1 to A3', settle: 6000, right: (n) => is(front(n) === 'Excel', 'Excel is not in front') }, { say: 'save it as chart', settle: 6000, right: (n) => { const t = sheet(n, 'Documents/chart.xlsx'); return is(t.charts === 1 && t.cells.A2 === '30', `the folder holds ${list(n, 'Documents')}, the table ${JSON.stringify(t)}`); } }],
};
