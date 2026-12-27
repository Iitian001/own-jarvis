/** Orders as a student in India says them, English and Hindi mixed and heard a little wrong: each is known, and means what was said. Remarks with the same words stay as they are. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instant, windowNames, type Ctx } from '../../server/fastlane/grammar.ts';
import { loosen } from '../../server/fastlane/loose.ts';
import { orders, settled } from '../../server/fastlane/orders.ts';
import { pageWords } from '../../server/fastlane/page-words.ts';
import { split } from '../../server/fastlane/split.ts';

const win = (hwnd: string, app: string, title: string): Ctx['open'][number] => ({ hwnd, app, names: windowNames(app, title) });
const X: Ctx = { apps: ['Google Chrome', 'Notepad', 'Calculator', 'Word', 'Excel', 'Paint', 'File Explorer', 'Spotify', 'Settings'], open: [win('4', 'chrome.exe', 'Storm sounds - YouTube - Google Chrome'), win('1', 'notepad.exe', 'Untitled - Notepad')], people: () => [], files: [] };
/** Short words for what the rules make of one order. */
const one = (s: string): string => {
  const p = split(s, X); if (p) return `side ${JSON.stringify(p).replace(/,?"sure":(true|false)|["{}[\]]/g, '')}`; const i = instant(s, X), k = pageWords(s);
  if (k && (!i || k.sure || (i.kind === 'do' && i.tag === 'click'))) { const { do: _, sure: __, ...a } = k; return `page ${Object.values(a).map((v) => (typeof v === 'object' ? Object.values(v as object).join(' ') : String(v))).join(' ')}`; }
  return i?.kind === 'do' ? i.acts.filter((a) => a.do !== 'focus' && a.do !== 'blank').map((a) => { const { do: d, ...r } = a; return [d, ...Object.values(r).map((v) => (typeof v === 'object' ? Object.values(v as object).join(' ') : String(v)))].join(' '); }).join(', ') : 'nothing';
};
const means = (said: string): string => { const s = loosen(settled(said)); return (orders(s, X) ?? [s]).map(one).join(' + '); };

test('loose sentences mean what they say', () => {
  for (const [want, ...said] of [
    ['site youtube', 'arre jarvis youtube chala do yaar', 'jarvis zara youtube khol do na', 'hey jarvis open the you tube'], ['use youtube.search arijit singh gana, play arijit singh gana', 'arijit singh ka gana chala do youtube par'], ['use youtube.search kesariya, play kesariya', 'youtube pe kesariya laga'],
    ['page play 1 picture', 'play the forst video', 'play first one only', 'pehla wala video chala do'], ['page play 2 picture', 'doosra video play kar na'], ['page play 3 picture', 'third one play karo'],
    ['player ahead', 'video ko thoda aage karo'], ['player back', 'thoda peeche karo video', 'video thoda peeche lo'], ['media pause', 'pause kar do isko', 'video rok do yaar', 'video ko pause karo na please'], ['media play', 'wapas chalu kar do video', 'video chalu karo'], ['player full', 'screen full kar do', 'video ko full screen karo'],
    ['volume 10', 'awaaz badhao thodi', 'volume thoda badha do please'], ['volume -10', 'awaaz kam karo thodi'], ['volume 50', 'volume fifty kar do'], ['volume false', 'awaaz wapas chalu karo'],
    ['scroll 600', 'scroll down karo thoda', 'thoda aur neeche scroll karo', 'niche jao'], ['scroll -600', 'thoda upar karo'], ['keys ctrl+home', 'page ke upar jao', 'sabse upar chalo'], ['keys ctrl+end', 'ek dum niche chalo page pe'], ['keys alt+left', 'pichle page pe jao', 'back jao', 'go back na'], ['keys f5', 'is page ko refresh maaro', 'isko refresh kar do'], ['keys ctrl+plus', 'zoom karo thoda'],
    ['type hello bhai', 'notepad khol ke likho hello bhai'], ['type hello how are you', 'open the notepad and right hello how are you'], ['type kal exam hai', 'notepad me likho kal exam hai'], ['type buy milk', 'write in notepad buy milk', 'likho notepad me buy milk'],
    ['use web.search weather in lucknow today', 'search in google weather in lucknow today'], ['use web.search cricket score', 'search kar do google pe cricket score', 'google pe dhundo cricket score'], ['site maps delhi', 'open the map of delhi', 'delhi ka map dikhao'], ['use maps.route pune mumbai', 'mumbai se pune kitna door hai rasta dikhao'], ['sum 45 + 55', 'calculator me 45 plus 55 karo'],
    ['side do:on,place:left,words:scroll down karo', 'left wale me scroll down karo'], ['side do:start,parts:place:left,words:youtube,place:right,words:notepad', 'left side youtube right side notepad laga do'],
    ['page popup true', 'cookie wala hatao', 'cookies ko reject karo'], ['page popup', 'popup hata do yaar', 'close the pulp up'], ['page save 3 picture sunset', 'teesri photo ko download karo naam rakho sunset'], ['page save 4 picture river', 'download the forth picture and name it as river'], ['page fill email sam@example.com', 'email wala box me likho sam@example.com'], ['page choose price sort', 'price ke hisab se sort kar do'],
  ] as const) assert.deepEqual(said.map((s) => `${s} -> ${means(s)}`), said.map((s) => `${s} -> ${want}`));
  assert.equal(loosen('ye tab band kar do'), 'close the tab'); assert.equal(loosen('Antic hammer'), 'untick hammer'); assert.equal(loosen('nayi tab me youtube kholo'), 'open a new tab and open youtube');
});
test('an address the ear has joined with "open" is opened; one that begins with that word stays', () => {
  assert.equal(loosen('opengov.uk'), 'open gov.uk'); assert.equal(loosen('Hey Jarvis, opengov.uk.'), 'Hey Jarvis, open gov.uk'); for (const s of ['openai.com', 'openstreetmap.org', 'open bbc.com']) assert.equal(loosen(s), s);
});
test('a remark, a question and the text of a message are left alone', () => {
  for (const s of ['the first video was good yaar', 'map of delhi is wrong', 'open source software kya hota hai', 'mera video peeche reh gaya', 'cookies khana hai', 'he said pause kar do', 'naam rakho mera sunset', 'zoom meeting kab hai', 'the second one is better', 'maine tab band kar diya', 'is video me kaun hai', 'notepad kya hota hai', 'send Rahul a message that the forst video is good', 'delete the first one', 'what is the first video?', 'tell mummy main ghar aa raha hu', 'The first photo.'])
    assert.equal(loosen(s), s);
});
/* What is dictated is different: there everything that follows is the text. */
test('a line is for one order: what follows it, a place on the screen or a second order, is never swallowed', () => {
  const four = 'open the map of Tokyo on the top left. Blend a video on the top right. BBC.com on the bottom left and notepad on the bottom right.'; assert.equal(loosen(four), four); assert.match(means(four), /place:topleft.*place:topright.*place:bottomleft.*place:bottomright/);
  for (const s of ['open the map of Delhi', 'show me the map of Pune', 'delhi ka map dikhao', 'search in google hotels in goa', 'google pe dhundo cricket score', 'find on google best phone', 'youtube pe kesariya laga', 'mumbai se pune kitna door hai'])
    for (const more of [' on the top left. Notepad on the bottom right', ' on the left and notepad on the right', ', then open notepad', ' and open notepad', ' aur notepad kholo', ' and then play the first video', '. Close the tab']) assert.equal(loosen(s + more), s + more);
  assert.equal(loosen('open the map of Trinidad and Tobago'), 'search for Trinidad and Tobago on Google Maps'); assert.equal(loosen('open the notepad and right milk, bread and open questions'), 'open the notepad and write milk, bread and open questions'); assert.equal(means('open the map of delhi and open notepad'), 'site maps delhi + front notepad.exe notepad');
});
