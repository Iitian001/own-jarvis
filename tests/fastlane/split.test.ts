/** One screen, split: a task on each side, and going on with one of them. What counts is which window stands where and what it shows, never the answer alone. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ctx } from '../../server/fastlane/grammar.ts';
import { sideOf, stands } from '../../server/fastlane/sides.ts';
import { split, splits, task } from '../../server/fastlane/split.ts';
import { review } from '../../server/screen/review.ts';
import { nothing, type By } from '../../server/screen/types.ts';
import { rig as routines } from '../protocols/rig.ts';
import { plays, run, type SplitRig } from '../screen/split-rig.ts';

const L = [400, 450] as const, R = [1200, 450] as const, X: Ctx = { apps: ['Google Chrome', 'Notepad', 'Calculator', 'Spotify', 'File Explorer', 'Paint'], open: [], people: () => [], files: [] };
const sure = async (r: SplitRig, s: string): Promise<string> => { const x = await r.say(s); assert.ok(x.handled && x.ok, `${s}: ${JSON.stringify(x)}`); return x.say ?? ''; };
/** place:kind:name of every part */
const told = (s: string): string => { const p = split(s, X); return p?.do === 'start' ? p.parts.map((q) => { const t = task(q.words, X, p.sure); return `${q.place}=${t ? t.name : '?'}`; }).join(', ') : p ? `${p.do} ${'place' in p ? p.place ?? '' : ''} ${'words' in p ? p.words : ''}`.trim() : ''; };

test('the words: which task goes to which side', () => {
  for (const [s, want] of [
    ['play lofi on the left and open Wikipedia on the right', 'left="lofi" on YouTube, right=Wikipedia'], ['YouTube on the left and notepad on the right', 'left=YouTube, right=Notepad'], ['Hey Jarvis, please open GitHub on the right and Wikipedia on the left.', 'right=GitHub, left=Wikipedia'],
    ['split the screen: doomsday trailer on the left, weather in Delhi on the right', 'left="doomsday trailer" on YouTube, right="weather in Delhi" on Google'], ['split the screen, doomsday trailer on the left, whether in Delhi on the right', 'left="doomsday trailer" on YouTube, right="weather in Delhi" on Google'], ['split the screen between github and nasa.gov', 'left=GitHub, right=nasa.gov'],
    ['open youtube, wikipedia, github and notepad in four corners', 'topleft=YouTube, topright=Wikipedia, bottomleft=GitHub, bottomright=Notepad'], ['do these side by side: search black holes on wikipedia, play rock and roll', 'left="black holes" on Wikipedia, right="rock and roll" on YouTube'], ['open youtube and wikipedia side by side', 'left=YouTube, right=Wikipedia'],
    ['left me youtube kholo aur right me wikipedia', 'left=YouTube, right=Wikipedia'], ['ek taraf youtube doosri taraf notepad kholo', 'left=YouTube, right=Notepad'], ['youtube left me aur wikipedia right me kholo', 'left=YouTube, right=Wikipedia'], ['on the left play lofi and on the write open notepad', 'left="lofi" on YouTube, right=Notepad'],
    ['left me kishore kumar chalao aur right me notepad kholo', 'left="kishore kumar" on YouTube, right=Notepad'], ['the map of Paris on the left and open notepad and type buy milk on the right', 'left=the map of Paris, right=Notepad'], ['Wikipedia on the left, GitHub top right and notepad bottom right', 'left=Wikipedia, topright=GitHub, bottomright=Notepad'], ['play relaxing piano on the left and open, get hub on the right', 'left="relaxing piano" on YouTube, right=GitHub'], ['this on the left and github on the right', 'left=this window, right=GitHub'],
    ['on the bottom right-type milk and bread', 'on bottomright type milk and bread'], ['on the bottom right type, call the bank', 'on bottomright type call the bank'], ['on the left scroll down', 'on left scroll down'], ['on the right search for black holes', 'on right search for black holes'], ['pause the left one', 'on left pause'], ['pause the 1 on the top right', 'on topright pause'], ['Paused the one on the top-right.', 'on topright pause'], ['Was the one on the top right.', 'on topright pause'], ['pause the one the top right', 'on topright pause'], ['right wale ko pause karo', 'on right pause karo'], ['scroll the right side down', 'on right scroll down'], ['mute the left video', 'on left mute the video'],
    ['swap the sides', 'swap'], ['close the right side', 'close right'], ['only the left one', 'full left'], ['make the left one full screen', 'full left'], ['make the right one bigger', 'big right'], ['make the left one smaller', 'small left'], ['add calculator bottom right', 'add bottomright open calculator'], ['show both again', 'back'],
  ] as const) assert.equal(told(s), want, s);
});
test('sentences that are not about sides stay with the others', () => {
  for (const s of ['what is on the left', 'scroll to the right', 'move notepad to the left', 'play turn left', 'turn left', 'do not open youtube on the left and wikipedia on the right', 'when I say study time open notepad on the left and calculator on the right', 'close the left tab', 'open notepad and calculator', 'put chrome left and set the volume to 30', 'search for rock and roll', 'add milk to my list', 'why is the video on the left', 'open the right file']) assert.ok(!splits(s, X), s);
  assert.equal(task('I was', X), undefined); assert.equal(task('scroll down', X), undefined); assert.equal(task('send rahul a message', X), undefined);
});
test('where a window stands, with the invisible borders and the taskbar of Windows', () => {
  const s = [[0, 0, 1920, 1080], [1920, 0, 1920, 1080]]; assert.equal(sideOf([-7, 0, 974, 1039], s), 'left'); assert.equal(sideOf([953, 0, 974, 1039], s), 'right'); assert.equal(sideOf([953, 516, 974, 523], s), 'bottomright'); assert.equal(sideOf([-7, 0, 974, 523], s), 'topleft'); assert.equal(sideOf([-8, -8, 1936, 1056], s), undefined); assert.equal(sideOf([300, 100, 900, 700], s), undefined);
  assert.equal(sideOf([1913, 0, 974, 1039], s), 'left', 'the left half of the second screen'); assert.ok(stands([953, 516, 500, 640], 'bottomright', s), 'a program that cannot be a quarter'); assert.ok(!stands([0, 0, 960, 1040], 'right', s));
});

test('two pages: each in a window of its own, with one tab, the video plays, and no empty tab is left', () => run(async (r) => {
  const say = await sure(r, 'play lofi on the left and open Wikipedia on the right'); assert.match(say, /^Left: Playing "lofi hip hop radio" on YouTube\.\nRight: Wikipedia is open\.$/);
  assert.match(r.url(...L)!, /youtube\.com\/watch/); assert.equal(r.url(...R), 'https://en.wikipedia.org/'); assert.notEqual(r.at(...L), r.at(...R)); assert.equal(r.browsers.length, 3); assert.deepEqual(r.browsers.map((b) => b.tabs.length), [1, 1, 1]); assert.equal(r.b.tab!.url, 'https://news.example/', "the owner's own page is as it was"); assert.deepEqual(r.b.w.rect, [100, 50, 1100, 760], 'and stays where it was');
}));
test('no browser is open yet: the pages start it, twice', () => run(async (r) => { await sure(r, 'open Wikipedia on the left and GitHub on the right'); assert.equal(r.url(...L), 'https://en.wikipedia.org/'); assert.equal(r.url(...R), 'https://github.com/'); assert.equal(r.browsers.length, 2); }, false));
test('a page and a program, and words typed into it', () => run(async (r) => {
  await sure(r, 'YouTube on the left and calculator on the right'); assert.match(r.url(...L)!, /youtube/); assert.match(r.at(...R)!.title, /Calculator/);
  r.d.on1['app:Notepad'] = (d) => { d.notepad(); }; assert.match(await sure(r, 'the map of Paris on the left and open notepad and type buy milk on the right'), /Right: Wrote it in Notepad/); assert.match(r.url(...L)!, /google\.com\/maps/); const pad = r.at(...R)!; assert.match(pad.app, /notepad/); assert.deepEqual(Object.values(r.d.pages(pad)), ['buy milk']);
  await sure(r, 'on the right type and bread'); assert.deepEqual(Object.values(r.d.pages(pad)), ['buy milkand bread']); assert.match(r.url(...L)!, /maps/);
  await sure(r, 'on the right write, dinner with friends at 7'); await sure(r, 'on the right right call Sam at 6'); assert.deepEqual(Object.values(r.d.pages(pad)), ['buy milkand breaddinner with friends at 7call Sam at 6'], 'write and type are the same in an editor, and the ear cannot tell write from right'); assert.ok(!(await r.say('on the right write a letter to my boss')).ok); assert.ok(!Object.values(r.d.pages(pad)).join().includes('boss'));
}));
test('a site that is open nowhere comes into the window in front, not into the one that was looked through last', () => run(async (r) => {
  await sure(r, 'YouTube on the left and Wikipedia on the right'); const front = r.d.front!, other = r.d.wins.find((w) => w !== front && /chrome/.test(w.app))!, was = other.url; await sure(r, 'open bbc.com'); await sure(r, 'open Instagram'); assert.equal(r.d.front, front); assert.match(front.url!, /instagram/); assert.equal(other.url, was);
}));
test('four corners', () => run(async (r) => {
  await sure(r, 'open youtube, wikipedia, github and calculator in four corners'); assert.match(r.url(300, 200)!, /youtube/); assert.match(r.url(1200, 200)!, /wikipedia/); assert.match(r.url(300, 700)!, /github/); assert.match(r.at(1200, 700)!.title, /Calculator/);
}));
test('one side fails: the other one is done, and the answer says so', () => run(async (r) => {
  const x = await r.say('open my homework folder on the left and Wikipedia on the right'); assert.ok(x.handled && !x.ok); assert.match(x.say!, /^Left: I do not know.*\nRight: Wikipedia is open\.$/s); assert.equal(r.url(...R), 'https://en.wikipedia.org/');
}));
test('Google wants to know whether a person is there: said, not called done, and never answered', () => run(async (r) => {
  const real = r.d.web!.open; r.d.web!.open = (u) => { real(u.replace(/^https:\/\/www\.google\.com\/search\?/, 'https://www.google.com/sorry/index?')); }; r.d.wins = r.d.wins.filter((w) => w !== r.b.w); r.browsers.length = 0;
  const x = await r.say('weather in Delhi on the left and calculator on the right'); assert.ok(x.handled && !x.ok); assert.match(x.say!, /^Left: Google wants to know first whether you are a person.*\nRight: Calculator is open\.$/);
}));
test('a window of the owner is moved only when the sentence names it', () => run(async (r) => {
  r.b.add('https://github.com/', 'GitHub'); await sure(r, 'open github on the left and Wikipedia on the right'); assert.equal(r.at(...L), r.b.w, 'the page they named was in front there'); assert.equal(r.browsers.length, 2); assert.equal(r.b.tabs.length, 2);
}));
test('a page that only calls itself GitHub is not taken for it', () => run(async (r) => { r.b.add('https://evil.example/', 'GitHub'); await sure(r, 'open github on the left and Wikipedia on the right'); assert.notEqual(r.at(...L), r.b.w); assert.equal(r.url(...L), 'https://github.com/'); }));
test('this window on one side', () => run(async (r) => { await sure(r, 'this on the left and Wikipedia on the right'); assert.equal(r.at(...L), r.b.w); assert.equal(r.url(...R), 'https://en.wikipedia.org/'); }));

test('going on with one side: the other one stays as it is', () => run(async (r) => {
  await sure(r, 'play lofi on the left and open Wikipedia on the right'); const left = r.at(...L)!, right = r.at(...R)!;
  await sure(r, 'on the right search for black holes'); assert.equal(r.at(...R), right); assert.match(right.url!, /wikipedia\.org\/w\/index\.php\?search=black%20holes/); assert.match(left.url!, /watch/); assert.equal(r.browser(right).tabs.length, 1);
  r.d.log.length = 0; await sure(r, 'on the left scroll down'); assert.equal(r.d.front, left); assert.ok(r.d.log.includes('wheel'));
  await sure(r, 'pause the left one'); assert.equal(plays(r.browser(left)), false); assert.ok(!r.d.log.some((x) => x.startsWith('media'))); assert.match(await sure(r, 'pause the left one'), /already/); await sure(r, 'play the left one'); assert.equal(plays(r.browser(left)), true);
  await sure(r, 'on the right open github'); assert.equal(r.at(...R), right); assert.equal(right.url, 'https://github.com/'); assert.equal(r.at(...L), left);
  await sure(r, 'swap the sides'); assert.equal(r.at(...L), right); assert.equal(r.at(...R), left);
  await sure(r, 'add calculator bottom right'); assert.match(r.at(1200, 700)!.title, /Calculator/); assert.equal(r.at(1200, 200), left, 'the video made room'); assert.equal(r.at(...L), right);
  await sure(r, 'only the left one'); assert.deepEqual(right.rect, [0, 0, 1600, 900]); await sure(r, 'show both again'); assert.equal(r.at(300, 450), right); assert.equal(r.at(1200, 200), left); assert.match(r.at(1200, 700)!.title, /Calculator/);
  await sure(r, 'close the bottom right one'); assert.ok(!r.d.wins.some((w) => /Calculator/.test(w.title))); await sure(r, 'make the right one bigger'); assert.deepEqual(left.rect, [800, 0, 800, 900], 'a quarter with room below it becomes a half');
  await sure(r, 'close the right side'); assert.ok(!r.d.wins.includes(left)); assert.ok(r.d.wins.includes(right)); assert.ok(r.d.wins.includes(r.b.w));
}));
const LINE = /The window that filled the screen is on the (left|top) now\./;
test('one window fills the screen: it goes to the other half, that is said, and it can be big again', () => run(async (r) => {
  r.b.w.rect = [-8, -8, 1616, 876]; assert.match(await sure(r, 'open Wikipedia on the right'), LINE); assert.equal(r.at(...L), r.b.w); assert.deepEqual(r.b.w.rect, [0, 0, 800, 900]); assert.equal(r.url(...R), 'https://en.wikipedia.org/'); assert.equal(r.b.tabs.length, 1);
  await sure(r, 'only the left one'); assert.deepEqual(r.b.w.rect, [0, 0, 1600, 900]); await sure(r, 'show both again'); assert.equal(r.at(...L), r.b.w); assert.equal(r.url(...R), 'https://en.wikipedia.org/'); assert.doesNotMatch(await sure(r, 'open GitHub on the right'), LINE);
}));
test('the same for a corner and for a program', () => run(async (r) => { r.b.w.rect = [0, 0, 1600, 900]; assert.match(await sure(r, 'open calculator on the top right'), LINE); assert.deepEqual(r.b.w.rect, [0, 0, 800, 900]); assert.match(r.at(1200, 200)!.title, /Calculator/); }));
test('it stays where it is: it fills only a part, it is off limits or runs with higher rights, it is the one that was named, or nothing was opened', async () => {
  const big = [0, 0, 1600, 900] as [number, number, number, number];
  await run(async (r) => { const w = [...r.b.w.rect!]; assert.doesNotMatch(await sure(r, 'open calculator on the right'), LINE); assert.deepEqual(r.b.w.rect, w); });
  for (const [app, more] of [['keepass.exe', {}], ['mmc.exe', { admin: true }]] as const) await run(async (r) => { const n = r.d.win(app, 'Some program', [], { rect: [...big], ...more }); assert.doesNotMatch(await sure(r, 'open calculator on the right'), LINE, app); assert.deepEqual(n.rect, big, app); });
  await run(async (r) => { r.b.add('https://github.com/', 'GitHub'); r.b.w.rect = [...big]; assert.doesNotMatch(await sure(r, 'open github on the right'), LINE); assert.equal(r.at(...R), r.b.w); });
  await run(async (r) => { r.b.w.rect = [...big]; const x = await r.say('open my homework folder on the right'); assert.ok(!x.handled || !x.ok); assert.deepEqual(r.b.w.rect, big); });
});
test('several windows fill the screen: the one in front makes room, the ones behind stay', async () => {
  const big = [0, 0, 1600, 900] as [number, number, number, number], pile = (r: SplitRig) => { r.b.w.rect = [...big]; const n = r.d.win('winword.exe', 'Letter - Word', [], { rect: [...big] }), m = r.d.win('acrobat.exe', 'Bill.pdf', [], { rect: [...big] }); return { n, m }; };
  await run(async (r) => { const { n, m } = pile(r); assert.match(await sure(r, 'open calculator on the right'), LINE); assert.deepEqual([m.rect, n.rect, r.b.w.rect], [[0, 0, 800, 900], big, big]); assert.equal(r.at(...L), m); assert.match(r.at(...R)!.title, /Calculator/); });
  await run(async (r) => { const { n, m } = pile(r); r.d.wins = [r.b.w, m, n, ...r.d.wins.filter((x) => ![r.b.w, m, n].includes(x))]; assert.match(await sure(r, 'open Wikipedia on the left'), /on the right now/); assert.equal(r.at(...R), r.b.w); assert.equal(r.url(...L), 'https://en.wikipedia.org/'); assert.deepEqual([m.rect, n.rect], [big, big]); });
  // The one in front may not be moved, or is the one that was named: then no other one is moved in its place. A small window on top changes nothing.
  for (const [app, more] of [['keepass.exe', {}], ['mmc.exe', { admin: true }]] as const) await run(async (r) => { const { n, m } = pile(r), x = r.d.win(app, 'Some program', [], { rect: [...big], ...more }); assert.doesNotMatch(await sure(r, 'open calculator on the right'), LINE, app); assert.deepEqual([x.rect, m.rect, n.rect, r.b.w.rect], [big, big, big, big], app); });
  await run(async (r) => { const { n, m } = pile(r); r.b.add('https://github.com/', 'GitHub'); r.d.wins = [r.b.w, ...r.d.wins.filter((x) => x !== r.b.w)]; assert.doesNotMatch(await sure(r, 'open github on the right'), LINE); assert.equal(r.at(...R), r.b.w); assert.deepEqual([m.rect, n.rect], [big, big]); });
  await run(async (r) => { const { n, m } = pile(r); r.d.win('mspaint.exe', 'Untitled - Paint', [], { rect: [500, 200, 400, 300] }); await sure(r, 'open calculator on the right'); assert.deepEqual([m.rect, n.rect], [[0, 0, 800, 900], big]); });
});

/** The ordinary windows: how many there are, and everything that is open in them. */
const plain = (r: SplitRig): string => JSON.stringify(r.browsers.filter((b) => !b.masked).map((b) => b.tabs.map((t) => t.url))), secret = (r: SplitRig, at: readonly [number, number]): boolean => !!r.browser(r.at(...at)!)?.masked;
/** The owner's own private window with one page in it, in front. Jarvis did not open it. */
const veiled = (r: SplitRig, url = 'https://news.example/', name = 'News'): SplitRig['browsers'][number] => { r.d.web!.key!('ctrl+shift+n'); const b = r.browsers.at(-1)!; b.tabs = []; b.add(url, name); return b; };
test('from a private window every new side is private, and no tab of the ordinary one is fetched', async () => {
  await run(async (r) => { r.b.add('https://github.com/', 'GitHub'); const v = veiled(r), was = plain(r), rect = [...r.b.w.rect!]; v.w.rect = [0, 0, 1600, 900];
    assert.match(await sure(r, 'open github on the right'), LINE); assert.equal(r.url(...R), 'https://github.com/'); assert.ok(secret(r, R)); assert.equal(r.at(...L), v.w); assert.equal(plain(r), was); assert.deepEqual(r.b.w.rect, rect); assert.equal(v.tabs.length, 1); assert.equal(r.browser(r.at(...R)).tabs.length, 1, 'no empty tab'); });
  await run(async (r) => { await sure(r, 'open incognito'); const was = plain(r); await sure(r, 'play lofi on the left and open Wikipedia on the right'); assert.match(r.url(...L)!, /youtube\.com\/watch/); assert.equal(r.url(...R), 'https://en.wikipedia.org/'); assert.ok(secret(r, L) && secret(r, R)); assert.notEqual(r.at(...L), r.at(...R)); assert.equal(plain(r), was);
    await sure(r, 'on the right search for black holes'); await sure(r, 'on the right open github'); assert.equal(r.url(...R), 'https://github.com/'); assert.ok(secret(r, R)); await sure(r, 'add bbc.com bottom right'); assert.match(r.url(1200, 700)!, /bbc\.com/); assert.ok(secret(r, [1200, 700])); assert.equal(plain(r), was); });
  await run(async (r) => { veiled(r); const was = plain(r); await sure(r, 'open youtube, wikipedia, github and calculator in four corners'); assert.ok(([[300, 200], [1200, 200], [300, 700]] as const).every((p) => secret(r, p))); assert.match(r.at(1200, 700)!.title, /Calculator/); assert.equal(plain(r), was); });
});
test('the private window that shows the named site takes the side itself', () => run(async (r) => { const v = veiled(r, 'https://github.com/', 'GitHub'), was = plain(r); await sure(r, 'open github on the left and Wikipedia on the right'); assert.equal(r.at(...L), v.w); assert.ok(secret(r, R)); assert.equal(plain(r), was); }));
test('an ordinary side from before is not used for a new page from a private window, but what is said about that side stays there', () => run(async (r) => {
  await sure(r, 'open Wikipedia on the left and GitHub on the right'); const old = r.at(...R)!; veiled(r); const was = plain(r); await sure(r, 'open bbc.com on the right'); assert.match(r.url(...R)!, /bbc\.com/); assert.ok(secret(r, R)); assert.equal(plain(r), was); assert.equal(old.url, 'https://github.com/');
  await sure(r, 'on the left search for black holes'); assert.match(r.url(...L)!, /wikipedia\.org\/w\/index\.php\?search=black%20holes/); assert.ok(!secret(r, L));
}));
test('no private window can be opened, or it is not in front at the last moment: said, and nothing is opened in the ordinary one', async () => {
  await run(async (r) => { veiled(r); const was = plain(r), key = r.d.web!.key!; r.c.openWaitMs = 300; r.d.web!.key = (k) => (k === 'ctrl+shift+n' ? true : key(k)); const x = await r.say('open Wikipedia on the right'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /private window did not open.*nothing .*ordinary/i); assert.equal(plain(r), was); assert.equal(r.browsers.length, 2); });
  await run(async (r) => { const v = veiled(r), was = plain(r), who = { run: r.ctx.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'open bbc.com' }), ownerText: 'open bbc.com', by: 'owner' as By, signal: new AbortController().signal }; r.d.wins = [r.b.w, v.w, ...r.d.wins.filter((x) => x !== r.b.w && x !== v.w)]; await assert.rejects(r.c.act({ do: 'open', url: 'https://www.bbc.com/', built: true, veiled: true }, 'desktop', who), /did not open it in your ordinary one/); assert.equal(plain(r), was); });
});
test('"in incognito" in the sentence itself: all its pages are private, and the ordinary window stays as it is', async () => {
  for (const s of ['open youtube on the left and wikipedia on the right in incognito', 'open youtube in incognito on the left and wikipedia on the right', 'incognito me youtube left me aur wikipedia right me kholo', 'open youtube and wikipedia side by side in a private window']) await run(async (r) => { const was = plain(r); await sure(r, s); assert.match(r.url(...L)!, /youtube/, s); assert.match(r.url(...R)!, /wikipedia/, s); assert.ok(secret(r, L) && secret(r, R), s); assert.equal(plain(r), was, s); });
  await run(async (r) => { await sure(r, 'open wikipedia on the left and github on the right in incognito'); assert.ok(secret(r, L) && secret(r, R)); assert.equal(plain(r), '[["about:newtab"]]', 'the browser had to be started first, and nothing was opened there'); }, false);
  await run(async (r) => { const was = plain(r); await sure(r, 'open github on the right in incognito'); assert.equal(r.url(...R), 'https://github.com/'); assert.ok(secret(r, R)); assert.equal(plain(r), was); });
});
test('review: a further private window from a private one passes only for the owner', () => {
  const level = (by: By, veiled?: boolean): string => review({ do: 'keys', chord: 'ctrl+shift+n' }, { ...nothing('desktop', 'chrome.exe', 'New Tab - Google Chrome'), opaque: false }, { ownerText: 'open wikipedia on the right', by, ownPort: 1, ...(veiled ? { veiled } : {}) }).level;
  assert.equal(level('owner', true), 'go'); assert.notEqual(level('owner'), 'go'); for (const by of ['model', 'macro'] as By[]) assert.notEqual(level(by, true), 'go');
});
test('quick, but not blind: the right address with an error on the page is not called open', () => run(async (r) => {
  await sure(r, 'open Wikipedia on the left and GitHub on the right'); const x = await r.say('on the right search for denied'); assert.match(r.url(...R)!, /github\.com\/search\?q=denied/); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /^Not finished: github\.com did not open: the site does not let me in/);
}));
test('nothing is done twice: a window that stands on its side is not placed again, and a page is read once when its address and its name are there', () => run(async (r) => {
  await sure(r, 'open Wikipedia on the left and GitHub on the right'); r.d.log.length = 0; let reads = 0; const ask = r.d.ask.bind(r.d); r.d.ask = (op, m) => { if (op === 'list') reads++; return ask(op, m); };
  await sure(r, 'on the right search for black holes'); assert.ok(!r.d.log.some((x) => x.startsWith('win')), r.d.log.join(' | ')); assert.ok(reads <= 12, `${reads} reads`); r.d.log.length = 0; await sure(r, 'only the left one'); await sure(r, 'show both again'); assert.deepEqual(r.d.log.filter((x) => x.startsWith('win')), ['win max', 'win left']);
}));
test('search on a side means the search field of the site that stands there; a page without one is no such site, and then the web is asked', () => run(async (r) => {
  await sure(r, 'open bbc.com on the left and Wikipedia on the right'); const b = r.browser(r.at(...L)), got: string[] = [], other = r.url(...R); b.tab!.draw = (put) => { const f = put('q', 'edit', 'Search free photos', [300, 20, 400, 36], { onSet: () => { got.push(f.value ?? ''); } }); };
  await sure(r, 'on the left search for waterfall'); assert.deepEqual(got, ['waterfall']); assert.match(b.tab!.url, /bbc\.com/); assert.equal(r.url(...R), other); assert.ok(!r.browsers.some((x) => x.opened.some((u) => /google/.test(u))));
  b.tab!.draw = (put) => { put('h', 'text', 'Hello', [20, 20, 400, 30]); }; await sure(r, 'on the left search for waterfall'); assert.match(r.url(...L)!, /google\.com\/search\?q=waterfall/);
}));
test('two videos at the same time, and one of them is paused', () => run(async (r) => {
  await sure(r, 'play lofi on the left and play doomsday trailer on the right'); const a = r.browser(r.at(...L)), b = r.browser(r.at(...R)); assert.ok(plays(a) && plays(b)); assert.notEqual(a, b); await sure(r, 'pause the right one'); assert.ok(plays(a)); assert.ok(!plays(b));
}));
test('the owner moved a window: where it stands now counts, not what was remembered', () => run(async (r) => {
  await sure(r, 'open Wikipedia on the left and GitHub on the right'); const w = r.at(...L)!, g = r.at(...R)!; w.rect = [800, 0, 800, 900]; g.rect = [0, 0, 800, 900]; await sure(r, 'on the left search for tensorflow'); assert.match(g.url!, /github\.com\/search\?q=tensorflow/); assert.equal(w.url, 'https://en.wikipedia.org/');
}));
test('nothing on that side: said, and nothing is touched', () => run(async (r) => { const x = await r.say('on the left scroll down'); assert.ok(x.handled && !x.ok); assert.match(x.say!, /no window on the left/); assert.ok(!r.d.log.includes('wheel')); assert.equal((await r.say('click subscribe on the left')).handled, false); }));
test('the browser window of the owner with several tabs is not closed as a side', () => run(async (r) => { r.b.add('https://github.com/', 'GitHub'); await sure(r, 'open github on the left and Wikipedia on the right'); const x = await r.say('close the left side'); assert.ok(!x.ok); assert.match(x.say!, /one of yours and has 2 tabs/); assert.ok(r.d.wins.includes(r.b.w)); }));
test('Jarvis has no hands: said, and nobody else guesses', () => run(async (r) => { r.d.watching = false; r.c.switched(false); const x = await r.say('open Wikipedia on the left and GitHub on the right'); assert.ok(x.handled && !x.ok); }));
test('routines leave the split to the fast lane, which remembers the sides', async () => { const r = await routines(); try { assert.equal((await r.say('open notepad on the left and calculator on the right')).handled, false); } finally { await r.app.close(); } });
test('review: the Pause button of a YouTube video passes only for the owner asking for exactly that', () => {
  const WATCH = 'https://www.youtube.com/watch?v=realreal001', level = (name: string, words: string, url = WATCH, by: By = 'owner', more: object = {}): string => review({ do: 'press', at: { ref: 'd1' }, is: { name } }, { ...nothing('desktop', 'chrome.exe', 'x - YouTube - Google Chrome'), role: 'button', name, labels: [name], opaque: false, url, ...more }, { ownerText: words, by, ownPort: 1 }).level;
  for (const [n, w] of [['Pause (k)', 'pause the left one'], ['Pause keyboard shortcut k', 'right wale ko pause karo'], ['Play (k)', 'play the left one']] as const) assert.equal(level(n, w), 'go', n);
  for (const [n, w] of [['Pause (k)', 'scroll down on the left'], ['Pause (k)', 'do not pause the left one'], ['Pause subscription', 'pause the left one'], ['Pause (k) and buy', 'pause the left one']] as const) assert.notEqual(level(n, w), 'go', `${n}: ${w}`);
  assert.notEqual(level('Pause (k)', 'pause the left one', 'https://evil.example/watch?v=realreal001'), 'go'); assert.notEqual(level('Pause (k)', 'pause the left one', 'https://www.youtube.com/paid'), 'go'); for (const by of ['model', 'macro'] as By[]) assert.notEqual(level('Pause (k)', 'pause the left one', WATCH, by), 'go'); assert.notEqual(level('Pause (k)', 'pause it', WATCH, 'owner', { labels: ['Pause (k)', 'Delete'] }), 'go');
});
