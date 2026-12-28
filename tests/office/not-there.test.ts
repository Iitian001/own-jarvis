/** A program was asked for and does not come: the direct way into Office must not swallow that, or the text goes to whatever is in front (laptop, 28 Dec 2026). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OfficeLink } from '../../server/office/link.ts';
import { controlOf } from '../../server/screen/control.ts';
import { room } from './desk.ts';

const link = (asked: string[]): OfficeLink => ({ warm: () => {}, within: () => {}, close: () => {}, ask: async (app: string) => { asked.push(app); return { did: [], stop: { say: 'not here', why: 'gone' } }; } }) as unknown as OfficeLink;
for (const said of ['open notepad and type hello', 'open notepad, open a new page and type hello']) test(`"${said}" with a letter in Word in front and no Notepad: nothing is typed and nothing is asked`, async () => {
  const doc = { id: 9001, role: 'document', name: 'Page 1 content', value: 'Dear Asha, the rent is paid.', flags: 64 }, asked: string[] = [];
  await room(link(asked), (d) => { d.on1['app:Notepad'] = (x) => { const w = x.win('winword.exe', 'Letter - Word', [doc]); w.focus = doc.id; }; }, async (r) => {
    controlOf(r.ctx.services)!.openWaitMs = 600; const x = await r.say(said); assert.equal(x.ok, false, x.say); assert.equal(doc.value, 'Dear Asha, the rent is paid.');
    if (said.endsWith('notepad and type hello')) assert.match(x.say, /^I typed nothing: Notepad did not come to the front/); assert.ok(!/Asha|rent/.test(x.say)); assert.equal(r.asked.length, 0, 'no question about the letter'); assert.deepEqual(asked, [], 'Office is not asked either');
  });
});
