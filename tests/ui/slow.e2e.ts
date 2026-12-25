/** Computers without a graphics chip: Chrome draws in software here, and the processor is made slower. The picture gives way, never the chat. */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { ScreenStatus } from '../../shared/index.ts';
import { agent, builtPage, drive, mission, say } from './drive.ts';

const d = await drive({ dist: builtPage(), quality: 'auto' }); after(() => d.close()); d.fake.script(() => ({ text: 'Hello **there**.' }));
type Seen = { first?: number; chat?: number; end?: number; lines?: number };
/** Notes when something first showed, when the chat box was there, and when the start lines were gone. */
const watch = () => { const s: Seen = ((window as unknown as { seen: Seen }).seen = {}); new MutationObserver(() => {
  const now = performance.now(), q = (x: string) => document.querySelector(x), lines = document.querySelectorAll('.boot li, .start li').length; if (lines) s.lines = Math.max(s.lines ?? 0, lines);
  if (q('.boot, .start, .composer')) s.first ??= now; if (q('.composer')) s.chat ??= now; if (s.first !== undefined && q('.composer') && !q('.boot, .start')) s.end ??= now;
}).observe(document, { childList: true, subtree: true }); };
/** Chrome says which program draws. Hide it, so that only the measured speed can tell. */
const noName = () => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (this: WebGLRenderingContext, k: number) { return k === 0x9246 ? 'Some Graphics 620' : g.call(this, k) as unknown; }; }
  let c: Core | undefined; Object.defineProperty(window, 'jarvisCore', { configurable: true, get: () => c, set: (x: Core) => { c = x; (window as unknown as { began: string }).began ??= x.quality; } }); }; // the quality it began with: this page is too busy to be asked in time
type Core = { quality: string; frames: number; drawing: boolean };
const core = (p: Page) => p.evaluate(() => { const c = (window as unknown as { jarvisCore?: Core }).jarvisCore; return c ? { quality: c.quality, frames: c.frames, drawing: c.drawing } : null; });
const until = async <T>(f: () => Promise<T | false | null | undefined>, ms: number, what: string): Promise<T> => { for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 150))) { const v = await f(); if (v) return v; if (Date.now() > end) assert.fail(what); } };
const frames = async (p: Page, ms: number) => { const a = (await core(p))!.frames; await p.waitForTimeout(ms); return (await core(p))!.frames - a; };

test('slow processor, no graphics chip: the chat box is there at once and the start lines end within 3 seconds', async (t) => {
  const { page, errors } = await d.open({ width: 1366, height: 768 }, watch, { cpu: 6 }); t.after(() => page.context().close()); await page.locator('.composer textarea').waitFor({ timeout: 40_000 });
  const from = Date.now(); await say(page, 'Hi'); await page.locator('.jarvis strong', { hasText: 'there' }).waitFor(); console.log(`# answered ${Date.now() - from} ms after the chat box was there`);
  const s = await until(() => page.evaluate(() => { const x = (window as unknown as { seen: Seen }).seen; return x.end ? x : null; }), 15_000, 'the start lines never went away'); console.log('#', JSON.stringify(s));
  assert.ok(s.chat! - s.first! < 1000, `the chat box waited ${Math.round(s.chat! - s.first!)} ms for the start lines`); assert.ok(s.end! - s.first! <= 3000, `the start lines took ${Math.round(s.end! - s.first!)} ms`);
  const q = await until(() => core(page), 15_000, 'no picture'); assert.equal(q.quality, 'still', 'software drawing gets a still picture'); assert.ok(await frames(page, 2000) <= 2, 'a still picture is not drawn again and again');
  const before = (await core(page))!.frames; d.app.core.bus.emit({ type: 'mission', mission: mission([agent('a1', 'Prices', 'Reading a shop')]) }); await until(async () => (await core(page))!.frames > before, 5000, 'the still picture never changed'); d.app.core.bus.emit({ type: 'mission', mission: mission([], { state: 'stopped' }) });
  assert.deepEqual(errors, []);
});
test('quality goes down by itself when frames are slow, down to a still picture, also while nothing happens', async (t) => {
  const { page } = await d.open({ width: 1920, height: 1080 }, noName, { cpu: 4 }); t.after(() => page.context().close()); const seen: string[] = []; await page.locator('.composer textarea').waitFor({ timeout: 40_000 });
  await until(async () => { const c = await core(page); if (c && seen.at(-1) !== c.quality) seen.push(c.quality); return c?.quality === 'still'; }, 30_000, `quality stayed at ${seen.join(', ')}`); console.log('#', seen.join(' > ')); assert.equal(await page.evaluate(() => (window as unknown as { began: string }).began), 'high', 'it began with the full picture');
});
test('nothing is drawn while the page is hidden or Jarvis uses the screen', async (t) => {
  await d.owner.api('PATCH', '/api/settings', { look: { quality: 'low' } }); const { page } = await d.open({ width: 900, height: 600 }, watch); t.after(() => page.context().close()); await page.locator('.composer textarea').waitFor({ timeout: 40_000 }); await until(() => core(page), 10_000, 'no picture');
  await page.evaluate(() => { const c = (window as unknown as { jarvisCore: { share(): void; mind(): void; setQuality(q: string): void } }).jarvisCore; c.share = c.mind = () => {}; c.setQuality('low'); }); /* this test is about pausing, so nothing else may cut the drawing down (that is relief.e2e.ts) */ assert.ok(await until(async () => (await frames(page, 1000)) > 3, 10_000, 'it draws'));
  assert.ok((await page.evaluate(() => (window as unknown as { seen: Seen }).seen.lines ?? 0)) > 2, 'the start lines were shown'); // here, at normal speed: a very slow computer may be busy until they are gone
  const screen = (state: ScreenStatus['state']) => d.app.core.bus.emit({ type: 'screen.status', status: { state, watchingOwner: true, lanes: { desktop: 'works', browser: 'works' } } });
  screen('running'); await until(async () => !(await core(page))!.drawing, 5000, 'still drawing during screen work'); assert.equal(await frames(page, 1500), 0); screen('ready'); await until(async () => (await frames(page, 700)) > 2, 5000, 'it never came back');
  const hide = (h: boolean) => page.evaluate((x) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => x }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await hide(true); await page.waitForTimeout(300); assert.equal(await frames(page, 1500), 0, 'drawn while hidden'); await hide(false); await until(async () => (await frames(page, 700)) > 2, 5000, 'it never came back');
  await d.owner.api('PATCH', '/api/settings', { look: { quality: 'auto' } });
});
