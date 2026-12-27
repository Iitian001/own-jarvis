/** What the owner says about a page he sees: which wish it is, and which thing on the page he means. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Control, Look } from '../../shared/index.ts';
import { answerWords, mailText, pageWords } from '../../server/fastlane/page-words.ts';
import { said } from '../../server/screen/review.ts';
import { resolve, type Found } from '../../server/fastlane/page-spots.ts';

const w = (s: string) => { const p = pageWords(s); if (!p) return undefined; const { do: _, sure: __, ...x } = p; return x; };
test('clicks: by name, by number, by side, by its neighbour, in English and Hinglish', () => {
  for (const [s, want] of [
    ['click on the second one', { act: 'click', what: { nth: 2 } }], ['click the last link', { act: 'click', what: { nth: -1, kind: 'link' } }], ['open the third result', { act: 'click', what: { nth: 3 } }], ['open the third picture', { act: 'click', what: { nth: 3, kind: 'picture' } }], ['click the second edit button', { act: 'click', what: { nth: 2, name: 'edit', kind: 'button' } }],
    ['click on the one on the left', { act: 'click', what: { side: 'left' } }], ['press the right button', { act: 'click', what: { side: 'right', kind: 'button' } }], ['click edit next to Bach', { act: 'click', what: { name: 'edit', by: 'bach' } }], ['click the button next to Bach', { act: 'click', what: { kind: 'button', by: 'bach' } }], ['press Start', { act: 'click', what: { name: 'start' } }],
    ['doosre wale pe click karo', { act: 'click', what: { nth: 2 } }], ['teesra kholo', { act: 'click', what: { nth: 3 } }], ['Start pe click karo', { act: 'click', what: { name: 'start' } }], ['Start dabao', { act: 'click', what: { name: 'start' } }], ['click number 4', { act: 'click', what: { nth: 4 } }], ['right click on the second picture', { act: 'click', what: { nth: 2, kind: 'picture' }, how: 'right' }]] as const) assert.deepEqual(w(s), want, s);
  for (const s of ['press enter', 'open Notepad', 'open YouTube', 'click buy now and pay', 'close the window', 'press escape']) assert.equal(pageWords(s), undefined, s);
});
test('writing into a field: the words stay as they were said', () => {
  for (const [s, want] of [
    ['put Delhi in the first box', { act: 'fill', into: { nth: 1, kind: 'field' }, text: 'Delhi' }], ['type Sam Example into the name field', { act: 'fill', into: { name: 'name', kind: 'field' }, text: 'Sam Example' }], ['write hello there in the message box', { act: 'fill', into: { name: 'message', kind: 'field' }, text: 'hello there' }],
    ['Write Sam Example in the name.', { act: 'fill', into: { name: 'name' }, text: 'Sam Example' }], ['in the message write Hello, this is a test, and nothing else', { act: 'fill', into: { name: 'message' }, text: 'Hello, this is a test, and nothing else' }], ['in the message right hello', { act: 'fill', into: { name: 'message' }, text: 'hello' }], ['Right Sam Example in the name', { act: 'fill', into: { name: 'name' }, text: 'Sam Example' }], ['change the name to Sam Test', { act: 'fill', into: { name: 'name' }, text: 'Sam Test' }],
    ['Change the name to "sam test".', { act: 'fill', into: { name: 'name' }, text: 'sam test' }], ['pehle box me Delhi likho', { act: 'fill', into: { nth: 1, kind: 'field' }, text: 'Delhi' }], ['name me Sam daalo', { act: 'fill', into: { name: 'name' }, text: 'Sam' }], ['fill the city with Pune', { act: 'fill', into: { name: 'city' }, text: 'Pune' }], ['in the search box type lofi', { act: 'fill', into: { name: 'search', kind: 'field' }, text: 'lofi' }],
    ['clear the name field', { act: 'fill', into: { name: 'name', kind: 'field' }, text: '' }]] as const) assert.deepEqual(w(s), want, s);
});
test('a whole form in one sentence, said or typed, with commas of the ear or without', () => {
  const f = (name: string) => ({ name, kind: 'field' }), all = (m: string) => ({ act: 'form', parts: [{ into: f('name'), text: 'Sam Example' }, { into: f('email'), text: 'sam@example.com' }, { into: f('message'), text: m }] });
  assert.deepEqual(w('fill the form: name Sam Example, email sam@example.com, message this is a test from Jarvis'), all('this is a test from Jarvis')); assert.deepEqual(w('Fill in the contact form, name Sam Example, email sam@example.com and the message this is a test, my name is Sam.'), all('this is a test, my name is Sam'));
  assert.deepEqual(w('fill the form name Sam Example email sam@example.com message this is a test from Jarvis'), all('this is a test from Jarvis')); assert.deepEqual(w('name me Sam Example likho, email me sam@example.com aur message me yeh ek test hai likho'), all('yeh ek test hai'));
  assert.deepEqual(w('form bhar do: name Sam Example, email sam@example.com, message hello'), all('hello')); assert.deepEqual(w('fill out the form with name Sam Example, email sam at example dot com, message email me tomorrow'), { act: 'form', parts: [{ into: f('name'), text: 'Sam Example' }, { into: f('email'), text: 'sam at example dot com' }, { into: f('message'), text: 'email me tomorrow' }] });
  for (const s of ['fill the form', 'what is a form', 'make a form for my name and email']) assert.equal(pageWords(s), undefined, s);
});
test('an address as the ear hears it', () => { for (const [a, b] of [['sam at example dot com', 'sam@example.com'], ['Sam at Example.com', 'sam@example.com'], ['sam@example.com', 'sam@example.com'], ['sam dot test at example dot co dot in', 'sam.test@example.co.in'], ['meet me at noon', 'meet me at noon'], ['sam at the rate example dot com', 'sam@example.com']] as const) assert.equal(mailText(a), b); });
test('several corrections at once take no older sentence away', () => {
  for (const [s, act] of [['A ko B pe drag karo', 'drag'], ['A ko B pe drag karo aur C ko D pe drag karo', undefined], ['breakfast ko tick karo', 'tick'], ['Hindi ko select karo', 'choose']] as const) assert.equal(w(s)?.act, act, s);
  for (const s of ['chrome ko band karo', 'word ko baye rakho', 'music ko pause pe rakho', 'chrome ko minimize karo', 'kal shaam 6 baje mujhe Riya ko call karna remind karo', 'volume ko mute karo', 'notepad ko left side karo']) assert.notEqual(w(s)?.act, 'fix', s);
  assert.deepEqual(w('budget ko 80 karo'), { act: 'fix', pairs: [{ name: 'budget', text: '80' }] });
});
test('lists, ticks, sliders, dragging, copying, windows in the way', () => {
  for (const [s, want] of [
    ['choose Option 2 from the list', { act: 'choose', option: { name: 'option 2' }, from: { kind: 'combo' } }], ['select India in the country list', { act: 'choose', option: { name: 'india' }, from: { name: 'country', kind: 'combo' } }], ['sort by price', { act: 'choose', option: { name: 'price' }, from: { name: 'sort' } }], ['choose the first suggestion', { act: 'choose', option: { nth: 1, kind: 'option' } }], ['Blue select karo', { act: 'choose', option: { name: 'blue' } }],
    ['tick the first box', { act: 'tick', what: { nth: 1, kind: 'field' }, on: true }], ['tick remember me', { act: 'tick', what: { name: 'remember me' }, on: true }], ['untick the second one', { act: 'tick', what: { nth: 2 }, on: false }], ['doosre pe tick karo', { act: 'tick', what: { nth: 2 }, on: true }],
    ['move the slider to 70', { act: 'slide', what: { kind: 'slider' }, to: 70 }], ['set the price slider to 40 percent', { act: 'slide', what: { name: 'price', kind: 'slider' }, percent: 40 }], ['move the slider to the end', { act: 'slide', what: { kind: 'slider' }, percent: 100 }], ['move the slider a bit to the right', { act: 'slide', what: { kind: 'slider' }, by: 10 }],
    ['drag it to the right', { act: 'drag', what: { it: true }, dir: 'right', far: 160 }], ['drag the map down a bit', { act: 'drag', what: { name: 'map' }, dir: 'down', far: 60 }], ['drag A onto B', { act: 'drag', what: { name: 'a' }, to: { name: 'b' } }], ['A ko B pe drag karo', { act: 'drag', what: { name: 'a' }, to: { name: 'b' } }], ['isko right me drag karo', { act: 'drag', what: { it: true }, dir: 'right', far: 160 }],
    ['scroll down in the list', { act: 'scroll', in: { kind: 'combo' }, dy: 400 }], ['copy the price', { act: 'copy', what: { name: 'price' } }], ['paste it in the search box', { act: 'paste', into: { name: 'search', kind: 'field' } }], ['close the popup', { act: 'popup' }], ['cookie banner hatao', { act: 'popup', cookies: true }]] as const) assert.deepEqual(w(s), want, s);
  for (const s of ['copy that', 'sort my downloads', 'set a timer for 5 minutes', 'check my mail', 'pick a song', 'drag', 'what is in the first box', 'tell me about sliders']) assert.equal(pageWords(s)?.sure ? w(s) : undefined, undefined, s);
});
test('the answer to "which one"', () => { for (const [s, want] of [['the second one', { nth: 2 }], ['the left one', { side: 'left' }], ['doosra wala', { nth: 2 }], ['the one next to Bach', { by: 'bach' }], ['Bach', { by: 'bach' }], ['the last', { nth: -1 }]] as const) assert.deepEqual(answerWords(s), want, s); for (const s of ['open YouTube', 'what is the weather in the second city of France', '']) assert.equal(answerWords(s), undefined, s); });

/* ---------- which thing it is ---------- */
let n = 0; const c = (role: string, name: string, x: number, y: number, wide = 120, high = 24, more: Partial<Control> = {}): Control => ({ ref: `d${++n}`, role, name, box: [x, y, wide, high], ...more });
const look = (...l: Control[]): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Practice', url: 'https://practice.example/', controls: [c('document', 'Practice', 0, 90, 1200, 700), c('button', 'New Tab', 300, 5, 30, 30), c('edit', 'Address and search bar', 100, 45, 700, 30), ...l] } as Look);
const at = (r: Found): string => ('hit' in r ? `${r.hit.role.split(' ')[0]} ${r.hit.name} @${r.hit.box!.slice(0, 2).join()}` : 'many' in r ? `many: ${r.many.map((m) => m.near).join(' | ')}` : 'none');
test('fields without a name are found by the words beside or above them', () => {
  const l = look(c('text', 'From', 40, 200, 60, 20), c('edit', '', 120, 196, 200, 28), c('text', 'To', 40, 240, 60, 20), c('edit', '', 120, 236, 200, 28), c('text', 'Your message', 40, 300, 120, 20), c('edit', '', 40, 324, 400, 90));
  assert.equal(at(resolve(l, { name: 'to' }, 'fill')), 'edit  @120,236'); assert.equal(at(resolve(l, { nth: 1, kind: 'field' }, 'fill')), 'edit  @120,196'); assert.equal(at(resolve(l, { name: 'message', kind: 'field' }, 'fill')), 'edit  @40,324'); assert.equal(at(resolve(l, { nth: 4, kind: 'field' }, 'fill')), 'none', 'the address of the browser is no field of the page');
});
test('a form whose fields are called "Your name" and "Your email address"', () => {
  const l = look(c('edit', 'Your name', 40, 200), c('edit', 'Your email address', 40, 240), c('edit', 'Your message', 40, 900), c('checkbox off', 'botcheck', 40, 1000, 1, 1));
  assert.equal(at(resolve(l, { name: 'name', kind: 'field' }, 'fill')), 'edit Your name @40,200'); assert.equal(at(resolve(l, { name: 'email' }, 'fill')), 'edit Your email address @40,240'); assert.equal(at(resolve(l, { name: 'message' }, 'fill')), 'edit Your message @40,900', 'scrolled away, but named');
});
test('two with the same name: never a guess; a number, a side or a neighbour tells which', () => {
  const l = look(...['Smith', 'Bach', 'Doe'].flatMap((who, i) => [c('row', `${who}`, 40, 200 + i * 40), c('link', 'edit', 500, 200 + i * 40, 40, 20, { value: `https://practice.example/#edit${i}` }), c('link', 'delete', 560, 200 + i * 40, 40, 20, { value: `https://practice.example/#delete${i}` })]));
  assert.equal(at(resolve(l, { name: 'edit' }, 'click')), 'many: next to Smith | next to Bach | next to Doe'); assert.equal(at(resolve(l, { name: 'edit', by: 'bach' }, 'click')), 'link edit @500,240'); assert.equal(at(resolve(l, { name: 'edit', nth: 3, kind: 'button' }, 'click')), 'link edit @500,280', 'a person calls a link a button too'); assert.equal(at(resolve(l, { name: 'edit', nth: -1 }, 'click')), 'link edit @500,280');
});
test('the second result is the second title in the list, not the second link of the page', () => {
  const l = look(c('link', 'Home', 20, 100, 50, 20), c('link', 'Contact', 90, 100, 60, 20), ...['A Light in the Attic', 'Tipping the Velvet', 'Soumission, a novel'].flatMap((t, i) => [c('link', t, 300, 200 + i * 120, 90, 80, { value: `https://practice.example/b${i}` }), c('link', t, 300, 290 + i * 120, 200, 20, { value: `https://practice.example/b${i}` }), c('button', 'Add to basket', 520, 290 + i * 120)]));
  const r = resolve(l, { nth: 2 }, 'click'); assert.ok('hit' in r); assert.equal(r.hit.name, 'Tipping the Velvet'); assert.equal(at(resolve(l, { nth: 1, kind: 'link' }, 'click')), 'link Home @20,100');
});
test('the third picture: its link when it is to be opened, the picture itself for a right click', () => {
  const l = look(c('image', 'Logo', 20, 95, 60, 30), ...[0, 1, 2].flatMap((i) => [c('link', `Photo ${i}`, 40 + i * 300, 200, 280, 200, { value: `https://practice.example/p${i}` }), c('image', `Photo ${i}`, 42 + i * 300, 202, 270, 190)]));
  assert.equal(at(resolve(l, { nth: 3, kind: 'picture' }, 'click')), 'link Photo 2 @640,200'); assert.equal(at(resolve(l, { nth: 3, kind: 'picture' }, 'copy')), 'image Photo 2 @642,202');
  const to = (y: number, site: string, n: number) => Array.from({ length: n }, (_, i) => c('link', `${site} ${i}`, 40 + i * 300, y, 280, 150, { value: `https://${site}/p${i}` })), ads = look(...to(150, 'stock.example', 4), ...to(400, 'practice.example', 4));
  assert.equal(at(resolve(ads, { nth: 3, kind: 'picture' }, 'click')), 'link practice.example 2 @640,400', 'a row that leads to another site is an advertisement'); assert.equal(at(resolve(look(...to(150, 'stock.example', 4)), { nth: 3, kind: 'picture' }, 'click')), 'link stock.example 2 @640,150', 'a page of pictures from elsewhere has only those');
});
test('download: this picture is the large one, a number is counted, and a file is the button of the page', () => {
  const w = (s: string) => { const { do: _, sure: __, ...a } = pageWords(s) ?? ({} as never); return a; };
  assert.deepEqual(w('download this picture'), { act: 'save', what: { kind: 'picture' } }); assert.deepEqual(w('Download the second picture and call it Mountain Lake.'), { act: 'save', what: { kind: 'picture', nth: 2 }, as: 'Mountain Lake' }); assert.deepEqual(w('dusri photo download karo'), { act: 'save', what: { kind: 'picture', nth: 2 } }); assert.deepEqual(w('download the pdf'), { act: 'click', what: { name: 'download' } }); assert.equal(pageWords('download vlc'), undefined); assert.equal(pageWords('download 3 pictures of a lake'), undefined);
  const big = c('image', 'Lake', 40, 200, 700, 400), l = look(big, c('image', 'More 1', 40, 620, 200, 100), c('image', 'More 2', 260, 620, 200, 100)); assert.equal(at(resolve(l, { kind: 'picture' }, 'save')), 'image Lake @40,200'); assert.ok('many' in resolve(look(c('image', 'A', 40, 200, 200, 150), c('image', 'B', 260, 200, 200, 150)), { kind: 'picture' }, 'save'));
});
test('"the form, name Sam" often comes from the ear as "the form named Sam"', () => {
  for (const s of ['fill the form named "Sam example", email sam@example.com, message this is a test from Jarvis.', 'Fill the form names Sam example, email sam at example dot com, message this is a test from Jarvis']) { const a = pageWords(s); assert.ok(a?.act === 'form', s); assert.deepEqual(a.parts.map((x) => [x.into.name, x.text]), [['name', 'Sam example'], ['email', a.parts[1]!.text], ['message', 'this is a test from Jarvis']], s); }
});
test('a picture with a link of the same name over it: the link is pressed, which says where it goes, never the bare picture', () => {
  const l = look(c('image', 'Niagara Falls in a sunny day.', 95, 784, 452, 256), c('text', 'Niagara Falls in a sunny day', 117, 801, 174, 16), c('link', 'Niagara Falls in a sunny day', 95, 784, 452, 254), c('image', 'Waterfall with greenery.', 567, 784, 452, 256));
  for (const name of ['niagara falls', 'niagara falls in a sunny day']) assert.equal(at(resolve(l, { name }, 'click')), 'link Niagara Falls in a sunny day @95,784', name);
  assert.equal(at(resolve(l, { name: 'waterfall with greenery' }, 'click')), 'image Waterfall with greenery. @567,784');
});
test('the search of the page itself', () => {
  for (const s of ['search for forest on this site', 'find forest here', 'search this site for forest', 'is site pe forest search karo', 'yahan forest dhundo']) assert.deepEqual(pageWords(s), { do: 'page', act: 'find', text: 'forest', sure: true }, s); for (const s of ['search for forest', 'search for forest on youtube', 'look at this page', 'find my file']) assert.notEqual(pageWords(s)?.act, 'find', s);
});
test('ticks and switches without a name take the words at their right', () => {
  const l = look(c('checkbox off', '', 40, 200, 16, 16), c('text', 'checkbox 1', 60, 200, 80, 18), c('checkbox on', '', 40, 224, 16, 16), c('text', 'checkbox 2', 60, 224, 80, 18));
  assert.equal(at(resolve(l, { name: 'checkbox 2' }, 'tick')), 'checkbox  @40,224'); assert.equal(at(resolve(l, { nth: 1, kind: 'field' }, 'tick')), 'checkbox  @40,200', 'a box to tick is a box'); assert.equal(at(resolve(l, { nth: 2 }, 'tick')), 'checkbox  @40,224');
});
test('an address the owner spoke counts as said, and only that very one', () => {
  for (const s of ['put sam at example dot com in the email', 'put Sam at Example.com in the email', 'put sam at the rate example dot com in the email', 'put sam@example.com in the email']) assert.equal(said(s, 'sam@example.com'), true, s);
  for (const s of ['put sam in the email', 'meet sam at example', 'mail sam at example dot org', 'put isam at example dot com', 'put sam at example dot com dot evil', 'put sam at example dot comet', 'look at example dot com for sam']) assert.equal(said(s, 'sam@example.com'), false, s);
  assert.equal(said('open example dot com', 'https://example.com'), false, 'only for mail addresses');
});
