/** Working on the page in front by what the owner says about it: a pretend desk, a pretend browser, the real gate. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run, type Rig } from '../screen/web-rig.ts';
import { autoAnswer } from '../helpers.ts';
import type { Draw } from '../screen/practice.ts';
import { PageHand, type Reach } from '../../server/fastlane/page-hand.ts';
import type { Control, Look } from '../../shared/index.ts';
import type { Step } from '../../server/screen/types.ts';

const URL_ = 'https://practice.example/';
/** A contact form as the laptop shows one: names on the fields, a hidden trap for robots, and a button that sends. */
const form = (sent: string[]): { draw: Draw; value(name: string): string | undefined; trap: () => string | undefined } => {
  const got: Record<string, { value?: string; state?: string }> = {}; return {
    draw: (put) => {
      put('h', 'text', 'Get in touch', [40, 20, 300, 30]); got.name = put('n', 'edit', 'Your name', [40, 80, 300, 30]); got.email = put('e', 'edit', 'Your email address', [40, 130, 300, 30]); got.message = put('m', 'edit', 'Your message', [40, 180, 300, 90]);
      got.trap = put('t', 'checkbox', 'botcheck', [40, 290, 1, 1], { state: got.trap?.state ?? 'off' }); put('s', 'button', 'Send It', [40, 300, 100, 30], { on: () => { sent.push(got.name!.value ?? ''); } });
    }, value: (k) => got[k]?.value, trap: () => got.trap?.state };
};
const open = (r: Rig, draw: Draw) => { r.b.add(URL_, 'Practice', draw); };

test('a form is filled in sentence by sentence, a field is corrected, and nothing else on the page changes', () => run(async (r) => {
  const sent: string[] = [], f = form(sent); open(r, f.draw);
  for (const s of ['write Sam Example in the name', 'put sam at example dot com in the email', 'in the message write this is a test from Jarvis']) { const a = await r.say(s); assert.equal(a.ok, true, `${s}: ${a.say}`); }
  assert.deepEqual([f.value('name'), f.value('email'), f.value('message')], ['Sam Example', 'sam@example.com', 'this is a test from Jarvis']); assert.equal((await r.say('change the name to Sam Test')).ok, true); assert.equal(f.value('name'), 'Sam Test');
  assert.equal(f.value('email'), 'sam@example.com'); assert.equal(f.trap(), 'off'); assert.deepEqual(sent, []);
}));
test('the button that sends asks first; after a no it says so and nothing left', { timeout: 20_000 }, () => run(async (r) => {
  const sent: string[] = [], f = form(sent); open(r, f.draw); await r.say('write Sam Example in the name'); const q = autoAnswer(r.app, false), a = await r.say('click send it'); q.off(); assert.equal(q.length, 1); assert.match(q[0]!.preview, /Send It/); assert.equal(a.ok, false); assert.match(a.say!, /did not do it/); assert.deepEqual(sent, []); assert.equal(f.value('name'), 'Sam Example');
  const y = autoAnswer(r.app, true); assert.equal((await r.say('click send it')).ok, true); y.off(); assert.deepEqual(sent, ['Sam Example']);
}));
test('the whole form in one sentence, and it says that nothing was sent', () => run(async (r) => {
  const sent: string[] = [], f = form(sent); open(r, f.draw); const a = await r.say('fill the form: name Sam Example, email sam@example.com, message this is a test from Jarvis, phone 12345'); assert.equal(a.ok, true, a.say); assert.match(a.say!, /no field for phone.*not sent/);
  assert.deepEqual([f.value('name'), f.value('email'), f.value('message')], ['Sam Example', 'sam@example.com', 'this is a test from Jarvis']); assert.equal(f.trap(), 'off'); assert.deepEqual(sent, []);
}));
/** A form with choices. What stands ticked is kept by the page. */
const choices = (on: Set<string>): Draw => (put) => {
  put('n', 'edit', 'Full name', [40, 80, 300, 30]); put('c', 'edit', 'City', [400, 80, 300, 30]);
  ['Single room', 'Double room'].forEach((n, i) => { put(`r${i}`, 'radio', n, [40 + i * 200, 140, 20, 20], { state: on.has(n) ? 'on' : 'off', on: () => { on.delete('Single room'); on.delete('Double room'); on.add(n); } }).state = on.has(n) ? 'on' : 'off'; });
  ['Breakfast', 'Airport pickup'].forEach((n, i) => { put(`t${i}`, 'checkbox', n, [40 + i * 200, 180, 20, 20], { on: () => { if (!on.delete(n)) on.add(n); } }).state = on.has(n) ? 'on' : 'off'; }); put('s', 'button', 'Book now', [40, 300, 100, 30], { on: () => { on.add('SENT'); } });
};
test('the ticks of a form: at once for the owner; with fewer questions switched off one yes for all of them, and a no leaves them as they were', { timeout: 30_000 }, () => run(async (r) => {
  r.app.core.settings.ownerPatch({ asks: { few: false } }); const say = 'fill the form: name Sam Example, city Pune, double room, tick breakfast and airport pickup', no = new Set(['Single room']); open(r, choices(no)); const n = autoAnswer(r.app, false), a = await r.say(say); n.off(); assert.equal(a.ok, false); assert.equal(n.length, 1); assert.deepEqual([...no], ['Single room']);
  const late = new Set(['Single room']); let seen = 0; open(r, choices(late)); const c = autoAnswer(r.app, () => { if (!seen++) late.add('Breakfast'); return seen < 2; }), d = await r.say(say); c.off(); assert.equal(d.ok, false); assert.deepEqual([...late].sort(), ['Breakfast', 'Single room'], 'the page ticked a box while the question was open: the yes was for something else, so nothing was pressed');
  const on = new Set(['Single room']); open(r, choices(on)); const y = autoAnswer(r.app, true), b = await r.say(say); y.off(); assert.equal(b.ok, true, b.say); assert.equal(y.length, 1, y.map((q) => q.preview).join('\n---\n')); for (const w of ['Double room', 'Breakfast', 'Airport pickup']) assert.match(y[0]!.preview, new RegExp(w)); assert.equal(y[0]!.title, 'Choose Double room, tick Breakfast and Airport pickup?'); assert.doesNotMatch(y[0]!.preview, /Book now/); assert.deepEqual([...on].sort(), ['Airport pickup', 'Breakfast', 'Double room']);
  r.app.core.settings.ownerPatch({ asks: { few: true } }); const free = new Set(['Single room']); open(r, choices(free)); const z = autoAnswer(r.app, false), e = await r.say(say); z.off(); assert.equal(e.ok, true, e.say); assert.equal(z.length, 0); assert.deepEqual([...free].sort(), ['Airport pickup', 'Breakfast', 'Double room']);
}));
test('typed in Hinglish', () => run(async (r) => { const f = form([]); open(r, f.draw); const a = await r.say('name me Sam likho, email me sam@example.com aur message me yeh ek test hai likho'); assert.equal(a.ok, true, a.say); assert.deepEqual([f.value('name'), f.value('email'), f.value('message')], ['Sam', 'sam@example.com', 'yeh ek test hai']); }));
test('"search for ... on this site" uses the field of the page and Enter; a page without one says so', () => run(async (r) => {
  const box: Record<string, { value?: string }> = {}; open(r, (put) => { put('h', 'text', 'Free pictures', [40, 20, 300, 30]); box.q = put('q', 'edit', 'Enter Search Text', [40, 80, 300, 30]); box.m = put('m', 'edit', 'Your email address', [40, 130, 300, 30]); });
  const q = autoAnswer(r.app, false), a = await r.say('search for forest on this site'); q.off(); assert.equal(a.ok, true, a.say); assert.equal(q.length, 0, 'the name says that it only searches'); assert.equal(box.q!.value, 'forest'); assert.ok(!box.m!.value);
}));
test('two buttons with one name: it asks which one, and the answer is enough', () => run(async (r) => {
  const hit: string[] = []; open(r, (put) => { for (const [i, who] of ['Smith', 'Bach', 'Doe'].entries()) { put(`r${i}`, 'text', who, [40, 80 + i * 40, 80, 20]); put(`e${i}`, 'link', 'edit', [300, 80 + i * 40, 40, 20], { value: `${URL_}edit/${who}`, on: () => { hit.push(who); } }); } });
  const a = await r.say('click edit'); assert.equal(a.ok, false); assert.match(a.say!, /I see 3 of them: "edit".*next to Smith, next to Bach, next to Doe\?/); assert.deepEqual(hit, []);
  assert.equal((await r.say('the second one')).ok, true); assert.deepEqual(hit, ['Bach']); assert.equal((await r.say('click edit next to Doe')).ok, true); assert.deepEqual(hit, ['Bach', 'Doe']); assert.equal((await r.say('click the first edit')).ok, true); assert.deepEqual(hit, ['Bach', 'Doe', 'Smith']);
}));
test('a sentence about something else is left alone, also when it sounds alike', () => run(async (r) => { const f = form([]); open(r, f.draw); for (const s of ['put the kettle on the stove', 'in the evening write my diary', 'change the subject to something nicer']) { const a = await r.say(s); assert.equal(a.handled && a.ok === true, false, s); } assert.equal(f.value('name') ?? '', ''); }));
/** A page 4000 high in a window that shows 800 of it, as Windows tells it: boxes on the screen, whatever is scrolled away too. */
const long = (stuck = false): { r: Reach; look(): Promise<Look>; did: string[] } => {
  let top = 0; const did: string[] = [], c = (ref: string, role: string, name: string, y: number, h: number): Control => ({ ref, role, name, box: [90, 90 + y - top, 450, h], ...(role === 'link' ? { value: `https://practice.example/${ref}` } : {}) });
  const look = (): Promise<Look> => Promise.resolve({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Practice', url: URL_, controls: [{ ref: 'd', role: 'document', name: 'Practice', box: [0, 90, 1500, 800] }, c('a', 'image', 'Niagara Falls in a sunny day.', 780, 256), c('b', 'link', 'Niagara Falls in a sunny day', 780, 254), c('m', 'link', 'Prices', 10, 30), c('far', 'link', 'Old harbour', 2500, 250)] } as Look);
  return { look, did, r: { look, step: (s: Step) => { if (s.do === 'scroll') { did.push('scroll'); if (!stuck) top = Math.max(0, top + s.dy); } else if (s.do === 'press') did.push(`press ${(s.at as { ref: string }).ref} at ${870 - top}`); return Promise.resolve(); }, write: () => Promise.reject(new Error('nothing is written here')), mark: () => {}, signal: new AbortController().signal } };
};
test('what shows only its edge at the end of the window is scrolled to first; the link over the picture is pressed, once', async () => {
  const h = new PageHand(), p = long(), o = { text: 'click on Niagara Falls', conversationId: 'c', source: 'voice' as const, signal: p.r.signal }, a = await h.wish(o, p.look, false); assert.ok(a, 'the page has it'); await h.run(a, p.r, 'c');
  assert.equal(p.did.length, 2); assert.equal(p.did[0], 'scroll'); const at = /^press b at (\d+)$/.exec(p.did[1]!); assert.ok(at, p.did.join()); assert.ok(+at[1]! + 127 > 90 && +at[1]! + 127 < 890, 'its middle is on the page');
});
test('a page that does not move: it says so and presses nothing; what is in view is pressed without a scroll', async () => {
  const h = new PageHand(), p = long(true), o = { conversationId: 'c', source: 'voice' as const, signal: p.r.signal }, a = await h.wish({ ...o, text: 'click on Niagara Falls' }, p.look, false); await assert.rejects(h.run(a!, p.r, 'c'), /only at the edge/); assert.deepEqual([...new Set(p.did)], ['scroll']);
  const q = long(), b = await h.wish({ ...o, text: 'click on prices' }, q.look, false); await h.run(b!, q.r, 'c'); assert.equal(q.did.length, 1); assert.match(q.did[0]!, /^press m/);
});
test('a page that glides after the scroll: the place is taken when it stands still, or a right click lands beside the picture', async () => {
  const h = new PageHand(), p = long(); let top = 0, goal = 0, at = -1; const look = async (): Promise<Look> => { top += Math.min(120, goal - top); const l = await p.look(); return { ...l, controls: l.controls.map((c) => (c.ref === 'd' ? c : { ...c, box: [c.box![0]!, c.box![1]! - top, c.box![2]!, c.box![3]!] })) } as Look; };
  const r: Reach = { ...p.r, look, step: (s) => { if (s.do === 'scroll') goal = s.dy; else if (s.do === 'press') at = top; return Promise.resolve(); } }, a = await h.wish({ text: 'right click on Niagara Falls', conversationId: 'c', source: 'voice', signal: r.signal }, look, false);
  await h.run(a!, r, 'c'); assert.ok(goal > 200); assert.equal(at, goal, 'pressed only after the page had come to rest');
});
