import assert from 'node:assert/strict';
import { test } from 'node:test';
import fastlane from '../../server/fastlane/module.ts';
import { instant, windowNames, type Ctx } from '../../server/fastlane/grammar.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { autoAnswer, carefulApp, testApp } from '../helpers.ts';
import { htmlTable, rtfTable } from '../../server/tools/os/rich.ts';
import { defineTool } from '../../shared/index.ts';
import * as z from 'zod';
import { FakeDesk, type Ctl } from '../screen/fake-desk.ts';

const ppt: Ctx = { apps: ['PowerPoint', 'Word'], open: [{ hwnd: '7', app: 'powerpnt.exe', names: windowNames('powerpnt.exe', 'Presentation1 - PowerPoint') }], people: () => [], files: [] };
const pad: Ctx = { ...ppt, open: [{ hwnd: '1', app: 'notepad.exe', names: windowNames('notepad.exe', 'Untitled - Notepad') }] };
const acts = (s: string, x = ppt): string => { const h = instant(s, x); return h?.kind === 'do' ? h.acts.map((a) => Object.entries(a).filter(([k]) => k !== 'do').map(([k, v]) => (k === 'what' ? v : `${k}:${typeof v === 'object' ? JSON.stringify(v) : v}`)).join(',')).join(' | ') : 'model'; };
test('orders for slides, in English and Hinglish, and only with PowerPoint in front', () => {
  for (const s of ['Make a new slide called Costs with three points: rent, food and travel.', 'new slide called costs with three points rent food and travel', 'add a new slide titled Costs with the points rent, food and travel']) assert.equal(acts(s), 'leaf,title:Costs,points:["Rent","Food","Travel"]', s);
  assert.equal(acts('make a new slide with two points: bed and breakfast, taxi'), 'leaf,points:["Bed and breakfast","Taxi"]'); assert.equal(acts('make a new slide with five points: rent and food'), 'model', 'another number than was said');
  for (const s of ['new slide', 'make a new slide', 'nayi slide banao']) assert.equal(acts(s), 'leaf', s); assert.equal(acts('ek nayi slide banao Kharcha naam se'), 'leaf,title:Kharcha');
  for (const s of ['write the title Our trip to Goa', 'title is Our trip to Goa', 'title me Our trip to Goa likho']) assert.equal(acts(s), 'words,where:title,lines:["Our trip to Goa"]', s); assert.equal(acts('make the subtitle June 2027'), 'words,where:subtitle,lines:["June 2027"]');
  assert.equal(acts('write three points: sun, sea and sand'), 'words,where:points,lines:["Sun","Sea","Sand"]'); assert.equal(acts('make the title bold'), 'model');
  assert.equal(acts('next slide'), 'turn,to:next'); assert.equal(acts('go to slide 3'), 'turn,to:3'); assert.equal(acts('go to the last slide'), 'turn,to:last'); assert.equal(acts('pichhli slide'), 'turn,to:back'); assert.equal(acts('copy this slide'), 'twin');
  assert.equal(acts('start the slide show'), 'show,how:start'); assert.equal(acts('start the slideshow from here'), 'show,how:here'); assert.equal(acts('end the show'), 'show,how:end'); assert.equal(acts('slide show shuru karo'), 'show,how:start');
  for (const s of ['make a new slide called Costs', 'next slide', 'start the slide show']) assert.doesNotMatch(acts(s, pad), /leaf|turn|show/, s); for (const s of ['make a new slide called Costs and send it to Ravi', 'write the title Costs and delete the old one']) assert.doesNotMatch(acts(s), /send|delete/, s); assert.equal(acts('make a new slide called Sun and sea'), 'leaf,title:Sun and sea');
});

test('a picture and a table on a slide: what is meant', () => {
  for (const s of ['insert the newest picture', 'put the latest photo on this slide', 'nayi photo lagao']) assert.equal(acts(s), 'picture', s); for (const s of ['insert the picture beach', 'put the beach picture on this slide', 'add the photo called beach here', 'beach wali photo lagao']) assert.equal(acts(s), 'picture,name:beach', s);
  assert.equal(acts('make a table: rent 12000, food 8000'), 'plate,rows:[["Item","Amount"],["Rent","12000"],["Food","8000"]]'); assert.equal(acts('add a table with name and price: tea 40, bread 25 on this slide'), 'plate,rows:[["Name","Price"],["Tea","40"],["Bread","25"]]'); assert.equal(acts('insert it picture'), 'model'); assert.doesNotMatch(acts('insert the newest picture and send it to Ravi'), /^picture/);
});
test('the table for the clipboard: every sign keeps its meaning, and Windows finds the piece', () => {
  const r = rtfTable([['Name', 'Price'], ['a\\b {c} ₹ 😀', '4'], ['Tea']]); assert.match(r, /a\\\\b \\\{c\\\} \\u8377\? \\u-10179\?\\u-8704\?/); assert.equal(r.match(/\\cell(?!x)/g)!.length, 6); assert.equal(r.match(/\\row/g)!.length, 3);
  const h = Buffer.from(htmlTable([['A₹', 'B'], ['<b>', '&']])), n = (k: string): number => Number(new RegExp(`${k}:(\\d+)`).exec(h.toString())![1]); assert.equal(h.subarray(n('StartFragment'), n('EndFragment')).toString(), '<table><tr><th>A₹</th><th>B</th></tr><tr><td>&lt;b&gt;</td><td>&amp;</td></tr></table>'); assert.equal(h.subarray(n('StartHTML'), n('StartHTML') + 6).toString(), '<html>'); assert.equal(n('EndHTML'), h.length);
});

type Slide = { title: string; body: string };
type Deck = { s: Slide[]; now: number; show: boolean; places: Ctl[]; bar: Ctl; /** what was pasted beside the texts */ put: string[] };
const PICS = ['C:\\Users\\Sam\\Pictures\\beach.jpg', 'C:\\Users\\Sam\\Pictures\\beach two.jpg', 'C:\\Users\\Sam\\Pictures\\boat.png'];
/** A small PowerPoint, with the keys Microsoft describes. `odd`: its fields have names nobody knows. */
function deck(d: FakeDesk, o: { odd?: boolean; bar?: boolean; deaf?: boolean } = {}): Deck {
  const k: Deck = { s: [{ title: '', body: '' }], now: 0, show: false, places: [], put: [], bar: d.btn('Slide 1 of 1') }, own = (key: keyof Slide, c: Ctl): Ctl => { Object.defineProperty(c, 'value', { get: () => k.s[k.now]![key], set: (v: string) => { if (!o.deaf) k.s[k.now]![key] = v; } }); return c; };
  const title = own('title', d.edit(o.odd ? 'Shape 4' : 'Title 1', '')), body = own('body', d.edit(o.odd ? 'Shape 5' : 'Content Placeholder 2', '')), w = d.win('powerpnt.exe', 'Presentation1 - PowerPoint', [title, body, ...(o.bar === false ? [] : [k.bar])], { class: 'PPTFrameClass' }); k.places = [title, body];
  for (const c of k.places) c.on = () => { w.focus = c.id; }; Object.defineProperty(k.bar, 'name', { get: () => `Slide ${k.now + 1} of ${k.s.length}` });
  d.web = { open: () => {}, key: (key) => {
    const at = k.places.find((c) => c.id === w.focus);
    if (k.show) { if (key === 'esc') { k.show = false; d.wins.shift(); } else if (key === 'pagedown') k.now++; else if (key === 'pageup') k.now--; return true; }
    switch (key) {
      case 'ctrl+m': k.s.splice(++k.now, 0, { title: '', body: '' }); w.focus = undefined as never; return true; case 'ctrl+shift+d': k.s.splice(k.now + 1, 0, { ...k.s[k.now]! }); k.now++; return true;
      case 'ctrl+enter': if (at === title) w.focus = body.id; else if (at === body) { k.s.splice(++k.now, 0, { title: '', body: '' }); w.focus = undefined as never; } else w.focus = title.id; return true;
      case 'ctrl+a': w.all = true; return true; case 'ctrl+v': if (at || o.deaf) return false; k.put.push(d.clip); w.ctl.push(d.btn(d.clip.startsWith('picture') ? 'Picture 5' : 'Table 6', undefined, d.clip.startsWith('picture') ? 'image' : 'table', 0)); return true; case 'enter': if (at) at.value += '\r'; return true; case 'esc': w.focus = undefined as never; return true;
      case 'pagedown': if (!at) k.now = Math.min(k.s.length - 1, k.now + 1); return true; case 'pageup': if (!at) k.now = Math.max(0, k.now - 1); return true;
      case 'f5': case 'shift+f5': k.show = true; if (key === 'f5') k.now = 0; d.win('powerpnt.exe', 'PowerPoint Slide Show - Presentation1', [], { class: 'screenClass' }); return true; default: return false;
    } } };
  return k;
}
async function on(yes: boolean, set: (d: FakeDesk) => void, f: (r: { d: FakeDesk; asked: string[]; say(s: string): Promise<{ ok: boolean; say: string }> }) => Promise<void>, careful = false): Promise<void> {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await (careful ? carefulApp : testApp)([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), asks = autoAnswer(app, yes);
  try {
    const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run(); set(d);
    const tool = (name: string, run: (a: { name?: string; picture?: string; rows?: string[][] }) => unknown): unknown => ctx.tools.register(defineTool({ name, title: name, description: 'test', input: z.object({ type: z.string().optional(), max: z.number().optional(), name: z.string().optional(), picture: z.string().optional(), rows: z.array(z.array(z.string())).optional() }), risk: 0, kind: 'read', reversible: true, preview: () => '', run: (a) => Promise.resolve(run(a)) }));
    tool('find_files', (a) => { const l = PICS.filter((x) => !a.name || x.includes(a.name)); return l.length ? { files: l.map((path) => ({ path })) } : 'Nothing found in Pictures.'; }); tool('copy_to_paste', (a) => { d.clip = a.picture ? `picture ${a.picture}` : JSON.stringify(a.rows); return 'Copied.'; });
    await f({ d, get asked() { return asks.map((a) => a.title); }, say: async (text) => { const r = await ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }); return { ok: r.handled && !!r.ok, say: r.handled ? r.say ?? '' : 'not understood' }; } });
  } finally { asks.off(); await app.close(); }
}
test('a presentation from the first title to the show, without one question', async () => {
  let k!: Deck; await on(false, (d) => { k = deck(d); }, async (r) => {
    const all = async (...l: string[]): Promise<void> => { for (const s of l) { const a = await r.say(s); assert.ok(a.ok, `${s}: ${a.say} [${r.asked.join()}] ${r.d.log.join()}`); } };
    await all('write the title Our trip', 'write the subtitle June in Goa', 'make a new slide called Costs with three points: rent, food and travel', 'new slide called Plan', 'write two points: beach and boat'); assert.deepEqual(k.s, [{ title: 'Our trip', body: 'June in Goa' }, { title: 'Costs', body: 'Rent\rFood\rTravel' }, { title: 'Plan', body: 'Beach\rBoat' }]);
    await all('add one point: taxi'); assert.equal(k.s[2]!.body, 'Beach\rBoat\rTaxi', 'points come under the ones that stand there'); await all('go to slide 2'); assert.equal(k.now, 1); 
    await all('start the slide show'); assert.ok(k.show); await all('next slide', 'next slide', 'previous slide'); assert.equal(k.now, 1); const no = await r.say('write the title Oops'); assert.ok(!no.ok); assert.match(no.say, /slide show is running/); await all('end the slide show'); assert.ok(!k.show); assert.deepEqual(r.asked, []);
    await all('last slide'); const end = await r.say('next slide'); assert.ok(!end.ok); assert.match(end.say, /last slide/);
  });
});
test('a copy of a slide', async () => { let k!: Deck; await on(true, (d) => { k = deck(d); k.s[0]!.title = 'Costs'; }, async (r) => { const a = await r.say('copy this slide'); assert.ok(a.ok, a.say); assert.deepEqual(k.s.map((x) => x.title), ['Costs', 'Costs']); assert.equal(k.now, 1); }); });
test('a title that stands there is not written over without a yes', async () => {
  let k!: Deck; await on(false, (d) => { k = deck(d); k.s[0]!.title = 'Our trip'; }, async (r) => { const a = await r.say('write the title Something else'); assert.ok(!a.ok); assert.equal(k.s[0]!.title, 'Our trip'); assert.equal(r.asked.length, 1); });
  await on(true, (d) => { k = deck(d); k.s[0]!.title = 'Our trip'; }, async (r) => { const a = await r.say('write the title Something else'); assert.ok(a.ok, a.say); assert.equal(k.s[0]!.title, 'Something else'); });
});
test('with "fewer questions" switched off the keys that could post something are asked about', async () => {
  await on(true, (d) => { deck(d); }, async (r) => { const a = await r.say('make a new slide called Costs with two points: rent and food'); assert.ok(a.ok, a.say); assert.ok(r.asked.some((x) => /ctrl\+enter/i.test(x)), r.asked.join()); }, true);
});
test('fields nobody knows by name, a slide that cannot be written: said, never "Done"', async () => {
  let k!: Deck; await on(false, (d) => { k = deck(d, { odd: true }); }, async (r) => { const a = await r.say('write the title Our trip'); assert.ok(!a.ok); assert.equal(k.s[0]!.title, ''); });
  await on(false, (d) => { k = deck(d, { deaf: true }); }, async (r) => { const a = await r.say('write the title Our trip'); assert.ok(!a.ok); assert.match(a.say, /something else|have a look/); });
});
test("typed on Jarvis's own page while the show runs: the show goes on, and ends", async () => {
  let k!: Deck; await on(false, (d) => { k = deck(d); k.s.push({ title: 'Costs', body: '' }); }, async (r) => {
    let a = await r.say('start the slide show'); assert.ok(a.ok, a.say); r.d.win('jarvis.exe', 'Jarvis', [r.d.edit('Ask Jarvis anything')]); a = await r.say('next slide'); assert.ok(a.ok, a.say); assert.equal(k.now, 1); assert.ok(k.show);
    r.d.win('jarvis.exe', 'Jarvis', [r.d.edit('Ask Jarvis anything')]); a = await r.say('end the slide show'); assert.ok(a.ok, a.say); assert.ok(!k.show);
  });
});
test('pictures and a table go onto the slide with one key each, also when the cursor stood in a text; two pictures of one name are asked about', async () => {
  let k!: Deck; await on(false, (d) => { k = deck(d); }, async (r) => {
    for (const s of ['write the title Our trip', 'insert the newest picture', 'insert the picture boat', 'make a table: rent 12000, food 8000']) { const a = await r.say(s); assert.ok(a.ok, `${s}: ${a.say}`); }
    assert.deepEqual(k.put, [`picture ${PICS[0]!}`, `picture ${PICS[2]!}`, '[["Item","Amount"],["Rent","12000"],["Food","8000"]]']); assert.equal(k.s[0]!.title, 'Our trip'); assert.deepEqual(r.asked, []);
    const no = await r.say('insert the picture mountain'); assert.ok(!no.ok); assert.match(no.say, /no picture called mountain/); const two = await r.say('insert the picture bea'); assert.ok(!two.ok); assert.match(two.say, /2 pictures/); assert.equal(k.put.length, 3);
  });
  await on(false, (d) => { k = deck(d, { deaf: true }); }, async (r) => { const a = await r.say('insert the newest picture'); assert.ok(!a.ok); assert.match(a.say, /cannot see it on the slide/); });
});
