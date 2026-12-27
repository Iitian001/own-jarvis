/** Work inside a program with the mouse: what a sentence means, and what then really happens on the pretend desk. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { instant, windowNames, type Ctx } from '../../server/fastlane/grammar.ts';
import { cells } from '../../server/fastlane/works.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { review } from '../../server/screen/review.ts';
import { nothing, type By } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk, type Ctl } from '../screen/fake-desk.ts';

const win = (hwnd: string, app: string, title: string): Ctx['open'][number] => ({ hwnd, app, names: windowNames(app, title) });
const PAD = win('1', 'notepad.exe', 'Untitled - Notepad'), WORD = win('2', 'winword.exe', 'Letter - Word'), DIR = win('3', 'explorer.exe', 'Documents - File Explorer'), WEB = win('4', 'chrome.exe', 'News - Google Chrome'), XL = win('5', 'excel.exe', 'Book1 - Excel'), PAINT = win('6', 'mspaint.exe', 'Untitled - Paint');
const at = (...open: Ctx['open']): Ctx => ({ apps: ['Google Chrome', 'Notepad', 'Calculator', 'Word', 'Excel', 'File Explorer', 'Paint'], open, people: () => [], files: [] });
const got = (s: string, x: Ctx): string => { const h = instant(s, x); return !h ? 'model' : h.kind !== 'do' ? h.kind : h.acts.map((a) => { const { do: d, ...r } = a; return d === 'work' ? JSON.stringify(r).replace(/"what":|["{}]/g, '') : d === 'keys' ? (r as { chord: string }).chord : `${d} ${Object.values(r).join(' ')}`.trim(); }).join(', '); };
const all = (x: Ctx, want: string, ...say: string[]): void => assert.deepEqual(say.map((s) => `${s} -> ${got(s, x)}`), say.map((s) => `${s} -> ${want}`));

test('a menu inside a menu, with the names as they were said', () => {
  all(at(PAD), 'menu,path:[View,Line Numbers]', 'open the View menu and choose Line Numbers', 'click on the View menu then Line Numbers', 'in the View menu click Line Numbers', 'View menu me Line Numbers chuno', 'View menu kholo aur Line Numbers dabao');
  all(at(WORD), 'menu,path:[Insert,Shape,Line]', 'open the Insert menu, then Shape, then Line', 'open the Insert menu and choose Shape and then Line'); all(at(), 'model', 'open the View menu and choose Line Numbers');
});
test('right click, tick boxes, lists, sliders, and something dragged onto something', () => {
  all(at(DIR), 'right,on:notes.txt', 'right click on notes.txt', 'right-click notes.txt', 'notes.txt par right click karo'); all(at(DIR), 'right,on:notes.txt,pick:Rename', 'right click on notes.txt and choose Rename', 'notes.txt pe right click karo aur Rename chuno');
  all(at(PAD), 'tick,name:Word Wrap,on:true', 'tick Word Wrap', 'tick the box Word Wrap', 'check the Word Wrap box', 'Word Wrap tick karo', 'Word Wrap ko tick kar do'); all(at(PAD), 'tick,name:Word Wrap,on:false', 'untick Word Wrap', 'uncheck Word Wrap', 'Word Wrap ka tick hatao');
  all(at(PAD), 'choose,item:Dark,list:Theme', 'choose Dark from the Theme list', 'pick Dark in the Theme drop down', 'set the Theme list to Dark', 'Theme list me Dark chuno'); all(at(PAD), 'slide,name:Quality,to:80', 'set the Quality slider to 80', 'move the Quality slider to 80 percent', 'Quality slider 80 par le jao');
  all(at(DIR), 'carry,from:notes.txt,onto:Letters', 'drag notes.txt into the Letters folder', 'drag the file notes.txt to Letters', 'drag and drop notes.txt onto Letters', 'notes.txt ko Letters folder me drag karo');
  all(at(PAD), 'model', 'check my mail', 'check the weather in Pune', 'check if Ravi wrote', 'drag it to the left and close the rest');
});
test('Paint: a shape, with a colour, and only in Paint', () => {
  all(at(PAINT), 'draw,shape:house', 'draw a house', 'draw me a big house', 'ek ghar banao', 'ghar draw karo'); all(at(PAINT), 'draw,shape:circle,colour:Yellow', 'draw a yellow circle', 'ek peela gola banao'); all(at(PAINT), 'fill,colour:Red', 'colour it red', 'color the house red', 'fill it with red', 'paint it red', 'isko laal karo', 'ghar me laal rang bharo');
  all(at(WORD), 'model', 'draw a house'); all(at(PAINT), 'model', 'draw a house and send it to Ravi', 'draw a portrait of my boss');
});
test('Word: a part of the letter and how it looks', () => {
  all(at(WORD), 'paragraph', 'new paragraph', 'new paragraphs'); all(at(WORD), 'look,part:title,bold:true,size:more', 'make the title bold and bigger', 'title ko bold aur bada karo'); all(at(WORD), 'look,part:title,size:20', 'make the title size 20'); all(at(WORD), 'look,part:all,italic:true', 'make everything italic'); all(at(WORD), 'paragraph', 'new paragraph', 'start a new paragraph', 'naya paragraph');
  all(at(WORD), 'mark,part:last', 'select the last line', 'last line select karo'); all(at(PAD), 'mark,part:title', 'select the first line', 'pehli line select karo'); all(at(WEB), 'model', 'make the title bold and bigger');
});
test('Excel: a block of cells, its sum, its order, its chart, and one cell into the letter', () => {
  all(at(XL), 'range,from:A1,to:B4', 'select A1 to B4', 'A1 se B4 tak select karo'); all(at(XL), 'total,from:B2,to:B4,into:B5', 'add up B2 to B4 in B5', 'put the sum of B2 to B4 in B5', 'B2 se B4 tak ka total B5 me likho'); all(at(XL), 'sort,from:A2,to:B4', 'sort A2 to B4', 'A2 se B4 tak sort karo'); all(at(XL), 'sort,from:A2,to:B4,down:true', 'sort A2 to B4 descending', 'sort A2 to B4 largest first');
  all(at(XL), 'chart,from:A1,to:B4', 'make a chart from A1 to B4', 'A1 se B4 tak ka chart banao'); all(at(XL, WORD), 'office excel goto B5, ctrl+c, focus 2, ctrl+end, ctrl+v', 'copy B5 to word', 'copy the number in B5 into the letter', 'B5 copy karke word me paste karo'); all(at(XL), 'model', 'copy B5 to word'); all(at(WORD), 'model', 'sort A2 to B4');
});
test('a small window in the way goes with Escape; "replace it" is a sentence of its own', () => { all(at(PAD), 'esc', 'close the small window', 'dismiss the message', 'close the window in my way', 'chhoti window hatao'); all(at(PAD), 'over', 'replace it', 'yes, replace it', 'overwrite the old file', 'replace karo'); });
test('"open old plan" means something in the folder in front, but only when nothing else has that name', () => { all(at(DIR), 'inside,name:old plan', 'open old plan', 'open the file old plan', 'old plan kholo'); all(at(PAD, DIR), 'model', 'open old plan'); all(at(DIR, PAD), 'front notepad.exe notepad', 'open notepad'); all(at(DIR), 'model', 'open old plan and send it to Ravi'); });
test('the cells of a block', () => { assert.deepEqual(cells('A1', 'B2'), ['A1', 'B1', 'A2', 'B2']); assert.deepEqual(cells('Z1', 'AA1'), ['Z1', 'AA1']); assert.equal(cells('A1', 'A99999').length, 1000); });

/* ---------- on the pretend desk: the real fast lane, the real gate ---------- */
type Desk = { d: FakeDesk; /** the owner's setting for fewer questions */ few(on: boolean): void; asked: string[]; say(s: string): Promise<{ ok: boolean; say: string }> };
async function on(yes: Parameters<typeof autoAnswer>[1], set: (d: FakeDesk) => void, f: (r: Desk) => Promise<void>): Promise<void> {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), asks = autoAnswer(app, yes);
  try {
    const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run(); set(d);
    await f({ d, few: (on) => { app.core.settings.ownerPatch({ asks: { few: on } }); }, get asked() { return asks.map((a) => a.title); }, say: async (text) => { const r = await ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }); return { ok: r.handled && !!r.ok, say: r.handled ? r.say ?? '' : 'not understood' }; } });
  } finally { asks.off(); await app.close(); }
}
/** A window with a menu bar: a press on "View" shows its entries, a press on an entry closes them. */
const menus = (d: FakeDesk): void => {
  const w = d.win('notepad.exe', 'a - Notepad', [d.edit('Text editor', 'hello')]), shut = (): void => { w.ctl = w.ctl.filter((c) => !kids.includes(c)); }, tick = d.btn('Line Numbers', () => { tick.state = tick.state === 'on' ? 'off' : 'on'; d.effects.push(`lines ${tick.state}`); shut(); }, 'checkbox'), kids: Ctl[] = [d.btn('Clear History', () => { d.effects.push('cleared'); shut(); }, 'menuitem'), tick];
  tick.state = 'off'; w.ctl.push(d.btn('View', () => { w.ctl.push(...kids); }, 'menuitem', 8));
};
test('the click on "Allow" closes the menu, as every click elsewhere does: it is opened again, and only the very same entry is pressed', async () => {
  for (const back of ['same', 'other name', 'same name, but new'] as const) {
    let shut = (): void => {}; const set = (d: FakeDesk): void => {
      const w = d.win('notepad.exe', 'a - Notepad', [d.edit('Text editor', 'hello')]), make = (name: string): Ctl => d.btn(name, () => { d.effects.push('cleared'); shut(); }, 'menuitem'), first = make('Clear History'); let n = 0, open: Ctl | undefined;
      shut = () => { w.ctl = w.ctl.filter((c) => c !== open); d.gen++; }; w.ctl.push(d.btn('View', () => { open = !n++ || back === 'same' ? first : make(back === 'other name' ? 'Clear Everything' : 'Clear History'); w.ctl.push(open); }, 'menuitem', 8));
    };
    await on(() => { shut(); return true; }, set, async (r) => { const a = await r.say('open the View menu and choose Clear History'); assert.equal(a.ok, back === 'same', `${back}: ${a.say}`); assert.deepEqual(r.d.effects, back === 'same' ? ['cleared'] : []); assert.deepEqual(r.asked, ['Press "Clear History"']); });
  }
});
test('a menu opens at once, and what stands in it asks first; a no presses nothing', async () => {
  await on(true, menus, async (r) => { const a = await r.say('open the View menu and choose Clear History'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.effects, ['cleared']); assert.deepEqual(r.asked, ['Press "Clear History"']); });
  await on(false, menus, async (r) => { const a = await r.say('open the View menu and choose Clear History'); assert.ok(!a.ok); assert.deepEqual(r.d.effects, []); });
});
test('a tick box is pressed only when it stands the other way, and is read back', async () => {
  const box = (state: string, stuck = false) => (d: FakeDesk): void => { const b = d.btn('Word Wrap', () => { if (!stuck) b.state = b.state === 'on' ? 'off' : 'on'; d.effects.push('pressed'); }, 'checkbox'); b.state = state; d.win('notepad.exe', 'Preferences', [b]); };
  await on(true, box('off'), async (r) => { const a = await r.say('tick Word Wrap'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.effects, ['pressed']); assert.match((await r.say('tick Word Wrap')).say, /already/); assert.deepEqual(r.d.effects, ['pressed']); assert.ok((await r.say('untick Word Wrap')).ok); assert.equal(r.d.effects.length, 2); });
  await on(true, box('off', true), async (r) => { const a = await r.say('tick Word Wrap'); assert.ok(!a.ok); assert.match(a.say, /did not change/); }); await on(false, box('off'), async (r) => { r.few(false); assert.ok(!(await r.say('tick Word Wrap')).ok); assert.deepEqual(r.d.effects, []); r.few(true); assert.ok((await r.say('tick Word Wrap')).ok, 'the owner chose fewer questions'); assert.deepEqual(r.d.effects, ['pressed']); });
});
test('two things with the same name are never guessed between', () => on(true, (d) => d.win('notepad.exe', 'Preferences', [d.btn('Wrap', undefined, 'checkbox'), d.btn('Wrap', undefined, 'checkbox')]), async (r) => { const a = await r.say('tick Wrap'); assert.ok(!a.ok); assert.match(a.say, /more than one/); assert.deepEqual(r.d.effects, []); }));
test('a drag moves something, so it asks; what still stands there afterwards is not called done', async () => {
  const dir = (d: FakeDesk): void => { d.win('explorer.exe', 'Documents - File Explorer', [d.btn('notes.txt', undefined, 'item'), d.btn('Letters', undefined, 'item')]); };
  await on(false, dir, async (r) => { assert.ok(!(await r.say('drag notes.txt into the Letters folder')).ok); assert.ok(!r.d.log.some((l) => /drag/.test(l))); assert.equal(r.asked.length, 1); }); await on(true, dir, async (r) => { const a = await r.say('drag notes.txt into the Letters folder'); assert.ok(!a.ok); assert.match(a.say, /still stands/); });
  await on(true, (d) => { dir(d); d.onDrop = (a) => { d.front!.ctl = d.front!.ctl.filter((c) => c !== a); }; }, async (r) => { const a = await r.say('drag notes.txt into the Letters folder'); assert.ok(a.ok, a.say); assert.ok(r.d.log.includes('drag notes.txt > Letters')); });
});
test('"replace it" presses Yes only in the window that asks for it, and only after a yes of the owner', async () => {
  const box = (d: FakeDesk): void => { d.win('notepad.exe', 'Confirm Save As', [{ ...d.btn('list.txt already exists. Do you want to replace it?', undefined, 'text', 0) }, d.btn('Yes'), d.btn('No')], { class: '#32770' }); };
  await on(true, box, async (r) => { const a = await r.say('replace it'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.effects, ['Yes']); assert.equal(r.asked.length, 1); }); await on(false, box, async (r) => { assert.ok(!(await r.say('replace it')).ok); assert.deepEqual(r.d.effects, []); });
  await on(true, (d) => d.win('notepad.exe', 'a - Notepad', [d.edit('Text editor', 'x'), d.btn('Yes')]), async (r) => { await r.say('replace it').catch(() => {}); assert.deepEqual(r.d.effects, []); });
});
/** A folder window as Windows 11 has it: F2 opens a field on the chosen file with its whole name in it, and only the part before the ending is marked, so what is typed takes the place of that part. */
const files = (shown: string, answer?: string) => (d: FakeDesk): void => {
  const f = d.btn(shown, undefined, 'item'), w = d.win('explorer.exe', 'Documents - File Explorer', [f], { class: 'CabinetWClass' }), key = d.web?.key; f.state = 'selected'; let e: Ctl | undefined;
  d.web ??= {} as NonNullable<FakeDesk['web']>; d.web.key = (k) => {
    if (k === 'f2') { e = d.edit('', shown); const end = /\.\w{2,5}$/.exec(shown)?.[0] ?? ''; e.value = ''; let typed = ''; Object.defineProperty(e, 'value', { configurable: true, enumerable: true, get: () => (typed ? typed + end : shown), set: (v: string) => { typed = v.startsWith(shown) ? v.slice(shown.length) : v; } }); w.ctl.push(e); w.focus = e.id; return true; }
    if (k === 'enter' && e) { const n = e.value!; w.ctl = w.ctl.filter((c) => c !== e); e = undefined; if (answer) d.win('explorer.exe', 'Rename File', [d.btn(answer, undefined, 'text', 0), d.btn('Yes'), d.btn('No')], { class: '#32770' }); else { f.name = n; d.effects.push(`renamed ${n}`); } return true; }
    return key?.(k) ?? false;
  };
};
test('a new name in a folder: the ending is not written twice, and a question of Windows is not called done', async () => {
  await on(true, files('letter.txt'), async (r) => { const a = await r.say('rename it to draft'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.effects, ['renamed draft.txt']); });
  await on(true, files('letter.txt'), async (r) => { const a = await r.say('rename it to draft.txt'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.effects, ['renamed draft.txt']); });
  await on(true, files('letter.txt', 'There is already a file with the same name in this location.'), async (r) => { const a = await r.say('rename it to draft'); assert.ok(!a.ok, a.say); assert.match(a.say, /Windows asks/); assert.deepEqual(r.d.effects, []); });
});
/** Paint with a sheet; every press and drag is written down, and a tool or colour that was pressed is the chosen one. */
const paint = (d: FakeDesk): void => { const kids = ['Rectangle', 'Line', 'Oval', 'Fill', 'Red', 'Yellow'].map((n, i) => { const c: Ctl = d.btn(n, () => { for (const k of kids) if (k.box![1] === c.box![1]) delete k.state; c.state = 'on'; }, i < 4 ? 'button' : 'item'); c.box = [i * 40, i < 4 ? 10 : 50, 30, 30]; return c; }); d.win('mspaint.exe', 'Untitled - Paint', [{ ...d.btn('', () => {}, 'pane', 0), box: [0, 100, 1200, 700] }, { ...d.btn('Canvas', undefined, 'custom', 0), box: [100, 100, 800, 500] }, ...kids], { path: 'C:\\Program Files\\WindowsApps\\Paint\\mspaint.exe', pkg: 'Microsoft.Paint_8wekyb3d8bbwe', rect: [0, 0, 1200, 800] }); };
test('a house in Paint: walls, roof, door and window with the right tools, then the paint pot inside it, and no question', () => on(false, paint, async (r) => {
  const a = await r.say('draw a house'); assert.ok(a.ok, a.say + r.asked.join()); const l = r.d.log, drags = l.filter((x) => /^drag Canvas > Canvas/.test(x)); assert.equal(drags.length, 5, 'the wall is the third side of the roof'); assert.deepEqual(l.filter((x) => /^press \w/.test(x)), ['press Rectangle', 'press Line'], 'a tool that is chosen already is not pressed again');
  l.length = 0; const b = await r.say('colour it red'); assert.ok(b.ok, b.say + r.asked.join()); assert.deepEqual(l.filter((x) => /^(press \w|drag)/.test(x)), ['press Red', 'press Fill', 'drag Canvas > Canvas']); assert.equal(r.asked.length, 0);
}));
/** The Paint of Windows 11 as two drivers of the real one describe it (docs/research/windows-apps.md): its sheet is a group with the id "image", which the list of the helper leaves out; its tools obey only the mouse. `tongue`: the name of the sheet in another language. */
const realPaint = (tongue = 'Using Brush tool on Canvas') => (d: FakeDesk): void => { paint(d); const w = d.front!, c = w.ctl.find((x) => x.name === 'Canvas')!; Object.assign(c, { name: tongue, role: 'group', aid: 'image', unlisted: true }); w.ctl[0]!.unlisted = true; for (const k of w.ctl.slice(2, 6)) k.mouse = true; };
test('the real Paint of Windows 11: the sheet is found though the list does not have it, and tools are clicked with the mouse', async () => {
  for (const tongue of ['Using Brush tool on Canvas', 'Usando la herramienta Brocha en el lienzo', '']) await on(false, realPaint(tongue), async (r) => {
    const a = await r.say('draw a house'); assert.ok(a.ok, `${tongue}: ${a.say}`); assert.equal(r.d.log.filter((x) => /^drag/.test(x)).length, 10, 'five strokes, and each is ended on the grey beside the sheet'); assert.deepEqual(r.d.log.filter((x) => /^press (Rect|Line)/.test(x)), ['press Rectangle', 'press Line']);
    r.d.log.length = 0; const b = await r.say('colour it red'); assert.ok(b.ok, b.say); assert.deepEqual(r.d.log.filter((x) => /^(press (Red|Fill)|drag)/.test(x)).map((x) => x.slice(0, 10)), ['press Red', 'press Fill', 'drag ' + (tongue.slice(0, 5) || ' > ')].map((x) => x.slice(0, 10))); assert.equal(r.asked.length, 0);
  });
});
test('a colour that does not answer by name: one click at its place, after a yes; without the yes nothing is filled', async () => {
  const set = (d: FakeDesk): void => { realPaint()(d); for (const n of ['Red', 'Yellow']) { const c = d.front!.ctl.find((x) => x.name === n)!; c.mouse = true; c.state = n === 'Red' ? 'off' : 'on'; } };
  await on(true, set, async (r) => { const a = await r.say('colour it red'); assert.ok(a.ok, a.say); assert.deepEqual(r.asked, ['Press "Red"']); assert.equal(r.d.log.filter((x) => /^drag/.test(x)).length, 1); }); await on(false, set, async (r) => { assert.ok(!(await r.say('colour it red')).ok); assert.ok(!r.d.log.some((x) => /^drag/.test(x))); });
});
test('a small Paint folds its tools away: it is made large first', () => on(false, (d) => { realPaint()(d); d.screen = [1200, 800]; const w = d.front!, kids = w.ctl.splice(2, 6); w.rect = [0, 0, 600, 800]; const t = setInterval(() => { if (w.rect![2] === 1200 && kids.length) { w.ctl.push(...kids.splice(0)); d.gen++; } }, 5); t.unref(); }, async (r) => { const a = await r.say('draw a square'); assert.ok(a.ok, a.say); assert.ok(r.d.log.includes('win max')); assert.equal(r.asked.length, 0); }));
test('the first click after Paint came forward is often lost: the tool is clicked once more before the work is given up', () => on(false, (d) => { realPaint()(d); const c = d.front!.ctl.find((x) => x.name === 'Rectangle')!, go = c.on!; let n = 0; c.state = 'off'; c.still = true; c.on = (x) => { if (n++) { go(x); x.gen++; } }; }, async (r) => { const a = await r.say('draw a square'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.log.filter((x) => /^press Rect/.test(x)), ['press Rectangle', 'press Rectangle']); assert.equal(r.d.log.filter((x) => /^drag/.test(x)).length, 2, 'the square, and its end on the grey'); }));
const word = (d: FakeDesk): void => { const size: Ctl = { ...d.edit('Font Size', '12'), aid: 'FontSize' }, bold = d.btn('Bold', () => { bold.state = 'on'; }, 'button', 16, 'Bold'), w = d.win('winword.exe', 'Document1 - Word', [{ ...d.edit('Page 1', 'Garden party'), role: 'document' }, size, bold]); bold.state = 'off'; w.focus = w.ctl[0]!.id; };
test('the title of a letter: marked with keys, bold and bigger, read back, and the cursor is at the end again', () => on(false, word, async (r) => {
  const a = await r.say('make the title bold and bigger'); assert.ok(a.ok, a.say + r.asked.join()); assert.deepEqual(r.d.log, ['key ctrl+home', 'key shift+end', 'press Bold', 'set Font Size', 'key enter', 'key ctrl+end']); assert.equal(r.d.front!.ctl[1]!.value, '19'); assert.equal(r.asked.length, 0);
}));
test('the size of letters needs no question, but anything else in that box, another box, or a job of the model does', () => {
  const f = (more: object = {}) => ({ ...nothing('desktop', 'winword.exe', 'a - Word'), role: 'combo', name: 'Font Size', labels: ['Font Size'], automationId: 'FontSize', editable: true, opaque: false, value: '12', ...more }), level = (text: string, x = f(), by: By = 'owner', ownerText = `font size ${text}`): string => review({ do: 'type', into: { automationId: 'FontSize' }, text, replace: true }, x, { ownerText, by, ownPort: 1 }).level;
  assert.equal(level('19'), 'go'); assert.equal(level('19', f(), 'model'), 'ask'); assert.equal(level('big'), 'ask'); assert.equal(level('190'), 'ask'); assert.equal(level('19', f({ automationId: 'Body', role: 'document' })), 'ask'); assert.equal(level('19', f({ secret: true })), 'handoff');
});
const excel = (d: FakeDesk, sum = '100'): void => { const at = (n: string, v: string): Ctl => ({ ...d.btn(n, undefined, 'item'), value: v, aid: n }), cells = [at('A1', '40'), at('A2', '25'), at('A3', '35'), at('A4', '')], box: Ctl = { ...d.edit('Name Box', 'A1'), aid: 'NameBox' }, bar: Ctl = { ...d.edit('Formula Bar', ''), aid: 'FormulaBar', onSet: () => { cells[3]!.value = sum; } }; d.win('excel.exe', 'Book1 - Excel', [box, bar, ...cells]); };
test('the sum of a block of cells: the formula, checked against the cells; never over something that stands there', async () => {
  await on(false, excel, async (r) => { const a = await r.say('put the sum of A1 to A3 in A4'); assert.ok(a.ok, a.say); assert.equal(r.d.front!.ctl[1]!.value, '=SUM(A1:A3)'); assert.match(a.say, /A4 is 100/); assert.equal(r.asked.length, 0); const b = await r.say('put the sum of A1 to A3 in A4'); assert.ok(!b.ok); assert.match(b.say, /stands in A4 already/); });
  await on(false, (d) => excel(d, '99'), async (r) => { const a = await r.say('put the sum of A1 to A3 in A4'); assert.ok(!a.ok); assert.match(a.say, /shows 99, and I make it 100/); });
});
test('File Explorer: a new name, a new folder and moving, as they are said', () => {
  all(at(DIR), 'pick,name:old plan, rename new plan', 'rename old plan to new plan', 'old plan ka naam new plan karo', 'old plan ka naam badal kar new plan karo'); all(at(DIR), 'rename new plan', 'rename it to new plan');
  all(at(DIR), 'newFolder Photos', 'naya folder banao Photos naam se'); all(at(DIR), 'carry,from:old plan,onto:Photos', 'old plan ko Photos me daalo', 'old plan ko Photos folder me rakho'); all(at(PAD), 'model', 'rename old plan to new plan', 'milk ko list me daalo');
  all(at(XL), 'total,from:A1,to:A3,into:A4', 'A1 se A3 tak jodo aur A4 me likho'); all(at(PAD), 'over', 'haan replace karo');
});
test('Word tells its text only when it is asked for: words typed there count as written, at once, and lost ones do not', async () => {
  const page = (keep = true) => (d: FakeDesk): void => { const c: Ctl = { ...d.edit('Page 1 content', ''), role: 'document', mute: true }; if (!keep) Object.defineProperty(c, 'value', { get: () => '', set: () => {} }); const w = d.win('winword.exe', 'Document1 - Word', [c]); w.focus = c.id; };
  await on(false, page(), async (r) => { const t = Date.now(), a = await r.say('type Garden party'); assert.ok(a.ok, a.say); assert.ok(Date.now() - t < 1200); assert.equal(r.d.front!.ctl[0]!.value, 'Garden party'); assert.equal(r.asked.length, 0); }); await on(false, page(false), async (r) => { const a = await r.say('type Garden party'); assert.ok(!a.ok); });
});
test('a program that was only just opened and shows the words late is waited for, as long as its page is still empty or shows only the beginning', async () => { for (const early of ['', 'Garden p', undefined]) await on(false, (d) => {
  const c: Ctl = { ...d.edit('Page 1 content', ''), role: 'document', mute: true }; let v = '', at = 0; Object.defineProperty(c, 'value', { get: () => (at && !at ? '' : Date.now() - at > 2200 ? v : early), set: (x: string) => { v = x; at ||= Date.now(); } }); d.win('winword.exe', 'Document1 - Word', [c]).focus = c.id;
}, async (r) => { const a = await r.say('type Garden party'); assert.ok(a.ok, a.say); }); });
test('the name in a window for saving is no text of a letter: writing another name there takes nothing away', () => {
  const f = (more: object = {}) => ({ ...nothing('desktop', 'winword.exe', 'Save as'), class: '#32770', role: 'edit', name: 'File name:', labels: ['File name:'], editable: true, opaque: false, value: 'Doc1', ...more }), level = (x: ReturnType<typeof f>, ownerText = 'save it as garden party'): string => review({ do: 'type', into: { ref: 'd1' }, text: 'garden party', replace: true }, x, { ownerText, by: 'owner', ownPort: 1 }).level;
  assert.equal(level(f()), 'go'); assert.equal(level(f(), 'write garden party there'), 'ask'); assert.equal(level(f({ class: 'OpusApp', title: 'Doc1 - Word' })), 'ask'); assert.equal(level(f({ name: 'Author' })), 'ask');
});
test("a new line in the text of a Word letter sends nothing, so the owner's own words for it are not asked about; anywhere else Enter still is", () => {
  const f = (more: object = {}) => ({ ...nothing('desktop', 'winword.exe', 'a - Word'), role: 'document', name: 'Page 1 content', labels: ['Page 1 content'], editable: true, opaque: false, value: 'Dear Asha', ...more }), level = (x = f(), by: By = 'owner', marked = false): string => review({ do: 'keys', chord: 'enter' }, x, { ownerText: 'new paragraph', by, ownPort: 1, marked }).level;
  assert.equal(level(), 'go'); assert.equal(level(f(), 'owner', true), 'ask', 'over marked text Enter takes that text away'); assert.equal(level(f(), 'model'), 'ask'); assert.equal(level(f({ app: 'outlook.exe', title: 'Hi - Message' })), 'ask'); assert.equal(level(f({ role: 'edit', name: 'Reply' })), 'ask'); assert.equal(level(f({ app: 'chrome.exe', url: 'https://web.example.com' })), 'ask');
});
test("typed on Jarvis's own page: the house still goes into the Paint behind it", () => on(false, (d) => { paint(d); d.win('jarvis.exe', 'Jarvis', [d.edit('Ask Jarvis anything')]); }, async (r) => { const a = await r.say('draw a house'); assert.ok(a.ok, a.say); assert.equal(r.asked.length, 0); }));
test('something in a folder below Documents opens by its place on the disk; a program there asks first', async () => {
  const dir = path.join(os.homedir(), 'Documents', 'Letters'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'old plan.txt'), 'x'); fs.writeFileSync(path.join(dir, 'helper.exe'), 'x');
  const win = (d: FakeDesk): unknown => d.win('explorer.exe', 'Letters - File Explorer', [d.btn('old plan.txt', undefined, 'item')]);
  try {
    await on(true, (d) => { win(d); d.win('jarvis.exe', 'Jarvis', [d.edit('Ask Jarvis anything')]); }, async (r) => {
      let a = await r.say('open old plan'); for (let i = 0; !a.ok && i < 20; i++) { await new Promise((ok) => setTimeout(ok, 50)); a = await r.say('open old plan'); } assert.ok(a.ok, a.say); assert.deepEqual(r.d.opened, [path.join(dir, 'old plan.txt')]); /* a place of Linux always asks; one of Windows ("C:\\") does not, see the tests of review.ts */
    });
    await on(false, win, async (r) => { for (let i = 0; !r.asked.length && i < 20; i++) { await r.say('open helper'); await new Promise((ok) => setTimeout(ok, 50)); } assert.equal(r.asked.length, 1); assert.deepEqual(r.d.opened, []); });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('Word makes capitals by itself: what was heard as "dear ravi" and stands there as "Dear Ravi" is written, but other letters, or capitals lost, are not', async () => {
  const page = (fix: (s: string) => string) => (d: FakeDesk): void => { const c: Ctl = { ...d.edit('Page 1 content', ''), role: 'document', mute: true }; let v = ''; Object.defineProperty(c, 'value', { get: () => v, set: (x: string) => { v = fix(x); } }); d.win('winword.exe', 'Document1 - Word', [c]).focus = c.id; }, caps = (s: string): string => s.replace(/(^|[.!?] )(\p{Ll})/gu, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\bsunday\b/g, 'Sunday');
  await on(false, page(caps), async (r) => { const t = Date.now(), a = await r.say('type dear ravi we meet on sunday'); assert.ok(a.ok, a.say); assert.equal(r.d.front!.ctl[0]!.value, 'Dear ravi we meet on Sunday'); assert.ok(Date.now() - t < 1200, 'at once'); });
  for (const bad of [(s: string) => s.toUpperCase(), (s: string) => s.replace('ravi', 'rani'), (s: string) => s.replace('Leh', 'leh')]) await on(false, page(bad), async (r) => { const a = await r.say('type dear ravi see you in Leh'); assert.ok(!a.ok, r.d.front!.ctl[0]!.value); });
});
test('a colour in Paint that is picked without the screen telling it: the house is filled all the same and the answer is honest; a picker that says "not chosen" fills nothing', async () => {
  const mute = (d: FakeDesk): void => { paint(d); const c = d.front!.ctl.find((x) => x.name === 'Red')!; c.still = true; c.on = () => {}; };
  await on(false, mute, async (r) => { const a = await r.say('draw a house and colour it red'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.log.filter((x) => /^press (Red|Fill)|^drag/.test(x)).slice(-3), ['press Red', 'press Fill', 'drag Canvas > Canvas']); assert.match(a.say, /does not tell me/); });
  await on(false, (d) => { mute(d); const l = d.front!.ctl; l.find((x) => x.name === 'Red')!.state = 'off'; l.find((x) => x.name === 'Yellow')!.state = 'on'; }, async (r) => { const a = await r.say('colour it red'); assert.ok(!a.ok); assert.ok(!r.d.log.some((x) => /^drag/.test(x)), r.d.log.join()); });
});
/** A letter whose program changes the words by itself. */
const fixes = (fix: (s: string) => string) => (d: FakeDesk): void => { const c: Ctl = { ...d.edit('Page 1 content', ''), role: 'document', mute: true }; let v = ''; Object.defineProperty(c, 'value', { get: () => v, set: (x: string) => { v = fix(x); } }); d.win('winword.exe', 'Document1 - Word', [c]).focus = c.id; };
test('Word turns quotes, dashes, dots and halves into its own signs: that is written; a word it corrected is told in plain words', async () => {
  const signs = (s: string): string => s.replace(/(^| )"/g, '$1“').replace(/"/g, '”').replace(/'/g, '’').replace(/ -- /g, ' — ').replace(/\.\.\./g, '…').replace(/1\/2/g, '½').replace(/\(c\)/g, '©');
  await on(false, fixes(signs), async (r) => { const a = await r.say('type he said "it\'s half past" -- or 1/2 an hour later... (c) Sam'); assert.ok(a.ok, a.say); assert.match(r.d.front!.ctl[0]!.value!, /“.*½.*…/); });
  await on(false, fixes((s) => s.replace('teh', 'the')), async (r) => { const a = await r.say('type we meet at teh old bridge'); assert.ok(!a.ok); assert.match(a.say, /changed a word by itself/); assert.doesNotMatch(a.say, /bridge|teh/, 'the words of a letter are not repeated'); });
  await on(false, fixes((s) => s.replace('bridge', 'station')), async (r) => { const a = await r.say('type we meet at the old bridge'); assert.ok(!a.ok); assert.match(a.say, /something else than I typed/); });
});
/** Word: F12 brings the window of Windows for saving; its own page or its small box ("Save this file") takes the keys until Esc. */
const saves = (own: 'box' | 'page', open: boolean) => (d: FakeDesk): void => {
  const c: Ctl = { ...d.edit('Page 1 content', 'Garden party'), role: 'document' }, w = d.win('winword.exe', 'Document1 - Word', [c]); w.focus = c.id; const mine = (own === 'box' ? ['Save this file', 'Choose a Location', 'More options...'] : ['Save As', 'Browse', 'This PC', 'OneDrive']).map((n, i) => d.btn(n, undefined, i ? 'button' : 'text')); let up = open; if (up) w.ctl = [...mine];
  d.web = { open: () => {}, key: (k) => { if (k === 'ctrl+s') { up = true; w.ctl = [...mine]; w.focus = undefined as never; return true; } if (k === 'esc') { if (up) { up = false; w.ctl = [c]; w.focus = c.id; } return true; } if (k === 'f12') { if (!up) { const n = d.edit('File name:', 'Doc1'); d.win('winword.exe', 'Save As', [n, d.btn('Save', () => { d.effects.push(`saved ${n.value}`); d.wins.shift(); })], { class: '#32770' }).focus = n.id; } return true; } return false; } };
};
test("Word's own page for saving is closed first and the window of Windows is used; a new letter that only got that page is not called saved", async () => {
  for (const own of ['box', 'page'] as const) {
    await on(true /* a place of Linux always asks */, saves(own, true), async (r) => { const a = await r.say('save it as garden party'); assert.ok(a.ok, `${own}: ${a.say}`); assert.match(r.d.effects.join(), /saved .*garden party/); });
    await on(false, saves(own, false), async (r) => { const a = await r.say('save it'); assert.ok(!a.ok, a.say); assert.match(a.say, /no name yet/); });
  }
});
test('underline in the Word of today is a gallery with its own id', async () => {
  await on(true, (d) => { const c: Ctl = { ...d.edit('Page 1 content', 'Garden party'), role: 'document' }, u = d.btn('Underline', () => { u.state = 'on'; }, 'button', undefined, 'UnderlineGallery'); u.state = 'off'; u.name = 'Unterstrichen'; d.win('winword.exe', 'Document1 - Word', [c, u]).focus = c.id; }, async (r) => { const a = await r.say('make the title underlined'); assert.ok(a.ok, a.say); });
});
test('Paint is not read again between two strokes with one tool', () => on(false, paint, async (r) => {
  let looks = 0, calls = 0; const ask = r.d.ask.bind(r.d), go = r.d.do.bind(r.d); r.d.ask = (op, m) => { if (op === 'list' && Number(m?.max ?? 400) > 1) looks++; return ask(op, m); }; r.d.do = (l, m) => { calls++; return go(l, m); };
  const a = await r.say('draw a house and colour it red'); assert.ok(a.ok, a.say); assert.ok(looks <= 7, `${looks} looks`); assert.ok(calls <= 8, `${calls} calls`); assert.equal(r.asked.length, 0);
}));
test('Paint was opened a moment ago: its window is there before its sheet, and the drawing waits for it', async () => {
  let late!: Ctl; await on(false, (d) => { paint(d); const w = d.front!, i = w.ctl.findIndex((c) => c.name === 'Canvas'); late = w.ctl.splice(i, 1)[0]!; setTimeout(() => w.ctl.push(late), 700); }, async (r) => { const a = await r.say('draw a house'); assert.ok(a.ok, a.say); });
});
