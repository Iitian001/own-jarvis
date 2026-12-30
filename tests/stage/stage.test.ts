/** The stand-in for the Windows helper on the stage must hold the same limits as the helper, or a chain on the stage would prove nothing. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { tempDir } from '../helpers.ts';
import { CHAINS, took } from './chain.ts';
import { Chrome, CHROMIUM } from './chrome.ts';
import { grave, judge, StageHands } from './hands.ts';
import { missing, Screen, xkey } from './screen.ts';

const err = (f: () => unknown): string => { try { f(); return ''; } catch (e) { return (e as Error).message; } };
test('opening: free, with a ticket, or never, as in the helper', () => {
  assert.equal(judge('https://www.youtube.com/', undefined, []), undefined); assert.equal(judge('https://www.youtube.com/results?search_query=x', 'recipe', []), undefined); assert.equal(judge('http://a.example/', 'owner', []), undefined);
  for (const t of ['https://www.youtube.com/results?search_query=x', 'http://a.example/', `https://a.example/${'x'.repeat(70)}`]) assert.deepEqual(judge(t, undefined, []), {}); assert.deepEqual(judge('app:Notepad', 'owner', ['Notepad']), {});
  assert.equal(err(() => judge('app:Paint', undefined, ['Notepad'])), 'not_in_start_menu'); for (const t of ['file:///etc/passwd', '\\\\host\\x', '//host/x']) assert.equal(err(() => judge(t, 'owner', [])), 'other_computer'); for (const t of ['https://a@b.example/', 'https://a.example\\b', ' https://a.example', '']) assert.equal(err(() => judge(t, 'owner', [])), 'bad_target');
});
test('labels that always need a yes', () => {
  const c = (role: string, name: string, full = '') => ({ role, name, full, value: full, password: false }); assert.equal(grave(c('button', 'Buy now'), ''), 'pays for something'); assert.equal(grave(c('link', 'Delete my account'), 'https://www.youtube.com/'), 'deletes something'); assert.equal(grave(c('edit', 'Delete'), ''), undefined);
  assert.equal(grave(c('link', 'Things to buy', 'https://www.youtube.com/watch?v=abc'), 'https://www.youtube.com/results'), undefined); assert.equal(grave(c('link', 'Things to buy', 'https://shop.example/watch?v=abc'), 'https://www.youtube.com/results'), 'pays for something');
});
test('keys have the names of X11, and every chain has a judge', () => { assert.equal(xkey('PageDown'), 'Next'); assert.equal(xkey('f5'), 'F5'); assert.equal(xkey('nonsense'), undefined); for (const c of Object.values(CHAINS)) for (const s of c) assert.ok(s.say && s.right); });
test('a step Jarvis never took is wrong, whatever the page shows', () => { assert.equal(took(true, true), true); assert.equal(took(true, 'the video is not muted'), 'the video is not muted'); assert.match(String(took(false, true)), /never took/); }); // a typed sentence once went to the site instead, and its keys happened to do what the judge looked for

const no = missing(); if (!fs.existsSync(CHROMIUM)) no.push('Chromium');
test('a real window: nothing is pressed or typed without a ticket, and what is done is really done', { skip: no.length ? `needs ${no.join(', ')}` : false, timeout: 60_000 }, async () => {
  const page = http.createServer((_, r) => r.setHeader('content-type', 'text/html').end('<title>Shop</title><body style="height:4000px"><button onclick="document.title=\'Sold\'">Buy now</button> <button onclick="document.title=\'Hello\'">Say hello</button><p><input aria-label="Your name">')); await new Promise<void>((ok) => { page.listen(0, '127.0.0.1', ok); }); const url = `http://127.0.0.1:${(page.address() as { port: number }).port}/`;
  const dir = tempDir(), x = await Screen.open(dir), b = new Chrome(x, path.join(dir, 'p'), ['--window-position=0,0', '--window-size=1000,800']), h = new StageHands(x, [{ start: 'Google Chrome', app: 'chrome.exe', path: '', chrome: b, kind: 'browser' }], { level: () => Promise.resolve({ level: 50, mute: false }) }, { real: path.join(dir, 'home'), win: 'C:\\Users\\Sam' });
  const list = async () => ((await h.ask('list', { items: true })).items as [number, string, string, string][]), until = async (f: () => Promise<boolean>): Promise<void> => { for (let i = 0; !(await f()); i++) { assert.ok(i < 100, 'it did not happen'); await new Promise((r) => setTimeout(r, 100)); } }, id = async (n: string): Promise<number> => (await list()).find((i) => i[2] === n)![0], title = async () => (await h.ask('list')).title as string;
  try {
    await h.ensure(); assert.equal((await h.do([{ do: 'open', target: url, from: 'owner' }])).err, 'old_task'); await h.ask('task', { on: true }); assert.equal((await h.do([{ do: 'open', target: url }])).fail.err, 'needs_approval'); assert.ok((await h.do([{ do: 'open', target: url, from: 'owner' }])).ok); await until(async () => (await list()).some((i) => i[2] === 'Buy now'));
    const hello = await id('Say hello'), buy = await id('Buy now'); assert.equal((await h.do([{ do: 'press', id: hello }])).fail.err, 'needs_approval'); const f = await h.ask('fact', { step: { do: 'press', id: hello } }); assert.equal(f.free, false); assert.ok((await h.do([{ do: 'press', id: hello, ticket: f.ticket }])).ok); await until(async () => /^Hello/.test(await title())); /* on a busy machine the window's title follows a moment after the click */ assert.equal((await h.do([{ do: 'press', id: hello, ticket: f.ticket }])).fail.err, 'ticket_unknown_or_spent');
    const g = await h.ask('fact', { step: { do: 'press', id: buy } }); assert.equal(g.mustAsk, 'pays for something'); assert.equal(g.ticket, undefined); const y = await h.ask('fact', { step: { do: 'press', id: buy }, fresh: true }); assert.equal(y.asked, true);
    const box = await id('Your name'), s = { do: 'set', id: box, text: 'Sam' }, t = await h.ask('fact', { step: s }); assert.ok((await h.do([{ ...s, ticket: t.ticket }])).ok); assert.equal((await list()).find((i) => i[0] === box)![3], 'Sam'); assert.deepEqual(await h.ask('text', { of: box }), { text: 'Sam' }, 'the whole text of a field, as the helper gives it'); assert.equal((await h.ask('text', { of: 987_654_321 })).err, 'not_found'); assert.equal((await h.do([{ do: 'press', id: buy, ticket: y.ticket }])).fail.err, 'form_changed'); assert.match(await title(), /^Hello/); // the page is another one than the owner said yes to
    const place = { do: 'set', id: box, text: path.join(dir, 'home', 'Documents', 'a list') }, pt = await h.ask('fact', { step: place }); assert.ok((await h.do([{ ...place, ticket: pt.ticket }])).ok); assert.equal((await list()).find((i) => i[0] === box)![3], 'C:\\Users\\Sam\\Documents\\a list'); // so the rules of Jarvis see a place as on Windows
    assert.ok((await h.do([{ do: 'wheel', dy: -720 }])).ok); await until(async () => !(await list()).some((i) => i[2] === 'Buy now')); assert.ok((await h.do([{ do: 'key', keys: 'ctrl+home' }, { do: 'wheel', dy: 720 }])).ok); await until(async () => (await list()).some((i) => i[2] === 'Buy now')); assert.equal((await h.do([{ do: 'key', keys: 'enter' }])).fail.err, 'needs_approval');
    await h.ask('pause'); assert.equal((await h.do([{ do: 'wheel', dy: -120 }])).err, 'paused'); await h.ask('stop'); await h.ask('resume'); assert.equal((await h.do([{ do: 'wheel', dy: -120 }])).err, 'stopped');
  } finally { h.close(); b.close(); await x.close(); page.close(); page.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
