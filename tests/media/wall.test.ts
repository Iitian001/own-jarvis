/** The wallpaper: which sentences mean it, and the way of a picture onto the desktop. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import fastlane from '../../server/fastlane/module.ts';
import { instant } from '../../server/fastlane/grammar.ts';
import { mediaModule } from '../../server/media/module.ts';
import { THEMES, wallWish } from '../../server/media/wall.ts';
import tools from '../../server/tools/module.ts';
import { laptop } from '../../server/tools/os/os.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { testApp } from '../helpers.ts';

test('sentences for the wallpaper, in both languages', () => {
  for (const [s, about] of [['Change my wallpaper to a mountain lake', 'mountain lake'], ['set a galaxy wallpaper', 'galaxy'], ['put a snowy forest wallpaper on my desktop', 'snowy forest'], ['change the background to northern lights.', 'northern lights'], ['set a picture of the ocean as my wallpaper', 'ocean'], ['wallpaper me pahad lagao', 'mountains'], ['samundar ka wallpaper lagao', 'ocean']] as const) assert.deepEqual(wallWish(s), { about }, s);
  for (const s of ['change my wallpaper', 'change the wallpaper', 'set a new wallpaper', 'wallpaper badlo', 'mera wallpaper badal do', 'wallpaper change karo', 'naya wallpaper lagao']) assert.deepEqual(wallWish(s), { about: '' }, s);
  for (const s of ['set it as my wallpaper', 'use this picture as the wallpaper', 'make this my wallpaper', 'isko wallpaper bana do']) assert.deepEqual(wallWish(s), { it: true }, s);
  for (const s of ['change my wallpaper back', 'bring back my old wallpaper', 'purana wallpaper lagao', 'put my old wallpaper back']) assert.deepEqual(wallWish(s), { back: true }, s);
  for (const s of ['change the background of this slide', 'change the background to blue in blender', 'make the background dark blue', 'open wallpaper engine', 'download three wallpapers of mountains', 'what is a wallpaper', 'change the background colour to red', 'buy wallpaper for my room', 'set my new wallpaper', 'play background music', 'show wallpaper settings', 'delete my wallpaper', 'make a folder called Launch on the desktop', 'put the file report on my desktop', 'make a new folder on the desktop', 'use this pen as a pointer']) assert.equal(wallWish(s), undefined, s);
});

test('alone and inside a longer order', () => {
  const x = { apps: [], open: [], contacts: [] } as unknown as Parameters<typeof instant>[1], acts = (s: string): unknown[] => { const h = instant(s, x); return h?.kind === 'do' ? h.acts : []; }, wall = (about: string) => ({ do: 'tool', name: 'set_wallpaper', input: { about } });
  assert.deepEqual(acts('change my wallpaper to a mountain lake'), [wall('mountain lake')]); const two = acts('set the volume to 40 and change my wallpaper to the milky way'); assert.equal(two.length, 2); assert.deepEqual(two[1], wall('milky way'));
});

const real = { ...laptop() }; after(() => { Object.assign(laptop(), real); });
test('a picture goes onto the desktop, the old one comes back, and only real pictures are taken', async () => {
  const set: string[] = []; let now = '/old/one.jpg'; Object.assign(laptop(), { can: (w: string) => w === 'wallpaper' || real.can(w as never), wallpaper: async (p?: string) => { const before = now; if (p) { set.push(p); now = p; } return { path: now, before }; } });
  let ctx!: ModuleContext; const app = await testApp([tools, mediaModule({ look: async () => [] }), fastlane, defineModule({ id: 'peek', register(c) { ctx = c; } })]);
  try {
    const run = ctx.runs.create({ origin: 'owner', conversationId: 'c1', ownerText: 'x' }), use = async (input: object) => { const r = await run.exec({ callId: crypto.randomUUID(), name: 'set_wallpaper', input }); return { ok: r.ok, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') }; };
    const dir = ctx.config.dataDir, own = path.join(process.env.HOME!, 'Pictures'); fs.mkdirSync(own, { recursive: true }); void dir; const lake = path.join(own, 'lake.jpg'), not = path.join(own, 'fake.jpg'); fs.writeFileSync(lake, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(9000, 7)])); fs.writeFileSync(not, 'MZ this is a program');
    const a = await use({ path: lake }); assert.ok(a.ok, a.text); assert.match(a.text, /now "lake"/); assert.equal(now, lake);
    assert.equal((await use({ path: not })).ok, false); assert.equal((await use({ path: path.join(own, 'gone.png') })).ok, false); assert.equal(now, lake);
    const n = await use({ about: 'mountain lake' }); assert.equal(n.ok, false); assert.match(n.text, /nothing good and free for "mountain lake"/); assert.match((await use({ it: true })).text, /Which picture/); assert.match((await use({})).text, new RegExp(THEMES[0]!)); assert.match((await use({})).text, new RegExp(THEMES[1]!)); assert.equal(set.length, 1); run.finish('done');
  } finally { await app.close(); fs.rmSync(path.join(process.env.HOME!, 'Pictures'), { recursive: true, force: true }); }
});
