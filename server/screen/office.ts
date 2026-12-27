/** Word and Excel controls by cached AutomationId. Names change with language; these ids stay the same within a version.
 * After a change the value is read back. COM, macros, and quitting other workbooks are not used. */
import type { Control, Look } from '../../shared/index.ts';
import { CELL_ID, findByAutomationId } from './automation-id.ts';
import { norm } from './review.ts';

export type OfficeApp = 'word' | 'excel';

const APP: Record<OfficeApp, RegExp> = { word: /^(winword|word)(\.exe)?$/i, excel: /^excel(\.exe)?$/i };
const TITLE: Record<OfficeApp, RegExp> = { word: /\b(microsoft )?word\b/i, excel: /\b(microsoft )?excel\b/i };

export const officeApp = (l: { app: string; title?: string }): OfficeApp | undefined => {
  if (APP.word.test(l.app)) return 'word'; if (APP.excel.test(l.app)) return 'excel';
  return TITLE.word.test(l.title ?? '') && /winword|word/i.test(l.app) ? 'word' : TITLE.excel.test(l.title ?? '') && /excel/i.test(l.app) ? 'excel' : undefined;
};

const ids = (c: Control): string => c.automationId ?? c.aid ?? '';
const one = (l: Look, want: string[], o: { type?: boolean } = {}): Control | undefined => {
  for (const id of want) { const m = findByAutomationId(l, id, o); if (m.hit) return m.hit; if (m.many) return undefined; }
  return undefined;
};
const named = (l: Look, re: RegExp, role?: RegExp): Control | undefined => {
  const hit = l.controls.filter((c) => re.test(norm(c.name)) && (!role || role.test(c.role)));
  return hit.length === 1 ? hit[0] : undefined;
};

/** Ribbon button by AutomationId. Never a guess between two. */
export function ribbon(l: Look, id: string): Control | undefined {
  return findByAutomationId(l, id).hit ?? (id === 'Underline' ? findByAutomationId(l, 'UnderlineGallery').hit : undefined); // Word's own list of commands calls it so
}

/** Word document body. Prefer AutomationId; otherwise the one document control. */
export function wordDoc(l: Look): Control | undefined {
  if (officeApp(l) !== 'word') return undefined;
  return one(l, ['Document', 'Body'], { type: true })
    ?? (() => { const d = l.controls.filter((c) => /^document\b/.test(c.role) && !c.secret); return d.length === 1 ? d[0] : undefined; })();
}

/** Excel Name Box: type a cell address here, then Enter. */
export function nameBox(l: Look): Control | undefined {
  if (officeApp(l) !== 'excel') return undefined;
  return one(l, ['NameBox', 'Box'], { type: true }) ?? named(l, /^(name box|namenfeld|cuadro de nombres)$/i, /^(edit|combo|textbox)/);
}

/** Excel formula bar: the value of the selected cell is read back from here. */
export function formulaBar(l: Look): Control | undefined {
  if (officeApp(l) !== 'excel') return undefined;
  return one(l, ['FormulaBar'], { type: true }) ?? named(l, /^(formula bar|bearbeitungsleiste|barra de f[oó]rmulas)$/i, /^(edit|combo|textbox|document)/);
}

/** The field inside a cell, there only while the cell is open for writing (F2). It has no name, and the Excel of today reads and writes there; its old formula bar may take no words from outside. */
export const cellEdit = (l: Look): Control | undefined => { if (officeApp(l) !== 'excel') return undefined; const all = l.controls.filter((c) => ids(c) === 'CellEdit' && /^(edit|document|textbox)\b/.test(c.role)); return all.length === 1 ? all[0] : undefined; };

/** Excel cell by its AutomationId (the cell name). */
export function cell(l: Look, addr: string): Control | undefined {
  const a = addr.trim().toUpperCase(); if (!CELL_ID.test(a) || officeApp(l) !== 'excel') return undefined;
  return findByAutomationId(l, a).hit;
}

export function fontSize(l: Look): Control | undefined {
  return one(l, ['FontSize'], { type: true }) ?? ribbon(l, 'FontSize');
}

const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
const holds = (got: string, want: string): boolean => {
  const v = flat(got), t = flat(want); if (!t) return v === '';
  if (v === t || v.endsWith(t) || v.includes(t)) return true;
  const cut = v.replace(/(…|\.\.\.)$/, ''); return cut !== v && cut.length > 20 && t.startsWith(cut.trimEnd());
};

const figure = (s: string): string | undefined => { const x = s.replace(/[\s\u00a0,₹$€£]/g, ''); return /^[+-]?(\d+\.?\d*|\.\d+)%?$/.test(x) ? x : undefined; };
/** The whole value of a cell: "112" is not "12". Excel shows a number in its own way ("1,200.00") and may round it. */
const same = (got: string, want: string): boolean => {
  const v = flat(got), t = flat(want), a = figure(v), b = figure(t); if (v === t) return true;
  if (a && b) return a.endsWith('%') === b.endsWith('%') && (parseFloat(a) === parseFloat(b) || parseFloat(parseFloat(b).toFixed((a.split('.')[1] ?? '').replace('%', '').length)) === parseFloat(a));
  const cut = v.replace(/(…|\.\.\.)$/, ''); return cut !== v && cut.length > 20 && t.startsWith(cut.trimEnd());
};

/** What Word shows in the document, or Excel in the formula bar / named cell. */
export function readBack(l: Look, o: { cell?: string } = {}): string | undefined {
  const app = officeApp(l); if (!app) return undefined;
  if (app === 'word') { const d = wordDoc(l); return d ? (d.value ?? d.name) : undefined; }
  if (o.cell) { const c = cell(l, o.cell); if (c && (c.value ?? '') !== '') return c.value; }
  const bar = formulaBar(l); if (bar) return bar.value ?? '';
  if (o.cell) return cell(l, o.cell)?.value;
  return undefined;
}

/** True when a fresh look shows the asked-for text. */
export function matches(l: Look, want: string, o: { cell?: string; font?: boolean } = {}): boolean {
  if (o.font) { const f = fontSize(l); return !!f && holds(f.value ?? f.name, want); }
  const got = readBack(l, o); return got !== undefined && (o.cell ? same : holds)(got, want);
}

export const cellAddr = (s: string): string | undefined => { const a = s.trim().toUpperCase(); return CELL_ID.test(a) ? a : undefined; };

/** Macros, Visual Basic, and quitting a workbook. */
export const MACRO = /\b(macros?|visual basic|vba|run macro|record macro)\b/i;
export const QUIT_BOOK = /^(close|fileclose|close workbook|quit)$/i;

export function refusesMacro(name: string, aid = ''): boolean {
  return MACRO.test(name) || /^(Macros|MacroRecord|VisualBasic|RunMacro)$/i.test(aid);
}
