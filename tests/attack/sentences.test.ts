// What an owner really says, in English and Hinglish, on a laptop without apps and on one with them. Right column: what must happen at once, without a model and without a question.
// "model" means: not the instant lane, somebody has to think about it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instant, type Ctx } from '../../server/fastlane/grammar.ts';
import { address, siteNamed } from '../../server/fastlane/sites.ts';

const base: Ctx = { apps: ['Google Chrome', 'Microsoft Edge', 'Notepad', 'Calculator', 'Photos', 'Settings', 'File Explorer'], open: [{ hwnd: '1', app: 'chrome.exe', names: ['chrome', 'google chrome', 'browser'] }], people: () => [], files: [{ names: ['resume', 'resume.pdf'], path: 'C:\\Users\\o\\Documents\\resume.pdf' }] };
const full: Ctx = { ...base, apps: [...base.apps, 'WhatsApp', 'Telegram Desktop', 'Spotify', 'Netflix', 'Discord', 'Node.js'] };
const got = (s: string, x: Ctx): string => { const h = instant(s, x); return !h ? 'model' : h.kind !== 'do' ? h.kind : h.acts.map((a) => ('id' in a ? `${a.do} ${a.id}` : a.do === 'app' || a.do === 'front' ? `app ${a.name}` : a.do === 'open' ? `open ${a.url}` : a.do === 'use' ? `${a.recipe} ${a.args.q ?? ''}` : a.do === 'chat' ? `chat ${a.service} ${a.name}: ${a.text}` : a.do === 'play' ? 'first video' : a.do) + ('q' in a && a.do === 'site' && a.q ? ` "${a.q}"` : '')).join(' + '); };
/** sentence -> without apps -> with apps, when that differs */
const table = (rows: [string, string, string?][]): void => { for (const [x, i] of [[base, 1], [full, 2]] as const) assert.deepEqual(rows.map((r) => `${r[0]} -> ${got(r[0], x)}`), rows.map((r) => `${r[0]} -> ${r[i] ?? r[1]}`)); };

const YT = 'site youtube', WA: [string, string] = ['site whatsapp', 'app WhatsApp'];
test('opening a service: at once, on both laptops', () => table([
  ['open youtube', YT], ['youtube kholo', YT], ['youtube khol', YT], ['youtube chalao', YT], ['youtube open karo', YT], ['yt kholo na', YT], ['Jarvis, YouTube', YT], ['can you open youtube for me', YT],
  ['hey jarvis can you please open whatsapp', ...WA], ['whatsapp open kar do', ...WA], ['whatsapp open karna', ...WA], ['mera whatsapp kholo', ...WA], ['zara whatsapp khol dena', ...WA], ['open my whatsapp', ...WA], ['open whats app web version', 'site whatsapp'],
  ['insta khol do', 'site instagram'], ['insta kholo bhai', 'site instagram'], ['take me to netflix', 'site netflix', 'app Netflix'], ['netflix laga do', 'site netflix', 'app Netflix'], ['open jio cinema', 'site hotstar'], ['open my drive', 'site drive'],
  ['gmail pe jao', 'site gmail'], ['wapas youtube pe jao', YT], ['go back to youtube', YT], ['switch to gmail', 'site gmail'], ['open youtube and gmail', `${YT} + site gmail`],
  ['open whatsapp, telegram and instagram', 'site whatsapp + site telegram + site instagram', 'app WhatsApp + app Telegram Desktop + site instagram'], ['close the youtube tab', 'closeSite youtube'], ['youtube band kar do', 'closeSite youtube'],
]));
test('an address that is said or typed opens as it is; a near miss of a known one does not', () => {
  table([['open youtube.com', YT], ['open amazon.in', 'site amazon'], ['open flipkart dot com', 'site flipkart'], ['go to flipkart.com', 'site flipkart'], ['open github.com', 'site github'], ['open https://github.com', 'site github'], ['open whatsapp.com', 'site whatsapp'], ['open web.whatsapp.com', 'site whatsapp'], ['open gmail.com', 'site gmail'], ['open x.com', 'site x'],
    ['go to bbc.com', 'open https://bbc.com/'], ['open news.ycombinator.com', 'open https://news.ycombinator.com/'], ['open sbi.co.in', 'open https://sbi.co.in/'], ['open youtube.com and play kesariya', 'youtube.search kesariya + first video'],
    ['open resume.pdf', 'path'], ['open main.py', 'model'], ['open notes.txt', 'model'], ['open node.js', 'model', 'app Node.js']]);
  for (const s of ['youtub.com', 'whatsap.com', 'g00gle.com', 'faceb00k.com', 'web.whatsapp.com.evil.in', 'whatsapp.evil.com', 'youtube.co', 'instagrarn.com', 'xn--youtub-abc.com', 'javascript:alert(1)', 'file:///c:/x.com', 'user@evil.com', '192.168.1.1', 'localhost']) assert.equal(address(s), undefined, s);
});
test('searching and playing: at once, with exactly the words that were said', () => table([
  ['play believer by imagine dragons on youtube', 'youtube.search believer by imagine dragons + first video'], ['play how to train your dragon on youtube', 'youtube.search how to train your dragon + first video'], ['youtube par arijit singh ke gaane chalao', 'youtube.search arijit singh ke gaane + first video'], ['youtube pe cricket highlights lagao', 'youtube.search cricket highlights + first video'], ['open youtube then play kesariya', 'youtube.search kesariya + first video'],
  ['youtube pe search karo python tutorial', 'youtube.search python tutorial'], ['youtube me python tutorial dhundo', 'youtube.search python tutorial'], ['search on youtube for python tutorial', 'youtube.search python tutorial'], ['search for python tutorial on youtube please', 'youtube.search python tutorial'], ['search youtube for how to mute and unmute zoom', 'youtube.search how to mute and unmute zoom'],
  ['find iphone 15 on amazon', 'amazon.search iphone 15'], ['search amazon for iphone and ipad', 'amazon.search iphone and ipad'], ['flipkart pe shoes dikhao', 'site flipkart "shoes"'], ['search flipkart for a black t-shirt under 500', 'site flipkart "a black t-shirt under 500"'], ['google weather in delhi', 'web.search weather in delhi'], ['google par mausam search karo', 'web.search mausam'], ['search wikipedia for alan turing', 'site wikipedia "alan turing"'], ['maps pe petrol pump dhundo', 'site maps "petrol pump"'],
  ['spotify pe arijit singh bajao', 'site spotify "arijit singh"', 'model'], ['open twitter and search for elon', 'site x "elon"'],
]));
test('sentences that mean something else do not open a service', () => table([
  'open the whatsapp image in downloads', 'who made telegram', 'who owns whatsapp', 'what is instagram', 'is youtube down', 'tell me about netflix', 'how do i delete my facebook account', 'delete my facebook account', 'log out of whatsapp', "don't open whatsapp", 'whatsapp mat kholo', 'do not close youtube', 'open youtube if it rains',
  'open the x file', 'open x folder', 'open maps of india', 'open slides about cats', 'open the docs folder', 'open google earth', 'open youtube studio', 'open whatsapp settings', 'gaana chalao', 'buy iphone on amazon', 'order pizza on zomato', 'call rahul on whatsapp', 'open youtube and play kesariya and turn the volume up',
].map((s) => [s, 'model'])));
test('a name that is only close to a service never opens it', () => {
  for (const s of ['discard', 'interest', 'wikimedia', 'twister', 'thread', 'notions', 'office 360', 'icalendar', 'fxtwitter', 'dotcom', 'canvas', 'motion', 'telegraph', 'translated']) assert.equal(siteNamed(s)?.name, undefined, s);
  for (const [s, id] of [['whatsap', 'whatsapp'], ['instagran', 'instagram'], ['telegarm', 'telegram'], ['flipcart', 'flipkart'], ['netflex', 'netflix']] as const) assert.equal(siteNamed(s)?.id, id, s);
  const x: Ctx = { ...base, files: [{ names: ['Flipcart'], path: 'C:\\Users\\o\\Flipcart.xlsx' }] }; assert.equal(got('open flipcart', x), 'path', 'a file with exactly this name is meant, not a shop with nearly this name');
});
test('a message keeps its words, its person and its service', () => table([
  ['message Rahul saying hi', 'chat whatsapp Rahul: hi'], ['message Rahul saying that I am late', 'chat whatsapp Rahul: I am late'], ['message Rahul saying that is fine', 'chat whatsapp Rahul: that is fine'], ['message Rahul saying "see you at 5"', 'chat whatsapp Rahul: see you at 5'], ['message Rahul saying the word "no" is not "yes"', 'chat whatsapp Rahul: the word "no" is not "yes"'],
  ['message Mom saying don\'t forget the milk', "chat whatsapp Mom: don't forget the milk"], ['rahul ko whatsapp karo ki main late hoon', 'chat whatsapp rahul: main late hoon'], ['message Rahul on whatsapp saying meet me on telegram saying hi', 'chat whatsapp Rahul: meet me on telegram saying hi'], ['send a telegram message to Priya saying hi', 'chat telegram Priya: hi'],
  ['message Rahul on signal saying hi', 'model'], ['message Rahul on instagram saying hi', 'model'], ['signal pe Rahul ko message karo ki hi', 'model'], ['message Rahul saying if you are free call me', 'model'],
]));
