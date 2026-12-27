/**
 * Browsers on Windows 11 as they are, as far as that can be known without a Windows machine (27 Dec 2026). Fetching the window that got the tab: tests/fastlane/browser-front.test.ts.
 * The address is read from the page (Chromium gives it as the value of the page's document). The address field only proves that a window we do not know by name is a browser:
 * Chrome, Brave and Firefox show an address there without "https://", Chrome and Brave without "www." too; Edge shows all of it. A web app in a window of its own has no address field and no tabs.
 * A new tab has another address in every browser, and which form UI Automation reports is not proven. So every form that only the browser itself can have counts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hostOf } from '../../server/fastlane/names.ts';
import { FakeBrowser, FakeChats, youtube, type Clip } from '../screen/practice.ts';
import { run, type Rig } from '../screen/web-rig.ts';

const CLIPS: Clip[] = [{ title: 'Kesariya', id: 'realreal001' }, { title: 'Kesariya cover', id: 'realreal002' }];
const tube = (r: Rig, b = r.b): void => { b.sites = () => ({ name: 'kesariya - YouTube', draw: youtube(r.d, CLIPS, () => b.tab) }); };
/** Chrome with Google and with another search engine, the name Chrome and Brave give it outside, Edge outside and as its page calls itself, Firefox in a tab, in a new window and in a private one. */
const OWN = ['chrome://new-tab-page/', 'chrome://new-tab-page-third-party/', 'chrome://newtab/', 'edge://newtab/', 'https://ntp.msn.com/edge/ntp?locale=en-IN&title=New%20tab&dsp=1&sp=Bing', 'about:newtab', 'about:home', 'about:privatebrowsing'];

test('a browser we do not know whose address field shows no "https://" and no "www.": it is still known by that field', () => run(async (r) => {
  r.d.wins = []; r.d.web = undefined; const u = new FakeBrowser(r.d, 'surfer.exe', ' - Surfer'); u.short = true; u.add('https://news.example/', 'News'); tube(r, u);
  const t0 = Date.now(), x = await r.say('open youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(hostOf(u.tab!.url), 'youtube.com'); assert.equal(u.w.ctl.find((c) => c.name === 'Address and search bar')!.value, 'youtube.com/'); assert.doesNotMatch(x.say ?? '', /cannot see/); assert.ok(Date.now() - t0 < 1400, `${Date.now() - t0} ms`);
}));
test('a web app in a window of its own has no address field and no tabs: its page still tells its address, and "open youtube" goes there', () => run(async (r) => {
  r.d.wins = []; r.d.web = undefined; const app = new FakeBrowser(r.d, 'chrome.exe', ''); app.bare = true; tube(r, app); app.add('https://www.youtube.com/', 'YouTube'); r.d.shy = true; const pad = r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor')]);
  assert.equal(r.d.front, pad); assert.ok(!app.w.ctl.some((c) => c.role === 'tab' || c.name === 'Address and search bar')); const x = await r.say('open youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(r.d.front, app.w); assert.deepEqual(app.opened, [], 'not opened a second time');
}));
test('"close the tab" knows the browser\'s own new tab by the address each browser gives it', () => run(async (r) => {
  tube(r); await r.say('open youtube');
  for (const blank of OWN) { r.b.blank = blank; assert.ok((await r.say('open a new tab')).ok, blank); const n = r.b.tabs.length; assert.equal(r.b.tab!.url, blank); const x = await r.say('close the tab'); assert.ok(x.handled && x.ok, `${blank}: ${JSON.stringify(x)}`); assert.equal(r.b.tabs.length, n - 1, blank); assert.ok(!r.b.tabs.some((t) => t.url === blank), blank); }
  assert.equal(r.asks.length, 0);
}));
test('an address that only looks like a new tab is a page, and "close the tab" does not close it as an empty one', () => run(async (r) => {
  tube(r); await r.say('open youtube');
  for (const url of ['https://ntp.msn.com.evil.example/edge/ntp', 'https://evil.example/edge/ntp?u=https://ntp.msn.com/edge/ntp', 'https://ntp.msn.com/en-in/news', 'about:blank', 'chrome://settings/', 'chrome-extension://abcdefghijklmnop/newtab.html']) { r.b.add(url, 'New Tab'); const n = r.b.tabs.length, x = await r.say('close the tab'); assert.ok(!(x.handled && x.ok), `${url}: ${JSON.stringify(x)}`); assert.equal(r.b.tabs.length, n, url); assert.equal(r.b.tab!.url, url); }
}));
test('a second browser window that is minimised and shows something else stays minimised: nobody fetches it only to look for a tab', () => run(async (r) => {
  const two = new FakeBrowser(r.d, 'msedge.exe', ' - Personal - Microsoft\u200b Edge'); two.add('https://a.example/', 'A'); two.w.min = true; tube(r); r.d.wins = [r.b.w, two.w];
  const x = await r.say('open youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(two.w.min, true); assert.ok(!r.d.log.includes('front msedge.exe'), r.d.log.filter((l) => /^front/.test(l)).join()); assert.equal(r.d.front, r.b.w); assert.equal(hostOf(r.b.tab!.url), 'youtube.com'); assert.doesNotMatch(x.say ?? '', /cannot see/);
}));
test('a minimised browser window whose title names the site is put back and used: no second copy', () => run(async (r) => {
  const two = new FakeBrowser(r.d, 'msedge.exe', ' - Personal - Microsoft\u200b Edge'); tube(r, two); two.add('https://www.youtube.com/', 'YouTube'); two.w.min = true; r.d.wins = [r.b.w, two.w];
  const x = await r.say('open youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(two.w.min, false); assert.equal(r.d.front, two.w); assert.deepEqual(r.d.opened.filter((u) => /youtube/.test(u)), [], 'not opened a second time');
}));
test('WhatsApp allows one open page: a minimised window is looked at for it, and put back when it is not there', () => run(async (r) => {
  const two = new FakeBrowser(r.d, 'msedge.exe', ' - Personal - Microsoft\u200b Edge'), chats = new FakeChats([]); two.add('https://a.example/', 'A'); two.w.min = true; r.d.wins = [r.b.w, two.w];
  assert.ok((await r.say('open whatsapp')).handled); assert.equal(two.w.min, true, 'not there: minimised again'); assert.equal(r.b.opened.length, 1);
  r.b.opened.length = 0; r.b.tabs = [r.b.tabs[0]!]; two.w.min = false; two.add('https://web.whatsapp.com/', 'WhatsApp', chats.whatsapp(), false); two.w.min = true; r.d.wins = [r.b.w, two.w];
  const x = await r.say('open whatsapp'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(r.b.opened, [], 'no second copy, which would sign the first one out'); assert.equal(two.w.min, false); assert.equal(two.tab!.url, 'https://web.whatsapp.com/');
}));
