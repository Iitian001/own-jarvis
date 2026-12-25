import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asked, mask, reasonOf, whole } from '../../server/journal/words.ts';
import { journalWish } from '../../server/journal/module.ts';
import { maskLog } from '../../server/journal/report.ts';

test('what was asked stays, the text itself does not', () => {
  for (const [t, w] of [
    ['open notepad', 'open notepad'], ['Hide everything!', 'Hide everything!'], ['why is it so complicated?!', 'why is it so complicated?!'], ['open notepad and type hello my dear friend', 'open notepad and type […]'], ['type my secret plan and press enter', 'type […] and press enter'], ['type hello and save it as shopping list', 'type […] and save it as […]'], ['write a poem about the sea', 'write a poem about the sea'], ['what type of music is this', 'what type of music is this'],
    ['send a message to Priya saying the doctor called', 'send a message to Priya […]'], ['message Priya on WhatsApp that I am late', 'message Priya […]'], ['Priya ko message karo ki main late hoon', 'Priya ko message karo […]'], ['hello dosto likho', '[…] likho'], ['remember that the key is under the stone', 'remember that […]'], ['hey Jarvis, open Spotify please', 'open Spotify please'], ['youtube kholo', 'youtube kholo'], ['email kholo', 'email kholo'], ['open VS Code', 'open VS Code'],
    ['write an email to Ravi that I quit', 'write an email to Ravi that […]'], ['in notepad type I hate my boss', 'in notepad type […]'], ['fill the form with John Smith 12 Elm Street', 'fill the form with […]'], ['send Rohan a message happy birthday', 'send Rohan […]'], ['send "I am ill" to Rohan', 'send […] to Rohan'], ['send happy birthday to Rohan on whatsapp', 'send […] to Rohan on whatsapp'], ['open whatsapp and send Rohan I am sick', 'open whatsapp and send Rohan […]'], ['tweet we are bankrupt', 'tweet […]'], ['post on x: we are bankrupt', 'post on x: […]'], ['write a note: safe behind the painting', 'write a note: […]'], ['send the report to Priya', 'send the report to Priya'], ['open new note pad', 'open new note pad'], ['search for red shoes', 'search for red shoes'], ['send an email to Priya about the meeting', 'send an email to Priya […]'],
    ['Summarise this:\nDear Anna,\nyour test came back', 'Summarise this: […]'],
  ] as const) assert.equal(asked(t), w, t);
  assert.ok(whole(asked('open notepad'))); assert.ok(!whole(asked('type hello there')));
});
test('passwords, codes and keys never get in, however they are said', () => {
  const secrets: [string, string][] = [['my password is correct horse battery', 'horse'], ['password swordfish', 'swordfish'], ['the pin is 4821', '4821'], ['4821', '4821'], ['type my password hunter2', 'hunter2'], ['the code is 9921', '9921'], ['enter otp 482 113', '482'], ['sign in to github with swordfish', 'swordfish'], ['log in to the bank with tulip99', 'tulip'], ['search for Tr0ub4dor&3', 'Tr0ub'], ['open https://a.com/reset?token=abcdef', 'abcdef'], ['open https://bob:pw12@a.com/', 'pw12'], ['call +91 98765 43210', '98765'], ['my card is 4111 1111 1111 1111', '4111'], ['use sk-proj-abcdefghijklmnopqrstuvwxyz012345', 'abcdefgh'], ['mera password hai gulabjamun', 'gulab'], ['set the wifi password to bluewhale', 'bluewhale'], ['the passcode for the door: 7744', '7744'], ['netflix password blue whale', 'blue'], ['use the key 9f8a7b6c5d4e', '9f8a'], ['my passwort ist Kuchen', 'Kuchen'], ['paste ghp_abcdefghijklmnopqrstuvwxyz0123456789', 'ghp_abc']];
  for (const [t, bad] of secrets) assert.ok(!asked(t).includes(bad), `${t} => ${asked(t)}`); assert.equal(asked('change my password'), 'change my password'); assert.equal(asked('the locker needs X1', (s) => s.replace('X1', '[secret]')), 'the locker needs [secret]');
});
test('masking keeps only known words: names, numbers, addresses, files and folders are gone', () => {
  const t = mask('Priya Sharma lives in Andheri, ravi@home.in, +91 98765 43210, C:\\Users\\Ravi Kumar\\Documents\\tax 2024.pdf, /home/ravi/x/y.txt, "Diwali budget.xlsx", report_final.docx, https://ravi.example.com/a, 192.168.1.20, order 445566'); for (const w of ['Priya', 'Sharma', 'Andheri', 'ravi', 'Ravi', 'Kumar', '98765', 'tax', 'Diwali', 'budget', 'final', 'example', '192', '445566']) assert.ok(!t.includes(w), `${w} in ${t}`);
  assert.equal(mask('open Obsidian and search Gulmohar'), 'open Obsidian and search […]'); assert.equal(mask('Notepad did not come to the front.'), 'Notepad did not come to the front.'); assert.equal(mask('Open the laptop', { never: new Set(['laptop']) }), 'Open the […]');
  assert.equal(reasonOf('There is no chat called exactly "Rohan Uncle" in WhatsApp.', 'message rohan hi'), 'There is no chat called exactly "Rohan […]" in WhatsApp.', 'only what the owner said himself');
});
test('a log line keeps the place in the code and loses the rest', () => {
  const m = (s: string) => mask(s), l = maskLog("TypeError: Cannot read properties of undefined (reading 'title') at look (C:\\Jarvis\\server\\screen\\control.ts:120:14) while reading C:\\Users\\Ravi\\tax.pdf", 'C:\\Jarvis', m); assert.match(l, /TypeError/); assert.match(l, /reading ' title '/); assert.match(l, /server\/screen\/control\.ts:120:14/); assert.ok(!/Ravi|tax|Jarvis\\/.test(l), l);
});
test('sentences about the journal, and nothing else', () => {
  for (const t of ['show me the journal', 'Jarvis, open the journal', 'journal dikhao', 'journal kholo']) assert.equal(journalWish(t)?.do, 'show', t); for (const t of ['what went wrong today', 'What went wrong today?', 'what did not work yesterday', 'aaj kya galat hua', 'kya galat hua aaj', 'what failed this week', 'what went wrong']) assert.equal(journalWish(t)?.do, 'wrong', t);
  for (const t of ['open my journal in notion', 'write in my journal', 'what went wrong today with the car', 'what went wrong in the war', 'show me the journal of medicine', 'what failed in 2008']) assert.equal(journalWish(t), undefined, t);
});
