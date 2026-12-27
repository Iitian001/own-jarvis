/** A table as other programs put it on the clipboard: Rich Text and HTML. PowerPoint, Word and LibreOffice make a real table of it when it is pasted. */
const rtfText = (s: string): string => [...s.replace(/\s+/g, ' ')].map((c) => (/[\\{}]/.test(c) ? `\\${c}` : c < '\u0080' ? c : Array.from({ length: c.length }, (_, i) => { const n = c.charCodeAt(i); return `\\u${n > 32767 ? n - 65536 : n}?`; }).join(''))).join('');
const htmlText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export type Rows = string[][];
const wide = (rows: Rows): number => Math.max(...rows.map((r) => r.length)), full = (rows: Rows): Rows => rows.map((r) => Array.from({ length: wide(rows) }, (_, i) => r[i] ?? ''));
export function rtfTable(rows: Rows): string {
  const w = Math.floor(9000 / wide(rows)), line = (r: string[], head: boolean): string => `\\trowd\\trgaph108${r.map((_, i) => `\\cellx${w * (i + 1)}`).join('')}${r.map((c) => `\\pard\\intbl ${head ? `{\\b ${rtfText(c)}}` : rtfText(c)}\\cell`).join('')}\\row`;
  return `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Calibri;}}${full(rows).map((r, i) => line(r, i === 0)).join('\n')}\\pard}`;
}
/** Windows wants to know at which byte the piece begins and ends. */
export function htmlTable(rows: Rows): string {
  const a = '<html><body><!--StartFragment-->', z = '<!--EndFragment--></body></html>', t = `<table>${full(rows).map((r, i) => `<tr>${r.map((c) => (i ? `<td>${htmlText(c)}</td>` : `<th>${htmlText(c)}</th>`)).join('')}</tr>`).join('')}</table>`, n = (k: number): string => String(k).padStart(10, '0'), head = (...k: number[]): string => `Version:0.9\r\nStartHTML:${n(k[0]!)}\r\nEndHTML:${n(k[1]!)}\r\nStartFragment:${n(k[2]!)}\r\nEndFragment:${n(k[3]!)}\r\n`, h = head(0, 0, 0, 0).length, b = (s: string): number => Buffer.byteLength(s);
  return head(h, h + b(a + t + z), h + b(a), h + b(a + t)) + a + t + z;
}
