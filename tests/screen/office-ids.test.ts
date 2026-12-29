/** Word and Excel by AutomationId, with read-back. Linux runs these on a pretend desktop. Real Office on Windows cannot be proven here. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Look } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { defineModule } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { instant, type Ctx } from '../../server/fastlane/grammar.ts';
import { windowNames } from '../../server/fastlane/grammar.ts';
import { findByAutomationId } from '../../server/screen/automation-id.ts';
import { controlOf } from '../../server/screen/control.ts';
import { refuseCom } from '../../server/screen/hands.ts';
import { cell, formulaBar, matches, nameBox, officeApp, readBack, ribbon, wordDoc } from '../../server/screen/office.ts';
import { review, type Policy } from '../../server/screen/review.ts';
import { screenModule } from '../../server/screen/module.ts';
import { nothing, type Found, type Step } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const look = (app: string, title: string, controls: Look['controls']): Look => ({ epoch: 1, at: 0, lane: 'desktop', app, title, controls });
const c = (ref: string, role: string, name: string, automationId?: string, value?: string): Look['controls'][number] => ({ ref, role, name, ...(automationId ? { automationId, aid: automationId } : {}), ...(value !== undefined ? { value } : {}), box: [0, 0, 10, 10] });

const PRESS = 16;
const wordWin = (d: FakeDesk, text = '') => {
  const doc = { ...d.edit('Document', text), role: 'document', aid: 'Document' };
  const size = { ...d.edit('Schriftgrad', '11'), role: 'combo', aid: 'FontSize' };
  const bold = d.btn('Fett', (x) => { const b = x.front!.ctl.find((k) => k.aid === 'Bold'); if (b) b.state = b.state === 'ticked' ? '' : 'ticked'; }, 'button', PRESS, 'Bold');
  return d.win('winword.exe', 'Brief - Word', [doc, size, bold, d.btn('Speichern', undefined, 'button', PRESS, 'FileSave'), d.btn('Schließen', (x) => { x.effects.push('closed-word'); }, 'button', PRESS, 'FileClose'), d.btn('Makros', (x) => { x.effects.push('macro'); }, 'button', PRESS, 'Macros'), d.btn('Start', undefined, 'button', PRESS, 'TabHome')]);
};
const excelWin = (d: FakeDesk, cells: Record<string, string> = {}) => {
  let at = 'A1';
  const box = { ...d.edit('Namenfeld', at), aid: 'NameBox' };
  const bar = { ...d.edit('Bearbeitungsleiste', cells[at] ?? ''), aid: 'FormulaBar' };
  const grid = ['A1', 'B4', ...Object.keys(cells)].filter((id, i, a) => a.indexOf(id) === i).map((id) => ({ id: ++d.seq, role: 'dataitem', name: id, aid: id, value: cells[id] ?? '', flags: 0 }));
  const w = d.win('excel.exe', 'Mappe1 - Excel', [box, bar, ...grid, d.btn('Fett', undefined, 'button', PRESS, 'Bold'), d.btn('Speichern', undefined, 'button', PRESS, 'FileSave')]);
  d.web = {
    open() {},
    key(keys: string) {
      if (!/^enter$/i.test(keys) || d.front !== w) return false;
      if (w.focus === box.id) { at = (box.value ?? 'A1').toUpperCase(); box.value = at; bar.value = cells[at] ?? grid.find((g) => g.aid === at)?.value ?? ''; d.gen++; return true; }
      if (w.focus === bar.id) { const v = bar.value ?? ''; cells[at] = v; const g = w.ctl.find((k) => k.aid === at); if (g) g.value = v; d.gen++; return true; }
      return false;
    },
  };
  return w;
};

test('Word and Excel ribbon and document controls are found by AutomationId when the name is not English', () => {
  const w = look('winword.exe', 'Brief - Word', [c('d1', 'document', 'Dokument', 'Document', 'Hallo'), c('d2', 'combo', 'Schriftgrad', 'FontSize', '12'), c('d3', 'button', 'Speichern', 'FileSave'), c('d4', 'button', 'Fett', 'Bold')]);
  assert.equal(officeApp(w), 'word');
  assert.equal(wordDoc(w)?.automationId, 'Document');
  assert.equal(ribbon(w, 'FileSave')?.name, 'Speichern');
  assert.equal(findByAutomationId(w, 'FontSize').hit?.name, 'Schriftgrad');
  const x = look('excel.exe', 'Mappe1 - Excel', [c('d1', 'edit', 'Namenfeld', 'NameBox', 'B4'), c('d2', 'edit', 'Bearbeitungsleiste', 'FormulaBar', '42'), c('d3', 'dataitem', 'B4', 'B4', '42')]);
  assert.equal(officeApp(x), 'excel');
  assert.equal(nameBox(x)?.automationId, 'NameBox');
  assert.equal(formulaBar(x)?.value, '42');
  assert.equal(cell(x, 'B4')?.value, '42');
  assert.equal(readBack(x, { cell: 'B4' }), '42');
  assert.equal(matches(w, 'Hallo'), true);
  assert.equal(matches(w, ' other'), false);
});

test('two controls with the same Office AutomationId are never guessed between', () => {
  const two = look('winword.exe', 'Word', [c('d1', 'button', 'Speichern', 'FileSave'), c('d2', 'button', 'Save as', 'FileSave')]);
  assert.equal(ribbon(two, 'FileSave'), undefined);
  assert.equal(wordDoc(look('winword.exe', 'Word', [c('d1', 'document', 'A', 'Document'), c('d2', 'document', 'B', 'Document')])), undefined);
});

test('COM, macros, and quitting other workbooks are refused in code', () => {
  assert.equal(refuseCom({ progid: 'Excel.Application', path: [['call', 'Quit']] }).err, 'office_com');
  assert.equal(refuseCom({ progid: 'Word.Application', path: [['get', 'Documents']] }).err, 'office_com');
  assert.match(read('server/fastlane/office.ts'), /No COM/);
  assert.doesNotMatch(read('server/fastlane/office.ts'), /hands\.ask\(['"]com['"]\)|progid/);
  assert.doesNotMatch(read('server/screen/office.ts'), /ask\(['"]com['"]\)/);
  const P: Policy = { ownerText: 'run macro', by: 'owner', ownPort: 1 };
  const fact = (name: string, app: string, aid?: string): Found => ({ ...nothing('desktop', app, 'Book'), role: 'button', name, labels: [name], opaque: false, id: '1', ...(aid ? { automationId: aid } : {}) });
  assert.equal(review({ do: 'press', at: { automationId: 'Macros' } }, fact('Makros', 'excel.exe', 'Macros'), P).level, 'block');
  assert.equal(review({ do: 'keys', chord: 'alt+f8' }, { ...fact('', 'winword.exe'), editable: true, role: 'document' }, P).level, 'block');
  assert.equal(review({ do: 'press', at: { automationId: 'FileClose' } }, fact('Schließen', 'excel.exe', 'FileClose'), P).level, 'ask');
});

test('overwrite, send and delete in Office still ask, tied to that exact action', () => {
  const P: Policy = { ownerText: 'type hello in word', by: 'owner', ownPort: 1 };
  const field = (o: Partial<Found>): Found => ({ ...nothing('desktop', 'winword.exe', 'Brief - Word'), role: 'document', name: 'Document', labels: ['Document'], editable: true, opaque: false, id: '1', automationId: 'Document', ...o });
  assert.equal(review({ do: 'type', into: { automationId: 'Document' }, text: 'hello', replace: true }, field({ value: '' }), P).level, 'go');
  const over = review({ do: 'type', into: { automationId: 'Document' }, text: 'hello', replace: true }, field({ value: 'old letter' }), P);
  assert.equal(over.level, 'ask'); if (over.level === 'ask') assert.match(over.why, /overwrite/);
  assert.equal(review({ do: 'press', at: { name: 'Send' } }, { ...field({}), role: 'button', name: 'Send', labels: ['Send'], editable: false }, P).level, 'ask');
  assert.equal(review({ do: 'press', at: { name: 'Delete' } }, { ...field({}), role: 'button', name: 'Delete', labels: ['Delete'], editable: false, app: 'excel.exe' }, P).level, 'ask');
  const save = review({ do: 'press', at: { automationId: 'FileSave' } }, { ...field({}), role: 'button', name: 'Save', labels: ['Save'], editable: false }, P);
  assert.equal(save.level, 'ask');
});

async function rig() {
  const d = new FakeDesk(); let ctx!: ModuleContext;
  const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), defineModule({ id: 'fakes', register() {} }), fastlane]);
  const ctl = controlOf(ctx.services)!; await ctl.start(); await ctl.desktop.apps(); ctl.pageWaitMs = 800;
  const conv = 'c1'; ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
  const say = (text: string) => ctx.services.get('fastlane').tryHandle({ text, conversationId: conv, source: 'typed', signal: new AbortController().signal });
  return { d, app, say, ctl };
}

test('typing in Word reads the document back, and a mismatch is not Done', async () => {
  const r = await rig(); try {
    wordWin(r.d);
    const ok = await r.say('type Hello office in word'); assert.ok(ok.handled && ok.ok, JSON.stringify(ok)); assert.equal(r.d.front!.ctl.find((x) => x.aid === 'Document')?.value, 'Hello office');
  } finally { await r.app.close(); }
  const bad = await rig(); try {
    wordWin(bad.d);
    const orig = bad.d.do.bind(bad.d);
    bad.d.do = async (steps, m) => { const out = await orig(steps, m); const doc = bad.d.front?.ctl.find((x) => x.aid === 'Document'); if (doc && steps.some((s) => s.do === 'set' || s.do === 'type')) doc.value = 'wrong'; return out; };
    const x = await bad.say('type Hello office in word'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished/); assert.doesNotMatch(x.say ?? '', /^Done/);
  } finally { await bad.app.close(); }
});

test('Excel puts a value in B4 by Name Box and formula bar, then reads it back', async () => {
  const r = await rig(); try {
    excelWin(r.d);
    const ok = await r.say('put 42 in cell B4 in excel'); assert.ok(ok.handled && ok.ok, JSON.stringify(ok));
    assert.equal(r.d.front!.ctl.find((x) => x.aid === 'B4')?.value, '42');
    assert.equal(r.d.front!.ctl.find((x) => x.aid === 'FormulaBar')?.value, '42');
  } finally { await r.app.close(); }
  const bad = await rig(); try {
    excelWin(bad.d);
    const orig = bad.d.do.bind(bad.d);
    bad.d.do = async (steps, m) => { const out = await orig(steps, m); const bar = bad.d.front?.ctl.find((x) => x.aid === 'FormulaBar'); if (bar && steps.some((s) => s.do === 'set')) bar.value = 'nope'; return out; };
    const x = await bad.say('put 42 in cell B4 in excel'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished/);
  } finally { await bad.app.close(); }
});

test('adding to a letter that says something: the owner\'s own words go to its end and nothing is lost; with the setting off it asks, and no leaves it alone', async () => {
  const r = await rig(); try {
    wordWin(r.d, 'old letter'); const text = (): string | undefined => r.d.front!.ctl.find((c) => c.aid === 'Document')?.value;
    r.app.core.settings.ownerPatch({ asks: { few: false } }); const q = autoAnswer(r.app, false); const x = await r.say('type Hello office in word');
    assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.equal(q.length, 1); assert.match(q[0]!.preview, /Hello office|old letter/i); assert.equal(text(), 'old letter');
    r.app.core.settings.ownerPatch({ asks: { few: true } }); const y = await r.say('type Hello office in word'); assert.ok(y.handled && y.ok, JSON.stringify(y)); assert.equal(q.length, 1); assert.match(text() ?? '', /^old letter\s*Hello office$/); q.off();
  } finally { await r.app.close(); }
});

test('macros are refused, and another workbook is not closed', async () => {
  const r = await rig(); try {
    const other = r.d.win('excel.exe', 'Other - Excel', []);
    excelWin(r.d);
    const x = await r.say('run the macro'); assert.ok(x.handled && !x.ok); assert.match(x.say ?? '', /macro/i); assert.deepEqual(r.d.effects, []);
    const y = await r.say('close all other workbooks'); assert.ok(y.handled && !y.ok); assert.match(y.say ?? '', /workbook/i);
    assert.ok(r.d.wins.some((w) => w.hwnd === other.hwnd), 'the other workbook stays open');
  } finally { await r.app.close(); }
});

test('instant sentences for Word and Excel stay on the office path', () => {
  const WORD = { hwnd: '2', app: 'winword.exe', names: windowNames('winword.exe', 'Letter - Word') };
  const XL = { hwnd: '3', app: 'excel.exe', names: windowNames('excel.exe', 'Book1 - Excel') };
  const ctx = (open: Ctx['open']): Ctx => ({ apps: ['Word', 'Excel'], open, people: () => [], files: [] });
  const h = instant('type Hello in word', ctx([WORD])); assert.ok(h?.kind === 'do' && h.acts[0] && 'act' in h.acts[0] && h.acts[0].act === 'type');
  const c = instant('put 42 in B4', ctx([XL])); assert.ok(c?.kind === 'do' && c.acts[0] && 'cell' in c.acts[0] && c.acts[0].cell === 'B4');
  const m = instant('run macro1', ctx([XL])); assert.ok(m?.kind === 'do' && m.acts[0]?.do === 'officeBan');
});

test('"type ... in word" adds at the end and never replaces, also in a long document and in one the list shows no text of', async () => {
  const long = 'word '.repeat(80).trim();
  for (const old of ['my thesis', long, `${long} new words ${long}`]) { const r = await rig(); try {
    wordWin(r.d, old); const q = autoAnswer(r.app, true), x = await r.say('type new words in word'); q.off(); assert.ok(x.handled && x.ok, JSON.stringify(x));
    assert.equal(r.d.front!.ctl.find((c) => c.aid === 'Document')?.value, `${old} new words`); assert.ok(q.every((a) => !/overwrite/.test(a.preview)));
  } finally { await r.app.close(); } }
  for (const [fieldTells, letterTells] of [[true, false], [false, true] /* the newest Word, 28 Dec 2026 */, [false, false]]) { const readable = fieldTells || letterTells, r = await rig(); try { // Word itself: no text in the list of controls; the window is asked, or nothing tells
    const w = wordWin(r.d, 'my thesis'), doc = w.ctl[0]!, real = r.d.ask.bind(r.d); r.d.ask = async (op, m) => { const a = await real(op, m); if (op === 'list') for (const i of a.items ?? []) if (i[1] === 'document') i[3] = ''; if (op === 'fact' && a.item?.[1] === 'document') a.item[3] = ''; if (op === 'text' && !letterTells) return { err: 'unreadable' }; if (op === 'fact' && !fieldTells) a.fields = a.fields.filter((y: string[]) => y[0] !== 'Document'); return a; };
    const x = await r.say('type new words in word'); assert.match(doc.value!, /^my thesis ?new words$/); assert.ok(x.handled); assert.equal(x.ok, readable, JSON.stringify(x)); if (!readable) assert.match(x.say ?? '', /cannot read the Word document back, so please check/);
  } finally { await r.app.close(); } }
});
