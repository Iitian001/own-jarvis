/** A long form in one sentence, cut at the names that stand on the page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Control, Look } from '../../shared/index.ts';
import { cutForm, dayOf, slot } from '../../server/fastlane/form-words.ts';

const c = (role: string, name: string, y: number, x = 40): Control => ({ ref: `d${y}${x}`, role, name, box: [x, y, 300, 30] });
const look = (...l: Control[]): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Booking', url: 'https://hotel.example/', controls: [{ ref: 'doc', role: 'document', name: 'Booking', value: 'https://hotel.example/', box: [0, 90, 1600, 810] }, ...l] });
const page = look(c('edit', 'Full name', 100), c('edit', 'Email', 140), c('edit', 'Phone', 180), c('edit', 'City', 220), c('spinner', 'Guests', 260), c('spinner', 'Day Arrival', 300), c('spinner', 'Month Arrival', 300, 90), c('spinner', 'Year Arrival', 300, 140), c('combo closed', 'Country', 340), c('radio off', 'Single room', 380), c('radio on', 'Double room', 380, 400), c('radio off', 'Suite', 380, 700), c('checkbox off', 'Breakfast', 420), c('checkbox off', 'Airport pickup', 420, 400), c('checkbox on', 'Newsletter', 420, 700), c('slider', 'Budget per night', 460), c('edit', 'Message', 500), c('button', 'Book now', 560));
const told = (s: string): string[] => cutForm(s, page).items.map((i) => `${i.how} ${i.how === 'tick' ? `${i.c.name} ${i.on}` : `${i.c.name}=${i.text}`}`);
const ALL = ['write Full name=Sam Example', 'write Email=sam at example dot com', 'write Phone=555 0100', 'write City=Pune', 'write Guests=4', 'date Day Arrival=14 March 2027', 'choose Country=India', 'slide Budget per night=120', 'write Message=we arrive late, please keep the key and leave a light on', 'tick Suite true', 'tick Breakfast true', 'tick Airport pickup true', 'tick Newsletter false'];

test('eleven answers in one breath go where they belong, in the words of the page, and the message keeps its commas', () => {
  assert.deepEqual(told('name Sam Example, email sam at example dot com, phone 555 0100, city Pune, guests 4, arrival 14 March 2027, country India, suite, tick breakfast and airport pickup, no newsletter, budget 120, message we arrive late, please keep the key and leave a light on.'), ALL);
  assert.deepEqual(told('name Sam Example and email sam at example dot com phone 555 0100 city Pune and 4'), ['write Full name=Sam Example', 'write Email=sam at example dot com', 'write Phone=555 0100', 'write City=Pune and 4'], 'without commas the very names cut, and words without a field stay where they were said');
});
test('the ear leaves out every comma and joins words with a line: the names of the page still cut', () => {
  const l = told('Name Sam example: email sam at example.com phone 555-0100 city-deli guests for: arrival 14 March 2027 country India double room tick breakfast and airport pickup budget 120 message we arrive late please keep the key');
  assert.deepEqual([...l].sort(), ['date Day Arrival=14 March 2027', 'choose Country=India', 'slide Budget per night=120', 'tick Airport pickup true', 'tick Breakfast true', 'tick Double room true', 'write City=deli', 'write Email=sam at example.com', 'write Full name=Sam example', 'write Guests=for', 'write Message=we arrive late please keep the key', 'write Phone=555-0100'].sort());
  assert.deepEqual(cutForm('City Mumbai, Double Room, Tick Breakfast and Airport Pickup. Budget 120, Message we arrive late', page).lost, []);
  assert.deepEqual(told('city Pune message we take the double room and tick nothing'), ['write City=Pune', 'write Message=we take the double room and tick nothing']); assert.deepEqual(told('name Anna-Maria Example, city Pune'), ['write Full name=Anna-Maria Example', 'write City=Pune']);
});
test('words of a message are no orders for the form, and what the page does not ask is told', () => {
  assert.deepEqual(told('city Pune, message no breakfast for us, the city is loud, add a bed'), ['write City=Pune', 'write Message=no breakfast for us, the city is loud, add a bed']);
  assert.deepEqual(cutForm('city Pune, tick breakfast and swimming pool', page).lost, ['swimming pool']); assert.deepEqual(told('double room, city Pune'), ['write City=Pune', 'tick Double room true']);
  assert.deepEqual(told('name Sam Example, Citymumbai, guests 2'), ['write Full name=Sam Example', 'write City=Mumbai', 'write Guests=2'], 'the ear joins two words'); assert.deepEqual(told('name Cityman Example, city Pune'), ['write Full name=Cityman Example', 'write City=Pune']);
});
test('a change names one field; two that fit are none', () => {
  assert.equal(slot('guests', '2', page)?.c.name, 'Guests'); assert.equal(slot('budget', '80', page)?.how, 'slide'); assert.equal(slot('colour', 'red', page), undefined); assert.equal(slot('name', 'Sam', look(c('edit', 'First name', 100), c('edit', 'Last name', 140))), undefined);
});
test('a day as people say it; a day that does not exist is none', () => {
  const now = new Date(2026, 11, 27); assert.deepEqual(dayOf('14 March 2027', now), { day: 14, month: 3, year: 2027 }); assert.deepEqual(dayOf('March 14th', now), { day: 14, month: 3, year: 2027 }); assert.deepEqual(dayOf('the 30th of December', now), { day: 30, month: 12, year: 2026 }); assert.deepEqual(dayOf('2027-02-03', now), { day: 3, month: 2, year: 2027 }); assert.equal(dayOf('31 February', now), undefined); assert.equal(dayOf('soon', now), undefined);
});
