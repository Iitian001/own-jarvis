import { createRequire } from 'node:module'; import { readFileSync, writeFileSync, rmSync } from 'node:fs'; import { Hands } from '../src/hands.ts'; import { Browser } from '../src/browser.ts';
const { chromium } = createRequire('/usr/')('playwright') as any; const root = new URL('..', import.meta.url).pathname, S = (n: number) => new Promise(r => setTimeout(r, n));
const N = Number(process.env.N ?? 20), T: Record<string, number[]> = {}, size: Record<string, number> = {}; const time = async <X>(k: string, f: () => X | Promise<X>) => { const t = performance.now(), x = await f(); (T[k] ??= []).push(performance.now() - t); return x; };
let bad = 0; const ok = (n: string, c: boolean, x: any = '') => { console.log(c ? 'PASS' : 'FAIL', n, x); if (!c) bad++; };
rmSync(root + 'run/chrome', { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(root + 'run/chrome', { headless: false, viewport: null, args: ['--window-position=760,40', '--window-size=1100,900', '--no-sandbox', '--force-renderer-accessibility'], ignoreDefaultArgs: ['--enable-automation'] });
const page = ctx.pages()[0]; await page.goto('file://' + root + 'apps/mail.html'); const cdp = await ctx.newCDPSession(page);
const h = new Hands(); await h.guard.start(); h.gate.start(); const b = new Browser(cdp, h.gate); await S(800); h.cap.damage();
const notesLog = () => readFileSync(root + 'run/notes.log', 'utf8');
/** time from an action to the first redraw the X server reports, then to a quiet screen */
const settle = async (quiet = 25, max = 500) => { const t0 = performance.now(); let first = 0, last = t0; while (performance.now() - t0 < max) { if (h.cap.damage().length) { last = performance.now(); first ||= last; } if (first && performance.now() - last > quiet) break; await S(1); } return first ? first - t0 : -1; };
for (let i = 0; i < N; i++) {
  await time('switch to native app', () => h.activate(/Demo Notes/)); await settle();
  const L = await time('native: read as text', () => h.look()); size['native text'] = L.text.length; const f = (n: string) => L.nodes.find(x => x.name === n)!;
  await time('native: fill field (no mouse)', () => h.fill(f('Title'), 'note ' + i, L.epoch)); await time('native: press button (no mouse)', () => h.press(f('Save'), L.epoch));
  const r = f('Body').rect; await time('mouse click', () => h.click(r.x + 50, r.y + 30)); await settle(); await time('keyboard type 20 letters', () => h.type('abcdefghij klmnopqrs')); await time('changed area: detect+grab+JPEG', async () => { const c = await h.changed(); if (c) (size['changed-area jpeg'] = c.jpeg.length); });
  const lb = L.nodes.find(x => x.role === 'list item')!.rect; await h.move(lb.x + 60, lb.y + 40); await time('mouse wheel scroll', () => h.scroll(-3)); await settle(); await h.scroll(3); await settle();
  await time('nothing changed: check cost', () => h.changed());
  await time('switch to browser', () => h.activate(/Demo Mail/)); await settle();
  const B = await time('browser: read as text', () => b.look()); size['browser text'] = B.text.length; const g = (n: string) => B.els.find(x => x.name === n)!;
  if (i === 0) { await b.click(g('Compose'), B.epoch); await S(100); }
  const B2 = await b.look(), g2 = (n: string) => B2.els.find(x => x.name === n)!; await time('browser: click', () => b.click(g2('Message'), B2.epoch)); await time('browser: insert 120 letters', () => b.insert('Hello from Jarvis. '.repeat(6)));
  await time('browser: scroll', () => b.scroll({ x: 200, y: 200 }, i % 2 ? -200 : 200)); await b.click(g2('Save draft'), B2.epoch);
  size['aria snapshot'] = (await time('alt: Playwright aria snapshot', () => page.locator('body').ariaSnapshot()) as string).length; size['CDP AX tree json'] = JSON.stringify(await time('alt: CDP full accessibility tree', () => cdp.send('Accessibility.getFullAXTree'))).length;
  const png = await time('alt: CDP screenshot JPEG', () => cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 })) as any; size['browser screenshot jpeg'] = Buffer.from(png.data, 'base64').length;
  await time('whole screen grab (raw)', () => { h.cap.grab(); }); const full = await time('whole screen JPEG', () => h.crop({ x: 0, y: 0, w: 1920, h: 1080 })); size['whole screen jpeg'] = full.length; if (i === 0) writeFileSync(root + 'run/loop.jpg', full);
  await time('switch to terminal', () => h.activate(/Demo Terminal/)); await settle();
}
const log = notesLog(); ok('native field really changed', log.includes('title note ' + (N - 1))); ok('native Save really pressed', (log.match(/clicked Save/g) ?? []).length >= N); ok('native typing arrived complete', /body \d+/.test(log)); ok('native scroll moved', /scroll [1-9]/.test(log)); ok('browser Save draft pressed every time', (await page.evaluate('log.filter(x=>x=="draft").length')) === N);
ok('browser text arrived', (await page.evaluate('msg.value.length')) === 114 * N, await page.evaluate('msg.value.length'));
const E = await b.look(); let code = ''; try { await b.click(E.els.find(x => x.name === 'Send')!, E.epoch); } catch (e: any) { code = e.code; } ok('browser Send waits for the owner', code === 'REVIEW' && !(await page.evaluate('log.includes("send")')));
await h.activate(/Demo Notes/); const E2 = h.look(); code = ''; try { await h.press(E2.nodes.find(x => x.name === 'Delete')!, E2.epoch); } catch (e: any) { code = e.code; } ok('native Delete waits for the owner', code === 'REVIEW' && !notesLog().includes('clicked Delete'));
h.gate.pause('test'); h.gate.resume(); code = ''; try { await h.press(E2.nodes.find(x => x.name === 'Save')!, E2.epoch); } catch (e: any) { code = e.message; } ok('old look refused after a pause', /paused/.test(code), code);
console.log('\nms per step'.padEnd(43), 'p50    p95'); for (const [k, a] of Object.entries(T)) { a.sort((x, y) => x - y); console.log(k.padEnd(42), a[a.length >> 1]!.toFixed(2).padStart(6), a[Math.floor(a.length * .95)]!.toFixed(2).padStart(6)); } console.log(size); console.log(bad ? bad + ' FAILED' : 'ALL PASSED');
await ctx.close(); process.kill(process.pid, 'SIGTERM');
