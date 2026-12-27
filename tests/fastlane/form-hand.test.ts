/** The hand on a long form that keeps its own values: lists open, ticks switch, a slider has a scale nobody was told, a day has three parts. The judge reads the form, not the answer. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Control, Look } from '../../shared/index.ts';
import { PageHand, type Reach } from '../../server/fastlane/page-hand.ts';
import type { Step } from '../../server/screen/types.ts';

function booking(scale = { min: 20, max: 220, step: 5 }, o: { stuck?: boolean; /** the list is drawn outside of the page: only typing reaches it */ outside?: boolean } = {}) {
  const v: Record<string, string> = { name: '', email: '', phone: '', city: '', guests: '1', day: '', month: '', year: '', message: '', country: 'Choose', room: 'Single', breakfast: 'off', pickup: 'off', budget: '100' }, steps: string[] = []; let open = false; const W = 400, X = 40;
  const at = (role: string, ref: string, name: string, y: number, value?: string, x = X): Control => ({ ref, role, name, box: [x, y, role.startsWith('slider') ? W : 180, 30], ...(value !== undefined ? { value } : {}) });
  const look = (): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Booking', url: 'https://hotel.example/', controls: [{ ref: 'doc', role: 'document', name: 'Booking', value: 'https://hotel.example/', box: [0, 90, 1600, 810] },
    at('edit', 'name', 'Full name', 100, v.name), at('edit', 'email', 'Email', 140, v.email), at('edit', 'phone', 'Phone', 180, v.phone), at('edit', 'city', 'City', 220, v.city), at('spinner', 'guests', 'Guests', 260, v.guests), ...(o.outside ? [at('text', 'tl', 'Arrival', 268), at('spinner', 'month', 'Month Month', 300, v.month), at('spinner', 'day', 'Day Day', 300, v.day, 80), at('spinner', 'year', 'Year Year', 300, v.year, 120)] : [at('spinner', 'day', 'Day Arrival', 300, v.day), at('spinner', 'month', 'Month Arrival', 300, v.month, 240), at('spinner', 'year', 'Year Arrival', 300, v.year, 440)]),
    at(`combo ${open ? 'open' : 'closed'}`, 'country', 'Country', 340, v.country), ...(open && !o.outside ? ['India', 'Indonesia', 'Italy'].map((n, i) => at('item', `c${n}`, n, 380 + i * 30)) : []), ...['Single', 'Double', 'Suite'].map((n, i) => at(`radio ${v.room === n ? 'on' : 'off'}`, `r${n}`, `${n} room`, 500, undefined, X + i * 200)), at(`checkbox ${v.breakfast}`, 'breakfast', 'Breakfast', 540), at(`checkbox ${v.pickup}`, 'pickup', 'Airport pickup', 540, undefined, 240), at('slider', 'budget', 'Budget per night', 580, v.budget), at('edit', 'message', 'Message', 620, v.message), at('button', 'send', 'Book now', 680)] });
  const set = (n: number): void => { v.budget = String(Math.min(scale.max, Math.max(scale.min, Math.round(n / scale.step) * scale.step))); };
  const step = async (s: Step): Promise<void> => {
    if (s.do === 'press' && 'x' in s.at) throw new Error('a press at a bare point asks the owner'); if (s.do === 'press' && s.at && 'ref' in s.at && s.at.ref === 'budget') { steps.push('press slider'); if (!o.stuck) set((scale.min + scale.max) / 2); return; }
    if (s.do === 'keys') { steps.push(s.chord); const big = Math.max(scale.step, (scale.max - scale.min) / 10), by = ({ right: scale.step, left: -scale.step, pageup: big, pagedown: -big, home: -1e9, end: 1e9 } as Record<string, number>)[s.chord] ?? 0; if (s.chord === 'esc') open = false; else if (!o.stuck) set(+v.budget! + by); return; }
    if (s.do === 'type') { steps.push(`type ${s.text}`); if (!open) v.country = ['Choose', 'India', 'Indonesia', 'Italy'].find((n) => n.toLowerCase().startsWith(s.text.toLowerCase())) ?? v.country!; return; }
    if (s.do === 'press' && 'ref' in s.at) { const r = s.at.ref; steps.push(`press ${r}`); if (r === 'country') open = true; else if (/^c[A-Z]/.test(r)) { v.country = r.slice(1); open = false; } else if (/^r[A-Z]/.test(r)) v.room = r.slice(1); else if (r in v) v[r] = v[r] === 'on' ? 'off' : 'on'; return; } throw new Error('unknown step');
  };
  const signal = new AbortController().signal, reach: Reach = { look: async () => look(), step, write: async (ref, text) => { steps.push(`write ${ref}`); v[ref] = text; }, all: async (l) => { for (const x of l) v[x.ref] = x.text; steps.push(`wrote ${l.length} at once`); return l.length; }, mark() {}, signal };
  const hand = new PageHand(), say = async (text: string): Promise<string | undefined> => { const a = await hand.wish({ text, conversationId: 'c', source: 'voice', signal }, async () => look(), false); assert.ok(a, `nobody took "${text}"`); return hand.run(a, reach, 'c'); }; return { v, steps, say, hand, look, signal };
}
const LONG = 'Fill the form: name sam example, email sam at example dot com, phone 555 0100, city Pune, guests four, arrival 14 March 2027, country India, double room, tick breakfast and airport pickup, budget 120, message we arrive late, please keep the key.';
const FULL = { name: 'Sam Example', email: 'sam@example.com', phone: '555 0100', city: 'Pune', guests: '4', day: '14', month: '3', year: '2027', message: 'We arrive late, please keep the key', country: 'India', room: 'Double', breakfast: 'on', pickup: 'on', budget: '120' };

test('one sentence fills fourteen places of a form: texts at once, then day, list, room, ticks and slider; nothing is sent', async () => {
  const f = booking(), s = await f.say(LONG); assert.deepEqual(f.v, FULL); assert.match(s!, /filled in\. I have not sent it/); assert.ok(f.steps.includes('wrote 6 at once'), f.steps.join()); assert.ok(!f.steps.some((x) => /send/.test(x)));
});
test('two corrections in one sentence, in English and in Hinglish, touch only what they name', async () => {
  const f = booking(); await f.say(LONG); await f.say('Change the city to Jaipur and the guests to 2.'); assert.deepEqual(f.v, { ...FULL, city: 'Jaipur', guests: '2' });
  await f.say('budget ko 80 karo, breakfast ka tick hata do aur message me likho hum shaam ko aayenge'); assert.deepEqual(f.v, { ...FULL, city: 'Jaipur', guests: '2', budget: '80', breakfast: 'off', message: 'Hum shaam ko aayenge' });
});
test('a correction with one name the page does not have changes nothing at all', async () => {
  const f = booking(); await assert.rejects(f.say('change the city to Jaipur and the colour to red'), /do not see "colour".*changed nothing/); assert.equal(f.v.city, ''); assert.deepEqual(f.steps, []);
});
test('a slider of any scale stands at the asked value, and one that does not move is told', async () => {
  for (const [scale, to] of [[{ min: 0, max: 100, step: 1 }, 37], [{ min: 20, max: 220, step: 5 }, 25], [{ min: -10, max: 30, step: 2 }, 14]] as const) { const f = booking(scale); await f.say(`set the budget slider to ${to}`); assert.equal(f.v.budget, String(to)); assert.ok(f.steps.length < 22, f.steps.join()); }
  for (const [say, to] of [['set the budget slider to 80%', '180'], ['move the budget slider to the end', '220'], ['move the budget slider to the start', '20'], ['set the budget slider to the middle', '120']] as const) { const f = booking(); await f.say(say); assert.equal(f.v.budget, to, say); }
  await assert.rejects(booking({ min: 20, max: 220, step: 5 }, { stuck: true }).say('set the budget slider to 60'), /Not finished: the slider stands at 100/);
});
test('a list that the browser draws outside of the page, and a day whose parts have no label of their own', async () => {
  const f = booking(undefined, { outside: true }); await f.say(LONG); assert.deepEqual(f.v, FULL); await assert.rejects(f.say('fill the form: city Pune, country Atlantis'), /do not see "Atlantis"/); assert.equal(f.v.country, 'India', 'the old entry stays');
  const g = booking(undefined, { outside: true }); await g.say('fill the form. Name Sam example: phone 555 0100, guests for: arrival 14 March 2027'); assert.deepEqual([g.v.name, g.v.guests, g.v.day, g.v.month, g.v.year], ['Sam Example', '4', '14', '3', '2027'], 'as the ear writes it');
});
test('a day that does not exist, and an entry the list does not have, are told and not guessed', async () => {
  await assert.rejects(booking().say('fill the form: city Pune, arrival 31 February'), /no day I know/); await assert.rejects(booking().say('fill the form: city Pune, country Atlantis'), /do not see "Atlantis" in the list/);
});
