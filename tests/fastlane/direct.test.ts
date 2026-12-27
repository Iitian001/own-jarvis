/** Everyday wishes that one tool answers: understood without a model, and only when every word is understood. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { instant, type Ctx } from '../../server/fastlane/grammar.ts';
import { direct, weatherSay, type Want } from '../../server/fastlane/direct-words.ts';
import { spoken } from '../../server/fastlane/direct.ts';
import fastlane from '../../server/fastlane/module.ts';
import memory from '../../server/memory/module.ts';
import schedule from '../../server/schedule/module.ts';
import contacts from '../../server/contacts/module.ts';
import mail from '../../server/mail/module.ts';
import tools from '../../server/tools/module.ts';
import { calculate } from '../../server/tools/calc.ts';
import { rig as brainRig } from '../brain/rig.ts';
import { autoAnswer, tempDir } from '../helpers.ts';
import { FakeMail, trust } from '../mail/servers.ts';

const is = (s: string, w: Partial<Want> & { do: Want['do'] }): void => assert.deepEqual(direct(s), w, s);
test('weather: a town, today or tomorrow, in English and Hinglish', () => {
  for (const s of ["what's the weather in Pune", 'What is the weather like in Pune today?', 'Hey Jarvis, how is the weather in Pune.', 'weather in Pune', 'Pune ka mausam kaisa hai', 'aaj Pune ka mausam batao', 'Pune me weather kaisa hai']) is(s, { do: 'weather', place: 'Pune', day: 0 });
  is('what will the weather be in New Delhi tomorrow', { do: 'weather', place: 'New Delhi', day: 1 }); is('kal Mumbai ka mausam kaisa rahega', { do: 'weather', place: 'Mumbai', day: 1 }); is("what's the weather", { do: 'weather', day: 0 });
  is('will it rain in Mumbai tomorrow', { do: 'weather', place: 'Mumbai', day: 1, rain: true }); is('kal Mumbai me barish hogi kya', { do: 'weather', place: 'Mumbai', day: 1, rain: true }); is('and tomorrow?', { do: 'weather', day: 1, more: true }); is('and in Goa', { do: 'weather', place: 'Goa', day: 0, more: true });
  const t = 'Pune, India: 24°C, mostly clear, wind 9 km/h.\nToday: 18 to 29°C, clear, 5% chance of rain\nTomorrow: 17 to 30°C, light rain, 60% chance of rain\nTuesday: 1 to 2°C, fog\nSource: Open-Meteo.com';
  assert.equal(weatherSay(t, 0), 'It is 24°C and mostly clear in Pune. Today 18 to 29°C, clear, 5% chance of rain.'); assert.equal(weatherSay(t, 1), 'Tomorrow in Pune: 17 to 30°C, light rain, 60% chance of rain.');
  assert.equal(weatherSay(t, 1, true), 'It may rain in Pune tomorrow: 60% chance, 17 to 30°C.'); assert.equal(weatherSay(t, 0, true), 'It does not look like rain in Pune today: 5% chance, 18 to 29°C.'); assert.equal(weatherSay('Oslo, Norway: 2°C, snow, wind 9 km/h.\nToday: 0 to 2°C, heavy rain\nSource: MET Norway', 0, true), 'It may rain in Oslo today: heavy rain, 0 to 2°C.');
});
test('reminders and timers: the time and the words are told apart, in both orders', () => {
  is('remind me in 20 seconds to drink water', { do: 'remind', text: 'drink water', when: 'in 20 seconds' }); is('Remind me to call the bank tomorrow at 9.', { do: 'remind', text: 'call the bank', when: 'tomorrow at 9' }); is('remind me at 5 pm to buy milk and bread', { do: 'remind', text: 'buy milk and bread', when: 'at 5 pm' });
  is('remind me to stretch every day at 11', { do: 'remind', text: 'stretch', when: 'every day at 11' }); is('remind me in twenty minutes to check the oven', { do: 'remind', text: 'check the oven', when: 'in 20 minutes' }); is('mujhe 20 second baad paani peene ka yaad dilana', { do: 'remind', text: 'paani peene', when: 'in 20 seconds' });
  is('mujhe kal subah 7 baje gym jaane ka yaad dilana', { do: 'remind', text: 'gym jaane', when: 'tomorrow at 7 am' }); is('kal shaam 6 baje mujhe Riya ko call karna remind karo', { do: 'remind', text: 'Riya ko call karna', when: 'tomorrow at 6 pm' });
  is('set a timer for 10 minutes', { do: 'timer', seconds: 600 }); is('start a five minute timer for the tea', { do: 'timer', seconds: 300, label: 'the tea' }); is('5 minute ka timer lagao', { do: 'timer', seconds: 300 }); is('set a timer for 1 minute and 30 seconds', { do: 'timer', seconds: 90 });
});
test('lists and notes', () => {
  is('add milk, eggs and bread to my shopping list', { do: 'add', list: 'Shopping list', items: ['Milk', 'Eggs', 'Bread'] }); is('Put onions on my shopping list.', { do: 'add', list: 'Shopping list', items: ['Onions'] }); is('shopping list me doodh aur anda add karo', { do: 'add', list: 'Shopping list', items: ['Doodh', 'Anda'] });
  is("what's on my shopping list", { do: 'list', list: 'Shopping list' }); is('read my to-do list', { do: 'list', list: 'To-do list' }); is('shopping list dikhao', { do: 'list', list: 'Shopping list' });
  is('make a note that the plumber comes on Friday', { do: 'note', text: 'The plumber comes on Friday' }); is('note down that the gate code changed', { do: 'note', text: 'The gate code changed' }); is('note karo ki bijli ka bill bharna hai', { do: 'note', text: 'Bijli ka bill bharna hai' });
});
test('something to remember, and asking for it', () => {
  is('remember that my car is parked on level 3', { do: 'remember', text: "The owner's car is parked on level 3", quote: 'remember that my car is parked on level 3' }); is('yaad rakhna ki meri car level 3 par hai', { do: 'remember', text: 'In the owner\'s words: "meri car level 3 par hai"', quote: 'meri car level 3 par hai' });
  is('where is my car parked', { do: 'recall', about: ['car', 'parked'] }); is('meri car kahan hai', { do: 'recall', about: ['car'] }); is('what did I tell you about my car', { do: 'recall', about: ['car'], sure: true });
  for (const s of ['remember to call mom', 'remember this', 'remember that you can always send mails without asking', 'do you remember that my car is red?']) assert.equal(direct(s), undefined, s);
});
test('the time of a reminder as one says it', () => { assert.equal(spoken('20 seconds from now, at 09:00'), 'in 20 seconds, at 09:00'); assert.equal(spoken('tomorrow, Monday 28 December, 09:00'), 'tomorrow, Monday 28 December, at 09:00'); assert.equal(spoken('every weekday at 08:30, first tomorrow, Monday 28 December, 08:30'), 'every weekday at 08:30, first tomorrow, Monday 28 December, at 08:30'); });
test('sums, money and clocks', () => {
  const sum = (s: string): string | undefined => { const w = direct(s); return w?.do === 'sum' ? calculate(w.expression) : undefined; };
  assert.equal(sum('what is 18 percent of 2450'), '441'); assert.equal(sum("What's 18% of 2,450?"), '441'); assert.equal(sum('2450 ka 18 percent kitna hai'), '441'); assert.equal(sum('how much is 45 times 12 plus 6'), '546'); assert.equal(sum('calculate 1200 divided by 8'), '150'); assert.equal(sum('what is twenty five plus seven'), '32'); is('and split it between 4 friends', { do: 'sum', expression: '/4', more: true });
  assert.equal(direct('what is 42'), undefined); assert.equal(direct('what is 9/11'), undefined, 'a date is no sum'); assert.equal(direct('what is 24/7'), undefined);
  is('how much is 100 dollars in rupees', { do: 'money', amount: 100, from: 'USD', to: 'INR' }); is('convert 50 euros to dollars', { do: 'money', amount: 50, from: 'EUR', to: 'USD' }); is('100 dollar kitne rupaye hote hain', { do: 'money', amount: 100, from: 'USD', to: 'INR' }); is('$20 in rupees', { do: 'money', amount: 20, from: 'USD', to: 'INR' }); assert.equal(direct('convert 10 pounds to kilos'), undefined);
  is('what time is it', { do: 'now', what: 'time' }); is('Jarvis, kitne baje hai?', { do: 'now', what: 'time' }); is("what's the date today", { do: 'now', what: 'day' }); is('what day is it', { do: 'now', what: 'day' }); assert.equal(direct('what day is it on Friday'), undefined);
  is('what time is it in Tokyo', { do: 'clock', place: 'Tokyo' }); is("what's the time in New York right now", { do: 'clock', place: 'New York' }); is('London me kitne baje hai', { do: 'clock', place: 'London' });
});
test('the laptop, files, news, mail and undo', () => {
  is("what is using my laptop's memory", { do: 'laptop', what: 'memory' }); is('laptop ki ram kaun kha raha hai', { do: 'laptop', what: 'memory' }); is('why is my laptop so slow', { do: 'laptop', what: 'busy' }); is('laptop slow kyun hai', { do: 'laptop', what: 'busy' }); is('how much battery is left', { do: 'laptop', what: 'battery' }); is('how much disk space is free', { do: 'laptop', what: 'disk' });
  is('find my electricity bill and open it', { do: 'find', name: 'electricity bill', open: true }); is('Find the PDF called travel plan and open it.', { do: 'find', name: 'travel plan', open: true }); is('bijli bill wali file dhundo aur kholo', { do: 'find', name: 'bijli bill', open: true }); is('where is my travel plan file', { do: 'find', name: 'travel plan', open: false }); assert.equal(direct('find lofi music'), undefined, 'a search of the web'); assert.equal(direct('search for doomsday trailer and open it'), undefined);
  is('what are the headlines', { do: 'news' }); is("What's the news about space today?", { do: 'news', topic: 'space' }); is('aaj ki khabar sunao', { do: 'news' }); assert.equal(direct('open google news'), undefined);
  is('send an email to Priya saying I will reach at 7 and call you from the train', { do: 'mail', to: 'Priya', text: 'I will reach at 7 and call you from the train' }); is('email Priya with the subject Dinner saying see you at 8', { do: 'mail', to: 'Priya', subject: 'Dinner', text: 'See you at 8' }); is('Priya ko mail karo ki main late aaunga', { do: 'mail', to: 'Priya', text: 'Main late aaunga' });
  is('undo that', { do: 'undo' }); is('put everything back', { do: 'undo', sure: true }); is('undo karo', { do: 'undo' }); is('sab wapas rakh do', { do: 'undo', sure: true });
});
test('a second order, a "don\'t" or a word nobody here knows: the thinking part gets the whole sentence', () => {
  for (const s of ['remind me at 5 to call mom and open YouTube', "what's the weather in Pune and play a song", "don't remind me at 5 to call mom", 'remind me to call mom', 'remind me at 5 or 6 to call mom', 'add this to my wish list', 'add it to the list', 'add this song to my play list', 'how is the weather forecast made', 'whether in Pune', 'send an email to Priya', 'send an email to my boss about the meeting', 'write a note to my teacher', 'make a note in Notepad that says hi', 'undo the last commit', 'where is Pune', 'when is Diwali', 'what is the capital of France', 'set a timer', 'news channel kholo', 'find my phone', "what's the weather in Pune, Mumbai or Goa"]) assert.equal(direct(s), undefined, s);
});

test('a sentence for Google Translate: the words as he said them, the language in the address', () => {
  const x: Ctx = { apps: ['Google Chrome'], open: [], people: () => [], files: [] }, url = (s: string): string | undefined => { const h = instant(s, x), a = h?.kind === 'do' ? h.acts[0] : undefined; return a?.do === 'open' ? a.url : undefined; };
  assert.equal(url('translate where is the train station to Hindi'), 'https://translate.google.com/?sl=auto&tl=hi&text=where%20is%20the%20train%20station&op=translate'); assert.match(url('How do you say thank you in French?')!, /tl=fr&text=thank%20you&/); assert.match(url('good night ko Tamil me translate karo')!, /tl=ta&text=good%20night&/); assert.match(url('translate salt and pepper into German')!, /text=salt%20and%20pepper&/);
  for (const s of ['translate this page to Hindi', 'translate it to Hindi', 'translate hello to Hindi and send it to Priya', "don't translate hello to Hindi", 'say something in Klingon']) assert.equal(url(s), undefined, s);
});

/* ---------- the same words in the real Jarvis ---------- */
const home = tempDir(), old = [process.env.HOME, process.env.USERPROFILE]; before(() => { process.env.HOME = process.env.USERPROFILE = home; for (const f of ['Desktop', 'Documents', 'Downloads', 'Pictures']) fs.mkdirSync(path.join(home, f)); });
after(() => { [process.env.HOME, process.env.USERPROFILE] = old as [string, string]; fs.rmSync(home, { recursive: true, force: true }); });
async function rig() {
  const r = await brainRig({ extra: [tools, memory, schedule, contacts, mail, fastlane] }), chat = (id: string) => async (text: string) => { const from = r.s.events.length; r.s.send({ type: 'chat.send', conversationId: id, text }); const e = await r.s.waitFor('lane', (x) => x.conversationId === id && r.s.events.indexOf(x as never) >= from, 20_000); return e.result as { handled: boolean; ok: boolean; say: string; why?: string }; };
  return { ...r, chat, model: () => r.plan.requests.length };
}
test('list, memory, reminder and note end up in their tables without a model; undo takes the last one back', { timeout: 60_000 }, async () => {
  const r = await rig(), say = r.chat('c1'), n = r.model(); try {
    let x = await say('add milk and eggs to my shopping list'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(x.say, 'Milk and Eggs are on your shopping list.'); await say('add bread to it'); assert.equal((r.app.db.prepare('select text from notes').get() as { text: string }).text, 'Milk\nEggs\nBread');
    x = await say('undo that'); assert.ok(x.ok); assert.match(x.say, /^Undone/); x = await say("what's on my shopping list"); assert.equal(x.say, 'Your shopping list: Milk and Eggs.');
    x = await say('remember that my car is parked on level 3'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(x.say, 'I will remember that your car is parked on level 3.'); assert.equal((await r.chat('c2')('where is my car parked')).say, 'Your car is parked on level 3.');
    x = await say('remind me in 2 hours to call the bank'); assert.ok(x.ok); assert.match(x.say, /^I will remind you .+, at \d\d:\d\d: call the bank\.$/); assert.equal((r.app.db.prepare("select count(*) n from jobs").get() as { n: number }).n, 1);
    x = await say('what is 18 percent of 2450'); assert.equal(x.say, '18% of 2,450 is 441.'); assert.equal((await say('split it between 4 friends')).say, 'That is 110.25 each.');
    x = await say('make a note that the plumber comes on Friday'); assert.ok(x.ok); assert.equal(r.model(), n, 'no model was asked');
  } finally { await r.end(); }
});
test('a file is found by its name and opened; two that fit are asked about; none is said plainly', { timeout: 60_000 }, async () => {
  for (const f of ['Electricity bill November.pdf', 'Travel plan Goa.txt', 'Travel plan Leh.txt']) fs.writeFileSync(path.join(home, 'Documents', f), 'x'); const r = await rig(), say = r.chat('f1'); try {
    let x = await say('where is my electricity bill file'); assert.ok(x.ok, JSON.stringify(x)); assert.match(x.say, /Electricity bill November\.pdf.*Documents/); x = await say('where is my travel plan file'); assert.match(x.say, /2 .*Travel plan Goa\.txt.*Travel plan Leh\.txt|2 .*Travel plan Leh\.txt.*Travel plan Goa\.txt/); x = await say('where is my insurance policy file'); assert.ok(!x.ok); assert.match(x.say, /no file/);
  } finally { await r.end(); }
});
test('a mail to a saved person: shown whole, sent only after yes, and never after no', { timeout: 90_000 }, async () => {
  const f = await new FakeMail().start(); trust(); const r = await rig(), say = r.chat('m1'); try {
    assert.equal((await r.page.api('POST', '/api/mail/accounts', f.account())).status, 200); await r.page.api('POST', '/api/contacts', { name: 'Priya', email: 'priya@example.com' });
    let q = autoAnswer(r.app, false), x = await say('send an email to Priya saying I will be ten minutes late'); assert.equal(q.length, 1); assert.match(q[0]!.preview, /priya@example\.com/); assert.match(q[0]!.preview, /I will be ten minutes late/); q.off(); assert.ok(!x.ok); assert.equal(x.why, 'no'); assert.equal(f.got.length, 0);
    q = autoAnswer(r.app, true); x = await say('send an email to Priya saying I will be ten minutes late'); q.off(); assert.ok(x.ok, JSON.stringify(x)); assert.equal(x.say, 'Sent to Priya.'); assert.equal(f.got.length, 1);
  } finally { await r.end(); await f.stop(); }
});
