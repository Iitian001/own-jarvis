/**
 * More of what the owner says all day, without the model: the player of a video, tabs, zoom, a new line, and several orders in one sentence.
 * First the words (which sentence becomes which step, and where), then the one new rule of review, then the steps on the pretend desk.
 * The same sentences by voice on real pages: tests/stage/chain.ts, chains "player", "tabs" and "several".
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instant, windowNames, type Act, type Ctx } from '../../server/fastlane/grammar.ts';
import { runWebTasks, webTasks, type WebTask } from '../../server/fastlane/web-tasks.ts';
import { review } from '../../server/screen/review.ts';
import { nothing, Refused, type By } from '../../server/screen/types.ts';
import { autoAnswer } from '../helpers.ts';
import { PAGE, youtube, type Clip } from '../screen/practice.ts';
import { run, type Rig } from '../screen/web-rig.ts';

const APPS = ['Google Chrome', 'Notepad', 'Calculator', 'Word', 'Excel', 'File Explorer', 'Paint', 'Settings'], win = (hwnd: string, app: string, title: string): Ctx['open'][number] => ({ hwnd, app, names: windowNames(app, title) });
const PAD = win('1', 'notepad.exe', 'Untitled - Notepad'), WORD = win('2', 'winword.exe', 'Letter - Word'), DIR = win('3', 'explorer.exe', 'bills - File Explorer'), WEB = win('4', 'chrome.exe', 'Storm sounds - YouTube - Google Chrome'), EXCEL = win('5', 'excel.exe', 'Book1 - Excel'), CODE = win('6', 'code.exe', 'main.ts - Visual Studio Code');
const at = (...open: Ctx['open']): Ctx => ({ apps: APPS, open, people: () => [], files: [] });
const word = (a: Act): string => { switch (a.do) { case 'keys': return a.chord; case 'player': return `player ${a.what}${a.times ? ` x${a.times}` : ''}`; case 'volume': return a.mute === undefined ? `volume ${a.level ?? ''}`.trim() : a.mute ? 'mute' : 'unmute'; case 'media': return a.what; case 'type': return `type ${JSON.stringify(a.text)}`; case 'window': return `${a.what}${a.windowId ? ' ' + a.windowId : ''}`; case 'focus': return `to ${a.windowId}`; case 'app': return `start ${a.name}`; case 'saveAs': return `save ${a.name}${a.folder ? ' in ' + a.folder : ''}`; case 'use': return `${a.recipe} ${a.args.q ?? ''}`.trim(); case 'play': return `play ${a.q}`; case 'site': return `site ${a.id}`; default: return a.do; } };
const got = (s: string, x: Ctx): string => { const h = instant(s, x); return !h ? 'model' : h.kind === 'do' ? h.acts.map(word).join(', ') : h.kind; };
const all = (x: Ctx, want: string, ...say: string[]): void => assert.deepEqual(say.map((s) => `${s} -> ${got(s, x)}`), say.map((s) => `${s} -> ${want}`));

test('full screen and back: the player decides when the step runs, a named window stays a window', () => {
  for (const x of [at(WEB), at(PAD), at()]) {
    all(x, 'player full', 'full screen', 'fullscreen', 'full-screen', 'Full screen, please.', 'Hey Jarvis, full screen.', 'go full screen', 'make it full screen', 'make this full screen', 'make the video full screen', 'put it in full screen', 'put the video in full screen', 'watch it in full screen', 'full screen mode', 'full screen karo', 'isko full screen karo', 'video full screen karo', 'video ko full screen kar do');
    all(x, 'player window', 'exit full screen', 'Exit full screen.', 'leave full screen', 'close full screen', 'get out of full screen', 'come out of full screen', 'exit fullscreen', 'full screen band karo', 'full screen hatao', 'full screen se bahar aao', 'normal screen');
  }
  all(at(PAD, WORD), 'to 2, max 2', 'make word full screen', 'word ko full screen karo'); all(at(PAD), 'max', 'maximise this window', 'isko bada karo', 'make it bigger');
  all(at(WEB), 'model', 'full screen is broken', 'why is it full screen', 'do not make it full screen', 'make it full screen and send it to Rahul');
});
test('sound: the video has its own, the laptop has its own', () => {
  all(at(WEB), 'player mute', 'mute the video', 'mute this video', 'mute it', 'video mute karo', 'video ki awaaz band karo'); all(at(WEB), 'player unmute', 'unmute the video', 'unmute it', 'unmute this', 'video ki awaaz chalu karo');
  all(at(WEB), 'volume 100', 'full volume', 'max volume', 'maximum volume', 'volume full karo', 'awaaz full karo');
  for (const x of [at(WEB), at()]) { all(x, 'mute', 'mute', 'mute the sound', 'awaaz band karo', 'sound off', 'turn off the sound', 'turn the sound off', 'mute karo'); all(x, 'unmute', 'unmute', 'awaaz chalu karo', 'sound on', 'turn the sound back on', 'turn on the sound'); }
});
test('ten seconds ahead and back are the player\'s; "go back" alone stays the browser\'s', () => {
  all(at(WEB), 'player ahead', 'skip ahead', 'skip forward', 'fast forward', 'fast-forward', 'skip ten seconds', 'skip 10 seconds', 'go forward ten seconds', 'forward ten seconds', 'skip ahead a bit', 'ten seconds ahead', 'thoda aage karo', 'aage karo', 'das second aage', 'video thoda aage karo');
  all(at(WEB), 'player back', 'go back ten seconds', 'go back 10 seconds', 'rewind', 'rewind the video', 'rewind ten seconds', 'rewind a bit', 'back ten seconds', 'go back a bit', 'skip back', 'thoda peeche karo', 'peeche karo', 'das second peeche');
  all(at(WEB), 'player ahead x3', 'skip thirty seconds', 'skip ahead 30 seconds', 'fast forward thirty seconds'); all(at(WEB), 'player back x2', 'go back twenty seconds', 'rewind 20 seconds');
  all(at(WEB), 'alt+left', 'go back', 'back', 'wapas jao', 'peeche jao'); all(at(WEB), 'alt+right', 'go forward', 'forward', 'aage jao'); all(at(WEB), 'next', 'skip', 'next video', 'agla video');
  all(at(WEB), 'player start', 'restart the video', 'Restart the video.', 'restart this video', 'play it from the beginning', 'play the video from the beginning', 'play from the start', 'start the video over', 'start the video again from the beginning', 'go back to the start of the video', 'video shuru se chalao', 'shuru se chalao');
  all(at(WEB), 'model', 'go ahead', 'skip five seconds', 'skip to the end', 'go back to the start', 'skip the intro and send it', 'restart', 'restart it', 'start over', 'play it again');
});
test('pause, go on, the next and the one before', () => {
  all(at(WEB), 'pause', 'pause', 'pause the video', 'pause this', 'pause karo', 'video roko', 'video pause karo', 'stop the video', 'stop the music'); all(at(WEB), 'play', 'play', 'resume the video', 'continue playing', 'keep playing', 'resume playing', 'play karo', 'video chalao', 'video chalu karo');
  all(at(WEB), 'next', 'play the next one', 'agla video chalao', 'agla gaana', 'agla wala'); all(at(WEB), 'prev', 'previous video', 'play the previous one', 'pichla video', 'pichla gaana', 'pichla video chalao');
  all(at(WEB), 'model', 'continue', 'carry on', 'roko'); // these also answer Jarvis itself
});
test('tabs, refresh and zoom go only where the key means that', () => {
  for (const x of [at(WEB), at(PAD), at(DIR)]) { all(x, 'ctrl+tab', 'next tab', 'Next tab.', 'go to the next tab', 'switch to the next tab', 'agla tab', 'tab badlo'); all(x, 'ctrl+shift+tab', 'previous tab', 'go to the previous tab', 'go back to the previous tab', 'pichla tab'); all(x, x.open[0] === PAD ? 'blank' : 'ctrl+t', 'new tab', 'open a new tab', 'naya tab', 'naya tab kholo', 'ek naya tab kholo'); }
  for (const x of [at(WORD), at(EXCEL)]) all(x, 'model', 'new tab', 'open a new tab'); // there Ctrl+T moves the paragraph, or makes a table
  for (const x of [at(WORD), at(EXCEL), at(CODE), at()]) all(x, 'model', 'next tab', 'previous tab', 'naya tab kholo', 'zoom in', 'zoom out', 'reset the zoom', 'refresh this', 'refresh karo', 'peeche jao', 'new line');
  // In a letter the letters themselves are meant, all of them, and a slide has its own; everywhere else it stays with the model as before.
  for (const x of [at(EXCEL), at(CODE), at()]) all(x, 'model', 'make the text bigger', 'make the text smaller');
  for (const s of ['make the text bigger', 'make the text smaller', 'make the font bigger']) { const h = instant(s, at(WORD)); assert.deepEqual(h?.kind === 'do' && h.acts, [{ do: 'work', what: 'office', order: { what: 'part', part: 'all', bigger: !/small/.test(s) } }], s); }
  all(at(WEB), 'ctrl+shift+t', 'reopen the closed tab', 'Reopen the closed tab.', 'reopen closed tab', 'reopen the tab', 'reopen the last tab', 'open the tab I just closed', 'bring back the tab', 'bring that tab back', 'undo close tab', 'restore the closed tab', 'band kiya hua tab wapas kholo', 'tab wapas kholo');
  for (const x of [at(PAD), at(WORD), at(DIR), at(CODE), at()]) all(x, 'model', 'reopen the closed tab', 'undo close tab', 'tab wapas kholo'); all(at(WEB), 'model', 'last tab', 'duplicate this tab', 'open a new window', 'reopen it', 'bring it back');
  for (const x of [at(WEB), at(DIR)]) { all(x, 'f5', 'refresh', 'refresh the page', 'reload', 'refresh this', 'refresh it', 'reload this page', 'refresh karo', 'page refresh karo', 'isko refresh karo'); all(x, 'alt+left', 'peeche jao'); }
  all(at(PAD), 'model', 'refresh', 'reload', 'refresh the page', 'refresh this', 'refresh karo', 'peeche jao', 'aage jao'); // F5 writes the time into Notepad
  for (const x of [at(WEB), at(PAD)]) { all(x, 'ctrl+plus', 'zoom in', 'Zoom in.', 'zoom in a bit', 'zoom in a little', 'zoom in more', 'zoom karo', 'zoom in karo', 'make the text bigger', 'make the page a bit bigger'); all(x, 'ctrl+minus', 'zoom out', 'zoom out a bit', 'zoom out karo', 'make the text smaller', 'zoom kam karo', 'Sum out.'); all(x, 'ctrl+0', 'reset the zoom', 'reset zoom', 'normal zoom', 'actual size', 'zoom 100 percent', 'zoom to 100%'); }
  all(at(DIR), 'model', 'zoom in', 'zoom out');
});
test('a new line is typed, and only in an editor; undo in a browser stays with the model', () => {
  all(at(PAD), 'type "\\n"', 'new line', 'New line.', 'next line', 'go to the next line', 'start a new line', 'nayi line', 'agli line pe jao'); for (const x of [at(WEB), at(WORD), at(DIR), at()]) all(x, 'model', 'new line', 'next line', 'nayi line');
  all(at(WEB), 'model', 'undo', 'undo that', 'redo'); all(at(PAD), 'ctrl+z', 'undo', 'undo that'); all(at(WEB), 'ctrl+c', 'copy that', 'copy this', 'copy it'); all(at(WEB), 'ctrl+a', 'select all', 'sab select karo'); all(at(WEB), 'enter', 'press enter');
});
test('the speech engine writes "switched to", and Notepad is also "the editor"', () => {
  all(at(WEB, PAD), 'to 1', 'switch to notepad', 'switched to notepad', 'Switched to Notepad.', 'Hey Jarvis, switched to Notepad.', 'notepad pe jao', 'notepad par jao', 'wapas notepad pe jao'); all(at(PAD, WEB), 'to 4', 'chrome pe jao'); all(at(WEB), 'model', 'calculator pe jao', 'upar pe jao'); all(at(WEB, PAD), 'front', 'switch to the editor', 'go to the editor'); all(at(WEB), 'start Notepad', 'open the editor', 'open editor', 'open the text editor', 'editor kholo');
  all({ ...at(WEB), apps: ['Google Chrome', 'Word'] }, 'model', 'open the editor'); // no Notepad on this laptop: no guess
});
test('several orders in one sentence: in order, and a later part is judged by the window the part before brings', () => {
  all(at(PAD), 'youtube.search storm sounds, play storm sounds, player full', 'play storm sounds on YouTube and make it full screen', 'play storm sounds on youtube and then full screen'); all(at(WEB), 'player mute, player full', 'mute the video and make it full screen'); all(at(WEB), 'pause, player window', 'pause and exit full screen');
  all(at(PAD), 'site wikipedia, ctrl+plus', 'open wikipedia and zoom in'); all(at(PAD), 'site wikipedia, ctrl+plus, scroll', 'open wikipedia, zoom in and scroll down'); all(at(WEB), 'ctrl+tab, f5', 'next tab and refresh');
  all(at(WEB), 'model', 'open word and zoom in', 'open excel and zoom in', 'open calculator and next tab'); all(at(WORD), 'start Notepad, ctrl+plus', 'open notepad and zoom in'); // Ctrl and plus is not zoom in Word, whatever was in front when the sentence began
  for (const x of [at(WEB), at(PAD)]) all(x, x.open[0] === PAD ? 'to 1, blank, type "hello", save notes' : 'start Notepad, blank, type "hello", save notes', 'open notepad and type hello then save it as notes', 'Open Notepad and type hello, then save it as notes.', 'open notepad, type hello and save it as notes', 'open notepad and type hello and save it as notes');
  all(at(WEB), 'start Notepad, blank, type "hello", save notes in Documents', 'open notepad and type hello then save it as notes in documents'); all(at(WEB), 'model', 'open notepad and type hello then save it as a pdf', 'open notepad and type hello then save it as notes and send it to Rahul', 'open notepad and type hello then save it as ..\\x', 'open word and type hello then save it as notes', 'open notepad and type hello then delete it');
});
test('the queue of web jobs takes "play the second one" and the player\'s words at the end, and nothing else', () => {
  const q = (s: string): string => { const t = webTasks(s); return t === undefined ? 'no' : t.length ? t.map((x) => (x.kind === 'youtube' ? `${x.play ? 'play' : 'search'} ${x.query}` : x.kind === 'result' ? `video ${x.nth}` : x.kind === 'player' ? `player ${x.act.what}` : x.kind === 'site' ? x.id : x.kind)).join(', ') : 'apart'; };
  for (const s of ['open YouTube, search for lofi and play the second one', 'Open YouTube, search for lofi and play the second one.', 'open youtube and search for lofi and play the second one', 'open youtube then search for lofi then play the second video']) assert.equal(q(s), 'search lofi, video 2', s);
  assert.equal(q('search for lofi on YouTube and play the first one'), 'search lofi, video 1'); assert.equal(q('play storm sounds on YouTube and make it full screen'), 'play storm sounds, player full'); assert.equal(q('Play storm sounds on YouTube, and then make it full screen.'), 'play storm sounds, player full');
  assert.equal(q('open youtube then search for lofi then play the first video then make it full screen'), 'search lofi, video 1, player full'); assert.equal(q('play lofi on youtube and mute it and make it full screen'), 'play lofi, player mute, player full');
  assert.equal(q('play rock and roll on youtube'), 'no', 'one search, as before'); assert.equal(q('search for how to make pasta and make it spicy on youtube'), 'no', 'words of a search are not an order'); assert.equal(q('play storm sounds on youtube and make it full screen and send it to Rahul'), 'no', 'the whole sentence goes on to the planner'); assert.equal(q('play lofi on youtube and play the second one'), 'apart', 'which one, then?');
});
test('what the speech engines really wrote for these sentences (spoken with three made voices, heard by both engines) means the same', () => {
  all(at(WEB), 'player mute', 'Muted.', 'muted', 'Newt the video.'); all(at(WEB), 'player mute, player full', 'Newt the video and make it full screen.'); // on the stage, twice in three takes all(at(WEB), 'player unmute', 'Unmuted.', 'Hey Jarvis, unmuted.'); all(at(WEB), 'pause', 'Paused the video.', 'paused this', 'Stopped the video.'); all(at(WEB), 'player ahead', 'Skipped 10 seconds.', 'Fast forwarded.', 'Fast-forward.'); all(at(WEB), 'f5', 'Refreshed the page.', 'reloaded the page');
  all(at(WEB), 'ctrl+t', 'New taboo.', 'new tabby', 'New tabber.', 'New Taber.'); all(at(WEB), 'player full', 'Full screener.'); all(at(WEB), 'ctrl+shift+tab', 'Previous taboo.'); all(at(PAD), 'type "\\n"', 'New lines.'); all(at(WEB, PAD), 'to 1', 'Switched to Notepad.');
  all(at(PAD), 'site wikipedia, ctrl+plus', 'Open Wikipedia and zoom in.', 'Hey Jarvis, open Wikipedia and zoom in.'); all(at(PAD), 'start Calculator, mute', 'Hey Jarvis, open calculator, and mute.');
  assert.deepEqual(webTasks('Hey Jarvis, open YouTube, search for Lofi and play the second one.'), [{ kind: 'youtube', query: 'lofi', play: false }, { kind: 'result', nth: 2 }]); assert.deepEqual(webTasks('Hey Jarvis, play Storm Sounds on YouTube and make it full screen.'), [{ kind: 'youtube', query: 'storm sounds', play: true }, { kind: 'player', act: { do: 'player', what: 'full' } }]);
  // heard wrong, and it could mean something else: these stay with the model, nothing is guessed
  all(at(WEB), 'model', 'Next table.', 'previous table', 'Vault screen.', 'Vol screen.', 'New tob.', 'Reset the zoo.', 'Unmute her.', 'Rado.', 'Pasted.', 'Its a new line.');
});
test('a part that needs the part before it is not tried when that one failed', async () => {
  const tasks: WebTask[] = [{ kind: 'youtube', query: 'lofi', play: false }, { kind: 'result', nth: 2 }, { kind: 'player', act: { do: 'player', what: 'full' } }, { kind: 'site', id: 'github' }], ran: string[] = [], said: string[] = [];
  const done = await runWebTasks(tasks, new AbortController().signal, async (t) => { ran.push(t.kind); if (t.kind === 'youtube') throw new Refused('now', 'The page did not come.'); return 'ok'; }, (l) => said.push(l));
  assert.equal(done, false); assert.deepEqual(ran, ['youtube', 'site'], 'the site is another job and is still opened'); assert.deepEqual(said, ['1. The page did not come.', '2. Not done, because the step before it did not work.', '3. Not done, because the step before it did not work.', '4. ok']);
});

const WATCH = 'https://www.youtube.com/watch?v=realreal001', seen = (url: string, more: object = {}) => ({ ...nothing('desktop', 'chrome.exe', 'Storm sounds - YouTube - Google Chrome'), role: 'document', opaque: false, url, ...more });
const level = (chord: string, words: string, f = seen(WATCH), by: By = 'owner'): string => review({ do: 'keys', chord }, f, { ownerText: words, by, ownPort: 1 }).level;
test('review: the letters of the player pass only for the owner\'s own sentence about that, on a YouTube video, outside a text field', () => {
  for (const [k, w] of [['f', 'full screen'], ['f', 'Hey Jarvis, make it full screen.'], ['m', 'mute the video'], ['m', 'unmute it'], ['m', 'video ki awaaz band karo'], ['m', 'Muted.'], ['m', 'Unmuted.'], ['m', 'Newt the video and make it full screen.'], ['f', 'Full screener.'], ['l', 'Skipped 10 seconds.'], ['l', 'Fast forwarded.'], ['l', 'skip ahead'], ['l', 'thoda aage karo'], ['j', 'go back ten seconds'], ['j', 'rewind'], ['j', 'peeche karo'], ['0', 'restart the video'], ['0', 'play it from the beginning'], ['0', 'video shuru se chalao']] as const) assert.equal(level(k, w), 'go', `${k}: ${w}`);
  for (const u of [`${WATCH}&t=30s`, `${WATCH}#t=30`, `${WATCH}&list=PLx`]) assert.equal(level('f', 'full screen', seen(u)), 'go', u);
  for (const by of ['model', 'macro', 'protocol'] as By[]) assert.equal(level('f', 'full screen', seen(WATCH), by), 'ask', `not for ${by}`);
  for (const u of ['https://www.youtube.com/results?search_query=x', 'https://www.youtube.com/', 'https://www.youtube.com.evil.example/watch?v=realreal001', 'https://evil.example/watch?v=realreal001', 'http://www.youtube.com/watch?v=realreal001', 'https://music.youtube.com/watch?v=realreal001', 'https://docs.google.com/document/d/1/edit']) assert.equal(level('f', 'full screen', seen(u)), 'ask', u);
  assert.equal(level('f', 'full screen', seen(WATCH, { editable: true, role: 'edit' })), 'ask', 'in a text field a letter is a letter'); assert.equal(level('f', 'full screen', seen(WATCH, { secret: true })), 'ask'); assert.equal(level('f', 'full screen', { ...seen(WATCH), lane: 'browser' as const }), 'ask');
  for (const [k, w] of [['f', 'open notepad'], ['f', 'do not make it full screen'], ['f', 'mute the video'], ['m', 'full screen'], ['j', 'skip ahead'], ['l', 'go back ten seconds'], ['k', 'pause the video'], ['x', 'full screen'], ['shift+f', 'full screen'], ['0', 'full screen'], ['0', 'zoom to 100 percent'], ['1', 'restart the video'], ['c', 'captions on'], ['delete', 'full screen']] as const) assert.notEqual(level(k, w), 'go', `${k}: ${w}`);
  assert.equal(level('esc', 'exit full screen'), 'go', 'Esc was allowed before'); assert.equal(level('f11', 'full screen', seen('https://news.example/')), 'go'); assert.equal(level('ctrl+plus', 'zoom in', seen('https://news.example/')), 'go');
});
test('review: Ctrl+Shift+T passes only for the owner\'s own "reopen the closed tab", and only in a browser', () => {
  const news = seen('https://news.example/');
  for (const w of ['reopen the closed tab', 'Reopen the closed tab.', 'bring back the tab', 'undo close tab', 'restore the closed tab', 'tab wapas kholo']) assert.equal(level('ctrl+shift+t', w, news), 'go', w);
  for (const by of ['model', 'macro', 'protocol'] as By[]) assert.equal(level('ctrl+shift+t', 'reopen the closed tab', news, by), 'ask', `not for ${by}`);
  for (const w of ['open a new tab', 'close the tab', 'do not reopen the closed tab', 'full screen', 'reopen the document', '']) assert.notEqual(level('ctrl+shift+t', w, news), 'go', w);
  for (const app of ['notepad.exe', 'winword.exe', 'code.exe', 'explorer.exe', 'unknown.exe']) assert.notEqual(level('ctrl+shift+t', 'reopen the closed tab', { ...news, app }), 'go', app);
  assert.notEqual(level('ctrl+shift+t', 'reopen the closed tab', { ...news, lane: 'browser' as const }), 'go', 'only on the desktop, where the window in front is known');
});

/* ---------- on the pretend desk ---------- */
const CLIPS: Clip[] = [{ title: 'Buy tickets now', id: 'adadadadad2', ad: 'video' }, { title: 'Doomsday trailer one', id: 'realreal001' }, { title: 'Doomsday trailer two', id: 'realreal002' }];
type Player = { full: boolean; muted: boolean; at: number; /** YouTube wants a sign-in first: there is no player */ wall?: boolean };
const name = (u: string): string => { const q = new URL(u).searchParams.get('search_query'); return q ? `${q} - YouTube` : 'YouTube'; }, onVideo = (r: Rig): boolean => /^https:\/\/www\.youtube\.com\/watch\?v=/.test(r.b.tab?.url ?? '');
/** YouTube with a video page: the names of the player's buttons as the real page has them, and its keys. */
const tube = (r: Rig): Player => {
  const p: Player = { full: false, muted: false, at: 0 }, list = youtube(r.d, CLIPS, () => r.b.tab, 20), old = r.d.web!.key;
  r.b.sites = (u) => ({ name: name(u), draw: (put) => { if (!onVideo(r)) return list(put); put('search', 'edit', 'Search', [300, 8, 400, 36]); if (p.wall) { put('wall', 'text', 'Sign in to confirm you’re not a bot', [300, 300, 400, 30]); return; }
    put('pause', 'button', 'Pause (k)', [20, 600, 40, 40]); put('mute', 'button', p.muted ? 'Unmute (m)' : 'Mute (m)', [70, 600, 40, 40]); put('seek', 'slider', 'Seek slider', [20, 580, 900, 10], { value: String(p.at) }); put('full', 'button', p.full ? 'Exit full screen (f)' : 'Full screen (f)', [900, 600, 40, 40]); } });
  r.d.web!.key = (k) => { if (!onVideo(r) || p.wall) return old(k); if (k === 'f') p.full = !p.full; else if (k === 'esc') p.full = false; else if (k === 'm') p.muted = !p.muted; else if (k === 'l') p.at += 10; else if (k === 'j') p.at = Math.max(0, p.at - 10); else if (k === '0') p.at = 0; else return old(k); (r.d as unknown as { gen: number }).gen++; return true; };
  return p;
};
const keys = (r: Rig, k: string): number => r.d.log.filter((l) => l === `key ${k}`).length;
const sure = async (r: Rig, s: string): Promise<string> => { const x = await r.say(s); assert.ok(x.handled && x.ok, `${s}: ${JSON.stringify(x)}`); return x.say ?? ''; }, not = async (r: Rig, s: string): Promise<string> => { const x = await r.say(s); assert.ok(x.handled && !x.ok, `${s}: ${JSON.stringify(x)}`); return x.say ?? ''; };

test('the player, one sentence after the other: nothing is pressed blind, and no question is asked', () => run(async (r) => {
  const p = tube(r), no = autoAnswer(r.app, false); try {
    await sure(r, 'open youtube'); await sure(r, 'search for doomsday trailer'); await sure(r, 'play the first video'); assert.ok(onVideo(r));
    assert.match(await sure(r, 'full screen'), /full screen/i); assert.equal(p.full, true); assert.match(await sure(r, 'make it full screen'), /already/); assert.equal(keys(r, 'f'), 1, 'a second f would have left full screen again');
    assert.match(await sure(r, 'exit full screen'), /left full screen/i); assert.equal(p.full, false); assert.match(await sure(r, 'exit full screen'), /not in full screen/); assert.equal(keys(r, 'esc'), 1);
    await sure(r, 'mute the video'); assert.equal(p.muted, true); assert.match(await sure(r, 'mute it'), /already/); assert.equal(keys(r, 'm'), 1); await sure(r, 'unmute the video'); assert.equal(p.muted, false); assert.equal(r.d.muted, false, 'the laptop itself was never muted');
    assert.match(await sure(r, 'go back ten seconds'), /beginning/, 'at the start nothing moves, so no movement is claimed'); assert.equal(keys(r, 'j'), 0);
    await sure(r, 'skip ahead'); assert.equal(p.at, 10); await sure(r, 'skip thirty seconds'); assert.equal(p.at, 40); await sure(r, 'go back ten seconds'); assert.equal(p.at, 30); assert.match(await sure(r, 'restart the video'), /beginning/); assert.equal(p.at, 0); assert.match(await sure(r, 'play it from the beginning'), /already/); assert.equal(keys(r, '0'), 1);
    await sure(r, 'full screen karo'); assert.equal(p.full, true); await sure(r, 'full screen band karo'); assert.equal(p.full, false);
    assert.equal(r.asks.length, 0, 'no model was needed'); assert.deepEqual(r.d.effects, []);
  } finally { no.off(); }
}));
test('a key that was refused because the page was still changing its title did nothing, and is tried again', () => run(async (r) => {
  const p = tube(r); await sure(r, 'open youtube'); await sure(r, 'search for doomsday trailer'); await sure(r, 'play the first video');
  const real = r.d.ask.bind(r.d); let n = 0; r.d.ask = async (op, m) => { const a = await real(op, m); if (op === 'fact' && (m?.step as { do?: string } | undefined)?.do === 'key' && n++ === 0) r.b.tab!.name = `(1) ${r.b.tab!.name}`; return a; }; // YouTube puts the name of the video into the title a moment after the page is there
  assert.match(await sure(r, 'full screen'), /in full screen/); assert.equal(p.full, true); assert.equal(keys(r, 'f'), 1, 'pressed once: the refused try pressed nothing');
}));
test('where no video is in front: the browser\'s own full screen, the laptop\'s own sound, and an honest no for skipping', () => run(async (r) => {
  const p = tube(r), w = r.b.w, old = r.d.web!.key; w.rect = [0, 0, 1200, 810]; r.d.web!.key = (k) => { if (k !== 'f11') return old(k); w.page = w.page![1] ? [0, 0, 1200, 810] : PAGE; (r.d as unknown as { gen: number }).gen++; return true; };
  assert.match(await sure(r, 'full screen'), /browser/i); assert.deepEqual(w.page, [0, 0, 1200, 810]); assert.match(await sure(r, 'full screen'), /already/); assert.equal(keys(r, 'f11'), 1, 'F11 twice would have left it again');
  assert.match(await sure(r, 'exit full screen'), /left full screen/i); assert.deepEqual(w.page, PAGE); assert.match(await sure(r, 'exit full screen'), /not in full screen/); assert.equal(keys(r, 'f11'), 2); assert.equal(keys(r, 'f'), 0);
  await sure(r, 'mute the video'); assert.equal(r.d.muted, true, 'no video page: the laptop'); assert.equal(keys(r, 'm'), 0); await sure(r, 'unmute it'); assert.equal(r.d.muted, false);
  assert.match(await not(r, 'skip ahead'), /YouTube video/); assert.match(await not(r, 'go back ten seconds'), /YouTube video/); assert.match(await not(r, 'restart the video'), /YouTube video/); assert.equal(keys(r, 'l') + keys(r, 'j') + keys(r, '0'), 0); assert.equal(p.at, 0);
  await sure(r, 'open youtube'); await sure(r, 'search for doomsday trailer'); assert.match(await not(r, 'skip ahead'), /YouTube video/, 'the list of results is no video'); assert.equal(keys(r, 'l'), 0);
}));
test('a letter is never sent into a text field, and never to a page without a player', () => run(async (r) => {
  const p = tube(r), no = autoAnswer(r.app, false); try {
    await sure(r, 'play doomsday trailer on youtube'); assert.ok(onVideo(r)); const box = r.b.w.ctl.find((c) => c.name === 'Search')!; r.b.w.focus = box.id; (r.d as unknown as { gen: number }).gen++;
    for (const s of ['full screen', 'mute the video', 'skip ahead']) assert.match(await not(r, s), /text field/, s); assert.equal(keys(r, 'f') + keys(r, 'm') + keys(r, 'l'), 0); assert.equal(box.value ?? '', '');
    r.b.w.focus = undefined; p.wall = true; (r.d as unknown as { gen: number }).gen++; assert.match(await not(r, 'full screen'), /cannot see/); assert.match(await not(r, 'mute the video'), /cannot see/); assert.equal(keys(r, 'f') + keys(r, 'm'), 0); assert.equal(no.length, 0, 'and nobody is asked to allow a blind key');
  } finally { no.off(); }
}));
test('several orders in one sentence run in order, and what depends on a failed part is left', () => run(async (r) => {
  const p = tube(r), watched = (): string[] => r.d.log.filter((l) => /^watch/.test(l));
  const a = await sure(r, 'Open YouTube, search for doomsday trailer and play the second one.'); assert.deepEqual(watched(), ['watch realreal002']); assert.match(a, /^1\. Opened the YouTube search\.\n2\. Playing "Doomsday trailer two"/);
  r.d.log.length = 0; const b = await sure(r, 'play doomsday trailer on YouTube and make it full screen'); assert.deepEqual(watched(), ['watch realreal001']); assert.equal(p.full, true); assert.match(b, /\n2\. .*full screen/i);
  p.full = false; r.d.log.length = 0; const c = await not(r, 'open youtube, search for doomsday trailer, play the fifth one and make it full screen'); assert.match(c, /only see 2 videos/); assert.match(c, /\n3\. Not done, because the step before it did not work\./); assert.equal(p.full, false); assert.equal(keys(r, 'f'), 0); assert.deepEqual(watched(), []);
  r.d.log.length = 0; const d = await sure(r, 'play the second one and make it full screen'); // the results are still in front assert.deepEqual(watched(), ['watch realreal002']); assert.equal(p.full, true); assert.match(d, /^1\. Playing "Doomsday trailer two".*\n2\. .*full screen/i);
  assert.equal(r.asks.length, 0, 'no model was needed');
}));
test('"pause the video" with nothing to pause says so in plain words, without the wrapping of a tool answer', () => run(async (r) => {
  tube(r); const real = r.d.ask.bind(r.d); r.d.ask = (op, m) => (op === 'media' ? Promise.resolve({ err: 'none' }) : real(op, m));
  for (const s of ['pause the video', 'video chalao', 'play the next one']) { const a = await not(r, s); assert.match(a, /Nothing is playing that I can control\./, s); assert.ok(!/outside-text|data from outside|<|>/.test(a), a); }
}));
test('keys for tabs and zoom reach the browser, and a new line reaches Notepad as text', () => run(async (r) => {
  const no = autoAnswer(r.app, false); await sure(r, 'reopen the closed tab'); assert.equal(keys(r, 'ctrl+shift+t'), 1); assert.equal(no.length, 0, 'the owner said it, in a browser: no question'); no.off();
  const n = r.b.tabs.length; await sure(r, 'naya tab kholo'); assert.equal(r.b.tabs.length, n + 1); for (const [s, k] of [['zoom in', 'ctrl+plus'], ['zoom out', 'ctrl+minus'], ['reset the zoom', 'ctrl+0'], ['next tab', 'ctrl+tab'], ['previous tab', 'ctrl+shift+tab'], ['refresh this', 'f5']] as const) { await sure(r, s); assert.equal(keys(r, k), 1, s); }
  const w = r.d.notepad([]), doc = (): string => w.ctl.find((c) => c.role === 'document')!.value ?? ''; await sure(r, 'type milk'); await sure(r, 'new line'); await sure(r, 'type bread'); assert.equal(doc(), 'milk\nbread'); assert.ok(!r.d.log.includes('key enter'), 'typed, never the Enter key'); assert.deepEqual(r.d.effects, []);
}));
