/** Working on the page in front by what the owner says about it: a pretend desk, a pretend browser, the real gate. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run, type Rig } from '../screen/web-rig.ts';
import { autoAnswer } from '../helpers.ts';
import type { Draw } from '../screen/practice.ts';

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
