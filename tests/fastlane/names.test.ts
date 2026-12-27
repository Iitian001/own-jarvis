/** Own names, playing on an unknown page, pages that did not open, and names for saved files. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Control, Look } from '../../shared/index.ts';
import { instant, type Act, type Ctx } from '../../server/fastlane/grammar.ts';
import { keyOf, naming, ownSite, pageOf, type Own } from '../../server/fastlane/names.ts';
import { broken, playButton } from '../../server/fastlane/pages.ts';

const music: Own = { key: keyOf('my music app'), name: 'my music app', url: 'https://music.example.in/' }, editor: Own = { key: keyOf('my editor'), name: 'my editor', target: 'Notepad' };
const x = (more: Partial<Ctx> = {}): Ctx => ({ apps: ['Notepad', 'Calculator', 'Spotify Music'], open: [], people: () => [], files: [], own: [music, editor], ...more });
const acts = (s: string, c = x()): Act[] | undefined => { const h = instant(s, c); return h?.kind === 'do' ? h.acts : undefined; };
const said = (s: string): string => { const a = acts(s)?.[0]; return a?.do === 'tell' ? a.text : JSON.stringify(a); };

test('the owner gives a name, uses it, lists it and takes it away', () => {
  assert.deepEqual(acts('Call music.example.in my music app'), [{ do: 'name', name: 'my music app', url: 'https://music.example.in/' }]); assert.deepEqual(acts('call music dot example dot in my music app'), [{ do: 'name', name: 'my music app', url: 'https://music.example.in/' }]);
  assert.deepEqual(acts('Call notepad my editor'), [{ do: 'name', name: 'my editor', target: 'Notepad' }]); assert.deepEqual(acts('when I say house radio open https://radio.example.org/Live'), [{ do: 'name', name: 'house radio', url: 'https://radio.example.org/Live' }]);
  assert.deepEqual(acts('open my music app'), [{ do: 'site', id: 'own:musicapp' }]); assert.deepEqual(acts('open my editor'), [{ do: 'app', name: 'Notepad' }]); assert.deepEqual(acts('close my music app', x({ open: [] })), [{ do: 'closeSite', id: 'own:musicapp' }]);
  assert.match(said('show my names'), /my music app/); assert.deepEqual(acts('forget my music app'), [{ do: 'unname', key: 'musicapp' }]); assert.equal(acts('forget my birthday'), undefined);
});
test('"my website" is a name too: the owner has one', () => {
  assert.deepEqual(acts('call workshop.example.in my website'), [{ do: 'name', name: 'my website', url: 'https://workshop.example.in/' }]); const own = [{ key: keyOf('my website'), name: 'my website', url: 'https://workshop.example.in/' }];
  assert.deepEqual(acts('open my website', x({ own })), [{ do: 'site', id: 'own:website' }]); for (const s of ['open a website', 'close this website', 'open the website of the bank']) assert.ok(!acts(s, x({ own }))?.some((a) => 'id' in a && a.id === 'own:website'), s); assert.match(said('call workshop.example.in website'), /does not work as a name/);
});
test('a name never replaces a known service or program, and near copies of known addresses are not saved', () => {
  assert.match(said('call evil.example.com whatsapp'), /already called/); assert.match(said('call evil.example.com notepad'), /already called/); assert.equal(typeof pageOf('youtub.com'), 'string'); assert.equal(typeof pageOf('http://music.example.in'), 'string');
  for (const s of ['call mom', 'call Rahul my friend', 'call me later', 'my favourite colour is blue', 'open notepad and call evil.example.com my bank']) assert.ok(!acts(s)?.some((a) => a.do === 'name'), s);
  assert.equal(naming('remember milk as my list', { apps: [], names: (n) => [n] }), null); assert.ok(ownSite(music)!.hosts.includes('www.music.example.in'));
});
test('open and play', () => {
  assert.deepEqual(acts('open my music app and play the top song'), [{ do: 'site', id: 'own:musicapp' }, { do: 'playHere', q: 'the top song', name: 'my music app', id: 'own:musicapp', host: 'music.example.in' }]);
  assert.deepEqual(acts('open music.example.org and play a song')?.map((a) => a.do), ['open', 'playHere']); assert.equal((acts('open music.example.org and play Kesariya') as { q: string }[])[1]!.q, 'Kesariya'); assert.equal(acts('open youtube and play lofi beats')?.[1]?.do, 'play');
});
test('names for saved files', () => {
  const c = x({ open: [{ hwnd: '1', app: 'mspaint.exe', names: ['paint'] }] }), name = (s: string) => { const a = acts(s, c)?.[0]; return a?.do === 'saveAs' ? `${a.name}|${a.folder ?? ''}` : undefined; };
  assert.equal(name('save it as my house in pictures'), 'my house|Pictures'); assert.equal(name('save it as my house'), 'my house|'); assert.equal(name('save it as the old bridge in pictures'), undefined); assert.equal(name('save it as the garden in pictures'), 'the garden|Pictures');
  for (const s of ['a pdf', 'my template', 'the same name', 'a copy', 'the original', 'a word document', 'a letter', 'the plan']) assert.equal(name(`save it as ${s}`), undefined, s); assert.equal(name('save it as the same file in documents'), undefined);
});
test('a sum can be copied and pasted in one sentence', () => { assert.deepEqual(acts('open calculator and work out 12 plus 30 and copy it')?.map((a) => a.do), ['sum', 'keys']); });

let y = 0; const c = (role: string, name: string, at?: number[], value?: string): Control => ({ ref: `d${++y}`, role, name, box: at ?? [100, 100 + y * 30, 80, 24], ...(value ? { value } : {}) }) as unknown as Control;
const look = (controls: Control[], more: Partial<Look> = {}): Look => { return { app: 'chrome.exe', title: 'Page - Google Chrome', controls: [c('document', 'Page', [0, 80, 1200, 800], more.url), ...controls], ...more } as Look; };
test('a page that did not open is seen as such, and a page about errors is not', () => {
  assert.match(broken(look([c('heading', 'This site can’t be reached'), c('text', 'ERR_NAME_NOT_RESOLVED')]))!, /no site at this address/); assert.match(broken(look([c('text', 'x')], { url: undefined, controls: [c('document', 'a', [0, 0, 900, 900], 'chrome-error://chromewebdata/')] }))!, /error/);
  assert.equal(broken(look([c('heading', 'How to fix ERR_NAME_NOT_RESOLVED'), c('text', 'No internet help')], { url: 'https://help.example.com/' })), undefined); assert.match(broken(look([], { app: 'firefox.exe', title: 'Server Not Found — Mozilla Firefox' }))!, /no site/);
});
test('the right Play button', () => {
  const bar = c('button', 'Play', [500, 840, 40, 40]), hero = c('button', 'Play', [200, 300, 60, 30]), one = c('button', 'Play Kesariya', [200, 420, 30, 30]), two = c('button', 'Play Tum Hi Ho', [200, 470, 30, 30]), l = look([bar, two, one, hero], { url: 'https://music.example.in/' });
  assert.equal(playButton(l, 'a song'), hero); assert.equal(playButton(l, 'the top song'), one); assert.equal(playButton(l, 'tum hi ho'), two); assert.equal(playButton(l, 'something else'), undefined); assert.equal(playButton(look([c('button', 'Play Store'), c('button', 'Play for real money')]), 'a song'), undefined);
});

test('a site that only answers with an error is not "done"', async () => {
  const { sorry } = await import('../../server/fastlane/pages.ts'); const look = (title: string, names: string[]) => ({ app: 'msedge.exe', title, url: 'https://en.wikipedia.org/w/index.php?search=x', controls: names.map((name, i) => ({ ref: `d${i}`, role: 'text', name, box: [100, 200 + i * 30, 300, 20], enabled: true })) }) as never;
  assert.match(sorry(look('Wikimedia Error - Microsoft Edge', ['Error', 'Too many requests. Please email noc for more information.'])) ?? '', /too many requests/); assert.match(sorry(look('404 Not Found', ['404 Not Found', 'nginx'])) ?? '', /no page/);
  assert.equal(sorry(look('Chandrayaan-3 - Wikipedia', ['Chandrayaan-3', 'The lander was not found after 2 weeks'])), undefined); assert.equal(sorry(look('Error 404 explained - Blog', Array.from({ length: 60 }, (_, i) => `404 Not Found, part ${i}`))), undefined);
});
