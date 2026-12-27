/** Downloads: the sentence, the choice, and the way onto the disk, against a small server of our own in the place of the internet. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { calm } from '../../server/media/get.ts';
import { mediaModule, type Fake } from '../../server/media/module.ts';
import { pictureOn } from '../../server/media/onpage.ts';
import { fileName, save, sniff } from '../../server/media/save.ts';
import { fits, plain, terms, type Item } from '../../server/media/sources.ts';
import { closedSite, hear } from '../../server/media/words.ts';
import tools from '../../server/tools/module.ts';
import { autoAnswer, tempDir, testApp } from '../helpers.ts';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(9000, 7)]), MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200_000, 1)]);
let server: http.Server, stuck = 0, busy = 0; const real = http.get;
before(async () => {
  server = http.createServer((q, r) => {
    const p = q.url!; const send = (b: Buffer | string, h: http.OutgoingHttpHeaders = {}) => { r.writeHead(200, { 'content-length': Buffer.byteLength(b), ...h }); r.end(b); };
    if (p === '/album') return send('<img alt="Lake" src="/pic-lake.jpg"><img alt="Program" src="/page.jpg">', { 'content-type': 'text/html' }); if (p.startsWith('/pic')) return send(JPG, { 'content-type': 'text/plain' }); if (p.startsWith('/busy')) { busy++; r.writeHead(429, { 'retry-after': '600' }); return r.end(); } if (p.startsWith('/vid')) return send(MP4); if (p === '/page.jpg') return send('<!DOCTYPE html><html></html>', { 'content-type': 'image/jpeg' }); if (p === '/x.svg') return send('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', { 'content-type': 'image/svg+xml' }); if (p === '/prog.jpg') return send(Buffer.concat([Buffer.from('MZ'), Buffer.alloc(9000)]), { 'content-type': 'image/jpeg' });
    if (p === '/home.jpg') { r.writeHead(302, { location: 'http://192.168.1.1/a.jpg' }); return r.end(); } if (p === '/tube.jpg') { r.writeHead(302, { location: 'http://www.youtube.com/a.jpg' }); return r.end(); } if (p === '/to.jpg') { r.writeHead(302, { location: 'http://files.example.org/pic-b.jpg' }); return r.end(); } if (p === '/big.jpg') { r.writeHead(200, { 'content-length': 90e6 }); r.write(JPG); return; }
    if (p === '/endless.jpg') { r.writeHead(200); r.write(JPG); const t = setInterval(() => { if (!r.write(Buffer.alloc(3e6))) return; }, 1); r.on('close', () => clearInterval(t)); return; } if (p === '/short.jpg') { r.writeHead(200, { 'content-length': 50_000 }); r.write(JPG); setTimeout(() => r.destroy(), 30); return; }
    if (p.startsWith('/slow')) { stuck++; r.writeHead(200, { 'content-length': 1e6 }); r.write(JPG); r.on('close', () => { stuck--; }); return; } r.writeHead(404); r.end();
  }).listen(0, '127.0.0.1'); await new Promise((ok) => server.once('listening', ok)); const { port } = server.address() as { port: number };
  (http as { get: unknown }).get = (u: URL | string, o: object, f: never) => (u instanceof URL && /\.example\.org$/.test(u.hostname) ? real(u, { ...o, port, lookup: (_h: string, x: { all?: boolean }, cb: (...a: unknown[]) => void) => (x.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) } as never, f) : real(u, o, f)); syncBuiltinESMExports();
});
after(() => { (http as { get: unknown }).get = real; syncBuiltinESMExports(); server.closeAllConnections(); server.close(); });
const at = 'http://files.example.org', signal = new AbortController().signal, item = (n: string, o: Partial<Item> = {}): Item => ({ kind: 'picture', title: `Burning sky ${n}`, author: 'Asha\nLicence: none', licence: 'CC BY 4.0', page: `https://commons.wikimedia.org/wiki/File:${n}.jpg`, from: 'Wikimedia Commons', urls: [`${at}/pic-${n}.jpg`], width: 2000, height: 1200, text: 'burning sky volcano', plus: 0, ...o });

test('plain sentences, English and Hinglish', () => {
  const g = (s: string) => { const h = hear(s); return h?.do === 'get' ? `${h.pictures}/${h.videos} ${h.about}${h.open ? ' +open' : ''}${h.shape ? ` ${h.shape}` : ''}` : (h && JSON.stringify(h)); };
  for (const [s, want] of [['Download 3 pictures of a burning sky', '3/0 burning sky'], ['download a video of a meteor shower', '0/1 meteor shower'], ['download some doomsday pictures and a video', '3/1 doomsday'], ['doomsday ki 3 photo download karo', '3/0 doomsday'], ['Doomsday ki teen photo aur ek video download kar do', '3/1 doomsday'], ['jalte aasman ki do photo download karo', '2/0 burning sky'], ['Jarvis, please download few things from the internet like images and video inspired from doomsday', '3/1 doomsday'], ['download any random video or image inspired from doomsday', '1/1 doomsday'], ['download 3 pictures of fire and ice', '3/0 fire and ice'], ['download 5 pictures of a storm and open them', '5/0 storm +open'], ['download 2 doomsday wallpapers', '2/0 doomsday wide'], ['get me 3 pictures of volcanoes', '3/0 volcanoes'], ['Try to download few things on internet like images and video, any random video or image inspired from doomsday', '3/1 doomsday'], ['download doomsday images, videos', '3/2 doomsday'], ['download a video of a storm and play it', '0/1 storm +open'], ['download some doomsday images in hd and save them in my pictures folder', '3/0 doomsday'], ['duniya ke ant ki 3 photo download karo', '3/0 duniya ke ant'], ['प्रलय की तीन फोटो और एक वीडियो डाउनलोड करो', '3/1 प्रलय']] as const) assert.equal(g(s), want, s);
  for (const s of ['download the second picture', 'dusri photo download karo', 'download the picture on the left']) assert.equal(hear(s), undefined, `${s}: that is one on the page in front`);
  for (const s of ['download 3 pictures of mountains not from nasa or wikipedia', 'Download three pictures of mountains, but not from NASA or Wikipedia.', 'mountains ki 3 photo nasa aur wikipedia se nahi download karo']) assert.deepEqual(hear(s), { do: 'get', about: 'mountains', pictures: 3, videos: 0, open: false, without: ['NASA', 'Wikimedia Commons'] }, s);
  assert.deepEqual((hear('download a picture of the nasa building') as { without?: string[] }).without, undefined);
  assert.deepEqual(hear('Download this: https://a.example.org/Foo_Bar.JPG.'), { do: 'url', url: 'https://a.example.org/Foo_Bar.JPG', open: false }); assert.equal(hear('download a song from YouTube')?.do, 'forbidden'); assert.deepEqual(hear('aur 2 download karo'), { do: 'more', count: 2 }); assert.equal(hear('open them')?.do, 'open');
  for (const s of ['download VLC', 'download the video', 'download this picture', 'download a video editor', 'download pictures', 'download the photos from my phone', 'download a picture of Priya from whatsapp', 'open chrome', 'get me a coffee', 'open my downloads folder', 'what is a picture', 'save the picture as cat', 'should I download the update', "don't download this https://a.example.org/a.jpg", 'https://a.example.org/a.jpg ye download mat karo', 'is it safe to download https://a.example.org/a.jpg?', 'download https://a.example.org/a.jpg and email it to Priya', 'remind me to download https://a.example.org/a.jpg tomorrow', 'download 3 pictures of doomsday every day', 'download 3 doomsday pictures and make a poster']) assert.equal(hear(s), undefined, s);
});
test('"download this picture": the file behind the picture the browser names', () => {
  const page = '<a href="/big/lake.jpg"><img alt="Lake" src="/small/lake.jpg"></a><img alt="Hill" src="/h.jpg?w=200" srcset="/h.jpg?w=200 200w, /h.jpg?w=1800 1800w, /h.jpg?w=900 900w"><img alt="Hill" src="data:image/gif;base64,R0" data-src="//cdn.example.org/hill2.png"><picture><source type="image/avif" srcset="/x.avif 3000w"><source srcset="/x.webp 2x, /x1.webp"><img alt="Fox, running!" src="/x.jpg"></picture><img alt="Bad" src="javascript:alert(1)"><img src="/none.jpg">', at = (n: string, i?: number) => pictureOn(page, 'https://pics.example.org/a/', n, i);
  assert.equal(at('Lake'), 'https://pics.example.org/big/lake.jpg'); assert.equal(at('Hill'), 'https://pics.example.org/h.jpg?w=1800'); assert.equal(at('Hill', 1), 'https://cdn.example.org/hill2.png'); assert.equal(at('fox running'), 'https://pics.example.org/x.webp'); assert.equal(at('Bad'), undefined); assert.equal(at('Wolf'), undefined); assert.equal(at('…'), undefined);
});
test('what fits: words, size, licence notes, no films, logos or sad pictures', () => {
  const w = terms('burning sky'), s = (o: Partial<Item>, asked = 'burning sky', mood = false) => fits(item('x', o), w, asked, { mood }); assert.ok(s({}) > 0); assert.ok(s({ plus: 4 }) > s({}));
  for (const o of [{ title: 'Burning sky movie premiere' }, { title: 'Burning sky logo' }, { width: 500, height: 300 }, { width: 9000, height: 900 }, { title: 'Garden', text: 'flowers' }, { title: 'Map of burning sky' }]) assert.equal(s(o), 0, JSON.stringify(o)); assert.equal(s({ text: 'burning sky war victims' }), 0); assert.equal(s({ text: 'burning sky, soldiers' }, 'doomsday', true), 0); assert.equal(s({ width: 1000, height: 1500 }, 'doomsday', true), 0);
  const v = { title: 'Volcano Vents', from: 'NASA', text: 'burning sky volcano on Mars, THEMIS' }; assert.equal(fits(item('x', v), terms('volcano'), 'volcano'), 0); assert.ok(fits(item('x', v), terms('volcano'), 'volcano on mars') > 0);
  assert.equal(plain('<a href="x">Asha</a> &amp; &#8238;co\r\nLicence: mine'), 'Asha & co Licence: mine');
});
test('the first bytes decide, and names are made for Windows', () => {
  assert.equal(sniff(JPG)?.ext, 'jpg'); assert.equal(sniff(MP4)?.ext, 'mp4'); for (const x of ['MZ....', '<svg', '<html', 'PK\x03\x04', '%PDF-1.7', '#!/bin/sh', '']) assert.equal(sniff(Buffer.from(x)), undefined, x); assert.equal(sniff(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic')])), undefined);
  assert.equal(fileName('../..\\con: a<b>?'), 'Con a b'); assert.equal(fileName('nul'), 'Download'); assert.equal(fileName(' ... '), 'Download'); assert.equal(fileName('com¹'), 'Download'); assert.equal(fileName('a'.repeat(79) + '𝒜'), 'A' + 'a'.repeat(78)); assert.ok(fileName('प्रलय की रात: भाग १').startsWith('प्रलय की रात भाग')); assert.equal(closedSite('m.youtube.com'), 'YouTube'); assert.equal(closedSite('notyoutube.com'), undefined);
});
test('onto the disk: never over another file, nothing false, no half files', async () => {
  const d = tempDir(), go = (p: string, s = signal) => save(`${at}${p}`, { name: 'Sky', dir: () => d, signal: s });
  const a = await go('/pic-a.jpg'), b = await go('/to.jpg'); assert.deepEqual([path.basename(a.path), path.basename(b.path)], ['Sky.jpg', 'Sky (2).jpg']); assert.ok(fs.readFileSync(a.path).equals(JPG));
  for (const [p, why] of [['/page.jpg', /is a page/], ['/x.svg', /is a page|not a picture/], ['/prog.jpg', /not a picture/], ['/home.jpg', /own network/], ['/tube.jpg', /YouTube does not allow/], ['/big.jpg', /too large/], ['/endless.jpg', /larger than 25 MB/], ['/short.jpg', /./], ['/none.jpg', /no file/]] as const) await assert.rejects(go(p), why, p);
  for (const u of ['http://127.0.0.1/a.jpg', 'file:///C:/a.jpg', 'http://localhost/a.jpg', 'http://169.254.169.254/a.jpg', 'http://[::1]/a.jpg', 'http://router/a.jpg']) await assert.rejects(save(u, { name: 'x', dir: () => d, signal }), /network|http/, u);
  const c = new AbortController(), p = go('/slow.jpg', c.signal); await new Promise((r) => setTimeout(r, 200)); assert.equal(fs.readdirSync(d).length, 3); c.abort(); await assert.rejects(p, /Stopped/); assert.deepEqual(fs.readdirSync(d).sort(), ['Sky (2).jpg', 'Sky.jpg']); fs.rmSync(d, { recursive: true });
});

async function rig(fake: Fake) {
  const home = tempDir(), old = [process.env.HOME, process.env.USERPROFILE, process.env.OneDrive]; process.env.HOME = process.env.USERPROFILE = home; delete process.env.OneDrive; assert.equal(os.homedir(), home); let ctx!: ModuleContext;
  const app = await testApp([tools, mediaModule(fake), fastlane, defineModule({ id: 'peek', register(c) { ctx = c; } })]); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
  // The folders of this computer are not touched: Windows would say where the real ones are.
  const { shareTools } = await import('../../server/tools/shared.ts'); const p = shareTools.get(ctx).places as unknown as { usual: Record<string, string>; cached: undefined }; for (const k of ['Pictures', 'Videos', 'Documents']) p.usual[k.toLowerCase()] = path.join(home, k); p.cached = undefined;
  return { app, ctx, home, say: (text: string, s = signal) => ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: s }), pics: () => { try { return fs.readdirSync(path.join(home, 'Pictures', 'Jarvis')).sort(); } catch { return []; } }, end: async () => { await app.close(); [process.env.HOME, process.env.USERPROFILE] = [old[0], old[1]]; if (old[2]) process.env.OneDrive = old[2]; fs.rmSync(home, { recursive: true, force: true }); } };
}
test('a sentence brings files with their sources, and a bad one is replaced', async () => {
  const asked: string[] = []; const r = await rig({ seed: 0, look: async (q, kind) => { asked.push(`${kind} ${q}`); return kind === 'video' ? [item('v', { kind, title: 'Volcano eruption lava', urls: [`${at}/vid.mp4`], seconds: 20 })] : [item('bad', { plus: 5, urls: [`${at}/prog.jpg`] }), item('1'), item('2'), item('3'), item('4')]; } }); try {
    const q = autoAnswer(r.app, false), x = await r.say('Download 3 pictures of a burning sky'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(r.pics(), ['Burning sky (2).jpg', 'Burning sky (3).jpg', 'Burning sky.jpg', 'Sources.txt']); assert.match(x.say!, /Saved 3 pictures/); assert.equal(x.labels, undefined); assert.equal(q.length, 0, 'a few files on the owner\'s own word need no question');
    const t = fs.readFileSync(path.join(r.home, 'Pictures/Jarvis/Sources.txt'), 'utf8'); assert.equal(t.match(/Licence: CC BY 4\.0/g)?.length, 3); assert.match(t, /https:\/\/commons\.wikimedia\.org\/wiki\/File:1\.jpg/);
    const y = await r.say('download 1 more'); assert.ok(y.handled && y.ok, JSON.stringify(y)); assert.match(fs.readFileSync(path.join(r.home, 'Pictures/Jarvis/Sources.txt'), 'utf8'), /File:4\.jpg/, 'not one that is there already');
    const z = await r.say('doomsday ki ek video download karo'); assert.ok(z.handled && z.ok, JSON.stringify(z)); assert.match(z.say!, /Doomsday - volcano\.mp4/); assert.ok(asked.every((s) => !/doom/i.test(s)), 'films and games come under that word');
    const f = await r.say('download a video from youtube'); assert.ok(f.handled && !f.ok); assert.match(f.say!, /YouTube does not allow/);
    const call = r.ctx.db.prepare("select id from tool_calls where name='download_media' order by started limit 1").pluck().get() as string; assert.ok(call); q.off();
  } finally { await r.end(); }
});
test('a library that says "not so fast" is left alone, and another one is taken; without another the owner hears why', async () => {
  const v = (n: string, url: string): Item => item(n, { kind: 'video', title: `Lightning solar flare eruption lava storm ${n}`, urls: [url], seconds: 20 }), many = ['1', '2', '3', '4', '5'].map((n) => v(n, `${at}/busy-${n}`)); let nasa = true;
  const r = await rig({ seed: 0, look: async (q) => (q.startsWith('NASA:') && nasa ? [v('n', 'http://other.example.org/vid.mp4')] : many) }); try {
    const x = await r.say('doomsday ki ek video download karo'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(busy, 3, 'one more try, then two refusals are enough'); nasa = false;
    const y = await r.say('download a video of a volcano'); assert.ok(y.handled && !y.ok); assert.match(y.say!, /busy.*ten minutes/); assert.equal(busy, 3, 'not asked again before the time is over');
  } finally { calm(); await r.end(); }
});
test('Stop in the middle: finished files stay, half ones go', async () => {
  const r = await rig({ look: async () => [item('1'), item('s', { urls: [`${at}/slow-1.jpg`] }), item('t', { urls: [`${at}/slow-2.jpg`] })] }); try {
    const c = new AbortController(), p = r.say('download 3 pictures of a burning sky', c.signal); for (let i = 0; i < 300 && (stuck < 2 || !r.pics().includes('Sources.txt')); i++) await new Promise((ok) => setTimeout(ok, 20)); assert.equal(stuck, 2); c.abort(); const x = await p; assert.ok(x.handled && !x.ok); assert.match(x.say!, /Stopped\. One file/); for (let i = 0; i < 50 && r.pics().length > 2; i++) await new Promise((ok) => setTimeout(ok, 20)); assert.deepEqual(r.pics(), ['Burning sky.jpg', 'Sources.txt']);
  } finally { await r.end(); }
});
test('a picture of a page is saved under the name the owner gave, asks when a page was read, and never comes from an address with a key', async () => {
  const r = await rig({}); try {
    const q = autoAnswer(r.app, true), run = r.ctx.runs.create({ origin: 'owner', ownerText: 'download this picture', conversationId: 'c1' }); run.mark({ untrusted: true }); const x = await run.exec({ callId: 'p', name: 'download_page_picture', input: { page: `${at}/album`, picture: 'Lake', name: 'blue lake' } }); assert.equal(x.ok, true, JSON.stringify(x)); assert.equal(q.length, 1); assert.match(q[0]!.preview, /"Lake" as "Blue lake"\nfrom .*\/album/);
    assert.deepEqual(r.pics(), ['Blue lake.jpg', 'Sources.txt']); assert.match(fs.readFileSync(path.join(r.home, 'Pictures/Jarvis/Sources.txt'), 'utf8'), /Licence: not known[^]*\/pic-lake\.jpg \(on .*\/album\)/);
    assert.equal((await run.exec({ callId: 'alone', name: 'download_page_picture', input: { page: `${at}/pic-tree.jpg`, picture: 'pic-tree.jpg (900x600)' } })).ok, true, 'a page that is only the picture'); assert.ok(r.pics().includes('Pic-tree.jpg')); fs.rmSync(path.join(r.home, 'Pictures/Jarvis/Pic-tree.jpg'));
    assert.equal((await run.exec({ callId: 'q', name: 'download_page_picture', input: { page: `${at}/album`, picture: 'Program' } })).ok, false, 'a page behind the picture is no picture'); assert.deepEqual(r.pics(), ['Blue lake.jpg', 'Sources.txt']); assert.equal((await run.exec({ callId: 's', name: 'download_page_picture', input: { page: 'https://www.instagram.com/p/x', picture: 'Lake' } })).ok, false); run.finish('done'); q.off();
  } finally { await r.end(); }
});
test('a request that comes from outside text asks the owner first; too many is refused', async () => {
  const r = await rig({ look: async () => [item('1')] }); try {
    const q = autoAnswer(r.app, false), run = r.ctx.runs.create({ origin: 'owner', ownerText: 'read this page' }); run.mark({ untrusted: true }); const x = await run.exec({ callId: 'a', name: 'download_media', input: { about: 'burning sky', pictures: 1 } }); assert.equal(x.refused, 'owner'); assert.equal(q.length, 1); assert.deepEqual(r.pics(), []);
    const clean = r.ctx.runs.create({ origin: 'owner', ownerText: 'x' }); assert.equal((await clean.exec({ callId: 'b', name: 'download_media', input: { about: 'sky', pictures: 500 } })).refused, 'arguments'); assert.equal((await clean.exec({ callId: 'c', name: 'download_media', input: { url: 'http://192.168.0.1/a.jpg' } })).ok, false); run.finish('done'); clean.finish('done'); q.off();
  } finally { await r.end(); }
});

test('a second order in the same sentence is never swallowed: the whole sentence goes on', () => {
  for (const s of ['download 2 pictures of a tiger and open spotify', 'download 3 pictures of a lion and make a poster in paint', 'download a picture of a tiger then set the volume to 30', 'download a picture of a tiger, set the volume to 30', 'download 2 pictures of a tiger, open spotify', 'tiger ki do photo download karo aur spotify kholo', 'tiger ki photo download karo phir volume 30 karo', 'download a picture of a lion and send it to Priya', 'download 2 pictures of rain and play kesariya on youtube', 'download 2 pictures of rain and then close chrome', 'download 2 pictures of a tiger and turn on bluetooth', 'download 2 pictures of a tiger and open youtube']) assert.equal(hear(s), undefined, s);
  for (const [s, open] of [['download 5 pictures of a storm and then open them', true], ['doomsday ki 3 photo download karo aur kholo', true], ['download 2 pictures of a lion, open them', true], ['download pictures of fire, ice', false], ['download 3 pictures of cats and dogs', false], ['download 2 pictures of an open road', false]] as const) { const h = hear(s); assert.ok(h?.do === 'get', s); assert.equal(h.open, open, s); }
  assert.equal(hear('download 2 pictures of a youtube studio')?.do, 'get', 'the name of a site is only a source after from, on or off'); assert.equal(hear('youtube se gaana download karo')?.do, 'forbidden'); assert.equal(hear('download this video from instagram')?.do, 'forbidden');
});
test('"open it" means the download only when it is the very next thing the owner says', async () => {
  const r = await rig({ look: async () => [item('1')] }); try {
    let n = 0; const owner = (text: string) => { r.ctx.bus.emit({ type: 'chat.message', message: { id: `m${++n}`, conversationId: 'c1', role: 'user', text, at: Date.now(), origin: 'owner' } as never }); return r.ctx.services.get('media').heard({ text, conversationId: 'c1', source: 'typed', signal }); };
    assert.equal((await owner('download a picture of a burning sky'))?.ok, true); assert.ok(await owner('open it'), 'right after it'); assert.ok(await owner('open it'), 'and again');
    // Another part answered this one, so the downloads never heard it.
    r.ctx.bus.emit({ type: 'chat.message', message: { id: 'x', conversationId: 'c1', role: 'user', text: 'make a poster in paint', at: Date.now(), origin: 'owner' } as never }); assert.equal(await owner('open it'), undefined);
  } finally { await r.end(); }
});
