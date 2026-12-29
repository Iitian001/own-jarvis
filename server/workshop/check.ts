/** Looks whether a project really works. A page is opened in a hidden browser without internet; a program runs in the box with made-up files. Code decides, not a model. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from 'playwright-core';
import type { CheckResult, PageCheck, ProgramCheck } from '../../shared/index.ts';
import type { Box } from './box.ts';
import { place, put, type Files } from './files.ts';

const win = process.platform === 'win32', one = (s: string, n = 300): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
export type Tried = { results: CheckResult[]; /** JPEG of the page */ picture?: string; /** further down on a long page */ more?: string[]; /** what was measured on a long page: how much of it moves */ moves?: number; /** nobody could look: why */ blind?: string };

/** Mistakes that show without running anything. */
export async function faults(files: Files, o: { kind: 'page' | 'program' | 'folder'; entry?: string; also?: string[]; only?: string[] }): Promise<string[]> {
  const out: string[] = [], all = new Set([...Object.keys(files), ...(o.also ?? [])]), { parseSync } = await import('vite');
  if (o.entry && files[o.entry] === undefined) out.push(`The file ${o.entry} is missing. Everything starts there.`);
  for (const [p, t] of Object.entries(files)) {
    if (o.only && !o.only.includes(p)) continue;
    if (/\.(m?js|cjs|jsx|tsx?|mts|cts)$/i.test(p)) { try { const x = /\.(tsx|jsx)$/i.exec(p)?.[1]?.toLowerCase(), r = parseSync(p, t, { lang: (x ?? (/ts$/i.test(p) ? 'ts' : 'jsx')) as 'ts', sourceType: /\.mjs$/i.test(p) ? 'module' : 'unambiguous' }), e = r.errors[0]; if (e) out.push(`${p} has a mistake in its code: ${one(e.message)}${e.labels?.[0] ? ` (line ${t.slice(0, e.labels[0].start).split('\n').length})` : ''}`); } catch (e) { out.push(`${p} could not be read as code: ${one(String(e))}`); } }
    else if (/\.(json|webmanifest)$/i.test(p) && !/(^|\/)(ts|js)config[^/]*\.json$/i.test(p)) { try { JSON.parse(t.replace(/^\uFEFF/, '')); } catch (e) { out.push(`${p} is not valid JSON: ${one(String(e))}`); } }
    if (o.kind !== 'page') continue;
    if (/\.html?$/i.test(p)) {
      const plain = t.replace(/<script\b(?![^>]*\bsrc=)[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
      for (const m of plain.matchAll(/<([a-z]+)\b[^>]*?\s(src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) { const to = (m[3] ?? m[4] ?? '').trim(), tag = m[1]!.toLowerCase();
        if (/^(https?:)?\/\//i.test(to)) { if (tag !== 'a' && tag !== 'area') out.push(`${p} loads something from the internet (${one(to, 100)}). Everything must be in the project folder.`); continue; }
        if (!to || /^[a-z][a-z0-9+.-]*:|^#/i.test(to)) continue; if (to.startsWith('/')) { out.push(`${p}: "${one(to, 100)}" starts with "/", which does not work when the page is opened from a folder.`); continue; }
        let f: string; try { f = path.posix.normalize(path.posix.join(path.posix.dirname(p), decodeURIComponent(to.split(/[?#]/)[0]!))); } catch { continue; } if (![...all].some((x) => x === f || x.startsWith(f.replace(/\/?$/, '/')))) out.push(`${p} points to ${f}, which does not exist.`); }
      if (/<script\b[^>]*\btype\s*=\s*["']?module/i.test(plain)) out.push(`${p} uses <script type="module">. Browsers refuse that when a page is opened from a folder. Use ordinary scripts.`);
    }
    if (/\.(css|html?)$/i.test(p) && /(?:@import\s+(?:url\()?|url\()\s*["']?(?:https?:)?\/\//i.test(t)) out.push(`${p} loads a style, picture or font from the internet. Everything must be in the project folder.`);
  }
  return [...new Set(out)].slice(0, 20);
}

const room = (): string => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-try-'))), gone = (d: string): void => { void fs.promises.rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}); };
const within = <T>(p: Promise<T>, ms: number, why: string): Promise<T> => { let t: NodeJS.Timeout; return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(t)); };

/** Edge is part of Windows, so there is always one. No door to the internet: every address leads to a closed port. */
async function start(): Promise<Browser> {
  const { chromium } = await import('playwright-core'), env = Object.fromEntries(Object.entries(process.env).filter((x): x is [string, string] => x[1] !== undefined && !/^JARVIS_|KEY|TOKEN|SECRET|PASSW/i.test(x[0]))); if (win) env.USERPROFILE = os.userInfo().homedir; /* Edge and Chrome end at once when this is not the folder Windows knows (laptop, 28 Dec 2026) */ let last: unknown;
  const args = ['--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--js-flags=--max-old-space-size=512', '--mute-audio', ...(win ? ['--enable-gpu', '--use-angle=d3d11'] : [])]; // a 3D scene drawn by the processor alone took 32 s
  // As root (only on the build computer) a browser has no walls of its own; everywhere else they stay on.
  for (const channel of win ? ['msedge', 'chrome'] : ['chrome', 'chromium', undefined]) try { return await chromium.launch({ ...(channel ? { channel } : process.env.JARVIS_CHECK_BROWSER ? { executablePath: process.env.JARVIS_CHECK_BROWSER } : {}), headless: true, chromiumSandbox: process.getuid?.() !== 0, args, env, timeout: 30_000, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false }); } catch (e) { last = e; }
  throw new Error('I found no Edge or Chrome that I can use for looking at the page.', { cause: last });
}
async function step(page: Page, s: PageCheck['steps'][number]): Promise<void> {
  const at = s.where.trim() ? page.locator(`css=${s.where}`) : page.locator('body'), what = s.where.trim() ? `"${s.where}"` : 'the page', timeout = 4000;
  if (s.do === 'wait') { await page.waitForTimeout(Math.min(5000, Math.max(50, Number(s.text) || 500))); return; }
  if (s.do === 'click') { await at.first().click({ timeout }).catch((e: unknown) => { throw new Error(`${what} could not be clicked: ${one(String(e), 160)}`); }); return; }
  if (s.do === 'type') { await at.first().fill(s.text, { timeout }).catch(async () => { await at.first().selectOption(s.text, { timeout: 1000 }); }).catch((e: unknown) => { throw new Error(`Nothing could be typed into ${what}: ${one(String(e), 160)}`); }); return; }
  if (s.do === 'press') { if (s.where.trim()) await at.first().press(s.text, { timeout }); else await page.keyboard.press(s.text); return; }
  const there = async () => { const n = Math.min(await at.count(), 60); for (let i = 0; i < n; i++) { const x = at.nth(i); if (!(await x.isVisible())) continue; if (!s.text) return true; const t = `${await x.innerText({ timeout: 1000 }).catch(() => '')} ${await x.inputValue({ timeout: 200 }).catch(() => '')}`; if (t.replace(/\s+/g, ' ').toLowerCase().includes(s.text.replace(/\s+/g, ' ').trim().toLowerCase())) return true; } return false; };
  for (const end = Date.now() + timeout; ;) { if ((await there()) === (s.do === 'see')) return; if (Date.now() > end) break; await page.waitForTimeout(100); }
  throw new Error(`${what} ${s.do === 'see' ? 'does not show' : 'still shows'} ${s.text ? `"${one(s.text, 100)}"` : 'anything'}${s.do === 'see' && s.text ? `. It shows: "${one(await at.first().innerText({ timeout: 500 }).catch(() => 'nothing'), 160)}"` : ''}`);
}
export async function tryPage(o: { files: Files; /** the real folder, for pictures the owner put there */ dir: string; also: string[]; entry: string; checks: PageCheck[]; signal: AbortSignal; note(s: string): void }): Promise<Tried> {
  const d = room(), results: CheckResult[] = []; let b: Browser | undefined, picture: string | undefined; const stop = () => { void b?.close().catch(() => {}); };
  try {
    for (const [p, t] of Object.entries(o.files)) put(d, p, t); let bytes = 0; for (const p of o.also) try { const f = place(o.dir, p), n = fs.statSync(f).size; if ((bytes += n) < 60e6) { fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); fs.copyFileSync(f, path.join(d, p)); } } catch { /* it may be gone */ }
    try { b = await start(); } catch (e) { return { results, blind: (e as Error).message }; } const browser = b, home = pathToFileURL(d + path.sep).href;
    o.signal.addEventListener('abort', stop, { once: true }); if (o.signal.aborted) stop();
    /** Every check gets a fresh page that knows nothing of the one before. */
    const open = async (size: { width: number; height: number }) => {
      const c = await browser.newContext({ viewport: size, serviceWorkers: 'block', acceptDownloads: false }), page = await c.newPage(), wrong: string[] = []; page.setDefaultTimeout(5000);
      await c.route((u) => !['file:', 'data:', 'blob:'].includes(u.protocol), async (r) => { wrong.push(`The page wants to load ${one(r.request().url(), 120)} from the internet. Everything must be in the project folder.`); await r.abort().catch(() => {}); });
      page.on('pageerror', (e) => wrong.push(`Error in the script: ${one(e.message)}${/\bat .*?([\w.-]+\.\w+:\d+)/.exec(e.stack ?? '')?.[1] ? ` (${/\bat .*?([\w.-]+\.\w+:\d+)/.exec(e.stack!)![1]})` : ''}`)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon/i.test(m.text())) wrong.push(`Error in the browser: ${one(m.text())}`); });
      page.on('requestfailed', (r) => { if (r.url().startsWith('file:') && !/favicon/.test(r.url()) && !/ABORTED/.test(r.failure()?.errorText ?? '')) wrong.push(`This file is missing or cannot be loaded: ${one(decodeURIComponent(r.url().replace(home, '')), 120)}`); }); page.on('dialog', (x) => { void x.accept().catch(() => {}); });
      await page.goto(home + o.entry.split('/').map(encodeURIComponent).join('/'), { waitUntil: 'load', timeout: 25_000 }).catch((e: unknown) => { wrong.push(`The page does not finish loading: ${one(String(e), 160)}`); }); await page.waitForTimeout(400); return { page, wrong, end: () => within(c.close(), 5000, 'closing').catch(() => {}) };
    };
    const add = async (name: string, f: () => Promise<string | undefined>, ms = 45_000) => { o.signal.throwIfAborted(); o.note(name); let detail: string | undefined; try { detail = await within(f(), ms, 'The page stopped answering. Is there an endless loop?'); } catch (e) { detail = one((e as Error).message, 400); } o.signal.throwIfAborted(); results.push({ name, ok: !detail, ...(detail ? { detail } : {}) }); };
    await add('Opens without errors', async () => { const x = await open({ width: 1280, height: 800 }); try { const seen = await x.page.evaluate(() => { const d = document; return !!d.body && (d.body.innerText.trim().length > 0 || [...d.querySelectorAll('canvas,svg,img,video')].some((e) => e.getBoundingClientRect().width > 20)); }); picture = (await x.page.screenshot({ type: 'jpeg', quality: 70 })).toString('base64'); return [...new Set([...x.wrong, ...(seen ? [] : ['The page is empty: nothing can be seen.'])])].slice(0, 5).join('\n') || undefined; } finally { await x.end(); } });
    await add('Fits on a phone', async () => { const x = await open({ width: 390, height: 780 }); try { const w = await x.page.evaluate(() => { const max = innerWidth + 2; if (document.documentElement.scrollWidth <= max) return ''; return [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > max).slice(0, 3).map((e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : e.classList[0] ? '.' + e.classList[0] : '')).join(', ') || 'something'; }); return w ? `On a screen 390 wide the page is too wide because of: ${w}` : undefined; } finally { await x.end(); } });
    // A long page is a website. Does anything on it move, and what does it look like further down? This is no check that can fail: the testers get it.
    let more: string[] | undefined, moves: number | undefined; o.note('scrolling through it'); try { await within((async () => { const x = await open({ width: 1280, height: 800 }); try {
      if (await x.page.evaluate(() => document.documentElement.scrollHeight < innerHeight * 1.8)) return;
      await x.page.evaluate(() => { const w = window as unknown as { __moved: Set<Element>; __see(): void }; w.__moved = new Set(); w.__see = () => { for (const a of document.getAnimations()) { const t = (a.effect as KeyframeEffect | null)?.target; if (t) w.__moved.add(t); } }; new MutationObserver((l) => { for (const m of l) w.__moved.add(m.target as Element); }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['style', 'class', 'transform', 'd', 'cx', 'cy', 'x', 'y'] }); w.__see(); });
      const a = await x.page.screenshot({ type: 'jpeg', quality: 40 }); await x.page.mouse.move(400, 300); await x.page.mouse.move(800, 420, { steps: 6 }); await x.page.waitForTimeout(350); const alone = !a.equals(await x.page.screenshot({ type: 'jpeg', quality: 40 })), shots: string[] = []; let at = 0; const see = () => x.page.evaluate(() => { (window as unknown as { __see(): void }).__see(); return { y: scrollY, end: document.documentElement.scrollHeight - innerHeight }; });
      for (let i = 0; i < 24; i++) { await x.page.mouse.wheel(0, 560); await x.page.waitForTimeout(160); const p = await see(); if ((shots.length === 0 && p.y > p.end * 0.4) || p.y >= p.end - 4) { await x.page.waitForTimeout(700); await see(); shots.push((await x.page.screenshot({ type: 'jpeg', quality: 65 })).toString('base64')); } if (p.y >= p.end - 4 || (p.y === at && i > 2) || shots.length > 2) break; at = p.y; }
      more = shots.slice(0, 2); moves = await x.page.evaluate(() => (window as unknown as { __moved: Set<Element> }).__moved.size) + (alone ? (await x.page.evaluate(() => [...document.querySelectorAll('canvas')].some((c) => c.clientWidth * c.clientHeight > innerWidth * innerHeight * 0.2)) ? 8 : 4) : 0);
    } finally { await x.end(); } })(), 25_000, 'scrolling'); } catch { o.signal.throwIfAborted(); }
    for (const k of o.checks) await add(k.name, async () => { const x = await open({ width: 1280, height: 800 }); try { for (const [i, s] of k.steps.entries()) try { await step(x.page, s); } catch (e) { return `Step ${i + 1} (${s.do}${s.where ? ` ${s.where}` : ''}): ${(e as Error).message}${x.wrong.length ? `\n${x.wrong[0]}` : ''}`; } return x.wrong.slice(0, 3).join('\n') || undefined; } finally { await x.end(); } });
    return { results, picture, ...(more?.length ? { more } : {}), ...(moves === undefined ? {} : { moves }) };
  } finally { o.signal.removeEventListener('abort', stop); await within(b?.close() ?? Promise.resolve(), 8000, 'closing').catch(() => {}); gone(d); }
}

/** Every check gets its own folder with the made-up files, and the program must do the right thing with them. */
export async function tryProgram(box: Box, o: { files: Files; entry: string; checks: ProgramCheck[]; signal: AbortSignal; note(s: string): void }): Promise<Tried> {
  const results: CheckResult[] = [], no = await box.works(o.signal); if (no) return { results, blind: no };
  for (const k of o.checks) {
    o.signal.throwIfAborted(); o.note(k.name); const d = room();
    try {
      const code = path.join(d, 'code'), work = path.join(d, 'work'); fs.mkdirSync(code); fs.mkdirSync(work); for (const [p, t] of Object.entries(o.files)) put(code, p, t);
      for (const f of k.files) { put(work, f.path, f.text); const t = f.modified ? new Date(f.modified) : undefined; if (t && !Number.isNaN(t.getTime())) fs.utimesSync(place(work, f.path), t, t); }
      const r = await box.run({ args: [path.join(code, o.entry), ...k.args], cwd: work, read: [code], write: [work], wall: 'closed', ms: 30_000, memoryMb: 512, signal: o.signal }), bad: string[] = [], out = r.out.toLowerCase(), has = (p: string) => { try { return fs.existsSync(place(work, p)); } catch { return false; } };
      if (r.note) bad.push(r.note); else if (r.code !== k.exit) bad.push(`It ended with code ${r.code} instead of ${k.exit}.`); for (const p of k.prints) if (p.trim() && !out.includes(p.trim().toLowerCase())) bad.push(`It did not write "${one(p, 100)}".`);
      for (const a of k.after) { if (!has(a.path)) { bad.push(`${a.path} was not there afterwards.`); continue; } if (a.has && !fs.readFileSync(place(work, a.path), 'utf8').includes(a.has)) bad.push(`${a.path} does not hold "${one(a.has, 100)}".`); } for (const p of k.gone) if (has(p)) bad.push(`${p} was still there.`);
      const left = (fs.readdirSync(work, { recursive: true }) as string[]).slice(0, 30).join(', ').replaceAll('\\', '/'); results.push(bad.length ? { name: k.name, ok: false, detail: `${bad.join(' ')}\nIt wrote: ${one(r.out, 700) || '(nothing)'}\nFiles afterwards: ${left || '(none)'}` } : { name: k.name, ok: true });
    } finally { gone(d); }
  }
  return { results };
}
