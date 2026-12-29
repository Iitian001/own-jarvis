/**
 * Pictures from HTML, one after the other, for scenes, titles and drawings. A drawing is code that a model wrote, so it counts as hostile:
 * a browser of its own that lives only for one video, a new empty profile, no internet, no files, no windows, no worker, and a limit on time.
 * What it can do is draw. The page never has an address on this computer: our own route hands it in, and every other request ends there.
 */
import type { Browser, BrowserContext, CDPSession, Page } from 'playwright-core';
import type { Writable } from 'node:stream';
import { plainEnv } from './ffmpeg.ts';
import { BadPlan } from './plan.ts';

const win = process.platform === 'win32', HOME = 'https://drawing.invalid/', one = (s: string, n = 260): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
export const FONTS = '"Segoe UI Variable Display","Segoe UI","Inter Display","Inter","Nirmala UI","Noto Sans","Noto Sans Devanagari","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
/** `sandbox` without allow-same-origin: the page has no origin, so also no storage. Said twice, here and by the route, so that one mistake opens nothing. */
export const POLICY = ["default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:', "worker-src 'none'", "connect-src 'none'", "frame-src 'none'", "object-src 'none'", "media-src 'none'", "form-action 'none'", "base-uri 'none'", "webrtc 'block'", 'sandbox allow-scripts'].join('; ');
/** Every door that a page could have to the outside leads to a closed port, also the ones the route does not see. */
const ARGS = ['--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--js-flags=--max-old-space-size=512', '--mute-audio', '--force-color-profile=srgb', '--disable-background-networking', '--no-pings'];
/**
 * Time stands still in the page and goes on only when we say so. So every picture is right however slow the computer is, and the same plan always gives the same video.
 * The usual ways of moving things all follow it: requestAnimationFrame, setTimeout, setInterval, Date, performance.now, CSS animations. And the parts that talk to others are taken away.
 */
const CLOCK = `(() => {
  let now = 0, id = 1, seed = 7; const jobs = new Map(), born = new WeakMap(), D = Date, T0 = 1767225600000;
  const add = (f, ms, every, a) => { jobs.set(id, { f, at: now + Math.max(every ? 1 : 0, Number(ms) || 0), every, a }); return id++; };
  const put = (o, k, v) => { try { Object.defineProperty(o, k, { value: v, writable: false, configurable: false }); } catch {} };
  put(window, 'setTimeout', (f, ms, ...a) => add(f, ms, 0, a)); put(window, 'setInterval', (f, ms, ...a) => add(f, ms, Math.max(1, Number(ms) || 0), a)); put(window, 'requestAnimationFrame', (f) => { jobs.set(id, { f, frame: true }); return id++; });
  for (const k of ['clearTimeout', 'clearInterval', 'cancelAnimationFrame']) put(window, k, (i) => { jobs.delete(i); });
  put(performance, 'now', () => now); put(window, 'Date', class extends D { constructor(...a) { if (a.length) super(...a); else super(T0 + now); } static now() { return T0 + now; } });
  put(Math, 'random', () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'WebTransport', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'XMLHttpRequest', 'BroadcastChannel', 'open']) put(window, k, undefined);
  for (const k of ['mediaDevices', 'getUserMedia', 'webkitGetUserMedia']) put(Navigator.prototype, k, undefined); /* the page's rule refuses the camera too, but only after the browser has looked for real ones */
  put(window, '__to', (ms) => { let n = 0; for (;;) { let k, j; for (const [i, x] of jobs) if (!x.frame && x.at <= ms && (!j || x.at < j.at)) { k = i; j = x; } if (!j || ++n > 5000) break; now = Math.max(now, j.at); if (j.every) j.at += j.every; else jobs.delete(k); if (typeof j.f === 'function') j.f(...j.a); }
    now = ms; const l = [...jobs].filter(([, x]) => x.frame); for (const [i] of l) jobs.delete(i); for (const [, x] of l) x.f(now); });
  put(window, '__still', () => { for (const a of document.getAnimations()) { if (!born.has(a)) born.set(a, now); a.pause(); a.currentTime = now - born.get(a); } });
})()`;
export type Sheet = { w: number; h: number; html: string; css?: string; js?: string; /** short name and data address */ pictures?: Record<string, string>; ground?: string };
const within = <T>(p: Promise<T>, ms: number, why: string): Promise<T> => { let t: NodeJS.Timeout; p.catch(() => {}); return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new BadPlan(why)), ms); })]).finally(() => clearTimeout(t)); };
const whole = (s: Sheet): string => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:${s.w}px;height:${s.h}px;overflow:hidden;background:${s.ground ?? 'transparent'};color:#fff;font-family:${FONTS}}*{box-sizing:border-box}</style><style>${(s.css ?? '').replace(/<\/(style)/gi, '<\\/$1')}</style></head><body>${s.html}<script>window.pictures=${JSON.stringify(s.pictures ?? {}).replace(/</g, '\\u003c')};window.W=${s.w};window.H=${s.h};</script><script>${(s.js ?? '').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')}</script></body></html>`;
/** The limits of one drawing. A test makes them shorter. */
export const LIMITS = { load: 15_000, frame: 6000, all: 10 * 60_000 };

export class Studio {
  private readonly b: Browser; private readonly signal: AbortSignal; private readonly stop = (): void => { void this.close(); };
  private constructor(b: Browser, signal: AbortSignal) { this.b = b; this.signal = signal; signal.addEventListener('abort', this.stop, { once: true }); }
  /** Edge is a part of Windows, so there is always one. The owner's own profile is never used: this one is empty and goes away with the browser. */
  static async open(signal: AbortSignal): Promise<Studio> {
    const { chromium } = await import('playwright-core'), env = plainEnv() as Record<string, string>; let last: unknown;
    for (const channel of win ? ['msedge', 'chrome'] : ['chrome', undefined]) { signal.throwIfAborted(); try { return new Studio(await chromium.launch({ ...(process.env.JARVIS_CHECK_BROWSER && !win ? { executablePath: process.env.JARVIS_CHECK_BROWSER } : channel ? { channel } : {}), headless: true, chromiumSandbox: process.getuid?.() !== 0, args: ARGS, env, timeout: 30_000, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false }), signal); } catch (e) { last = e; } }
    throw new Error('I found no Edge or Chrome for drawing titles and scenes.', { cause: last });
  }
  async close(): Promise<void> { this.signal.removeEventListener('abort', this.stop); await Promise.race([this.b.close().catch(() => {}), new Promise((r) => { setTimeout(r, 8000).unref(); })]); }
  /** A page that can only draw. `said`: mistakes in its code. */
  async page(s: Sheet): Promise<{ page: Page; cdp: CDPSession; context: BrowserContext; said: string[] }> {
    this.signal.throwIfAborted(); const context = await this.b.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1, offline: true, acceptDownloads: false, serviceWorkers: 'block', permissions: [], javaScriptEnabled: true, colorScheme: 'dark' }), said: string[] = []; let given = false;
    try {
      await context.addInitScript(CLOCK); await context.routeWebSocket(/.*/, (ws) => { void ws.close(); });
      await context.route(() => true, (r) => { const q = r.request(); if (!given && q.url() === HOME && q.isNavigationRequest() && q.frame().parentFrame() === null) { given = true; return r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': POLICY, 'permissions-policy': 'camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=(), display-capture=()', 'referrer-policy': 'no-referrer' }, body: whole(s) }); } return r.abort('blockedbyclient'); });
      const page = await context.newPage(); context.on('page', (p) => { if (p !== page) void p.close().catch(() => {}); }); page.on('dialog', (d) => { void d.dismiss().catch(() => {}); }); page.on('pageerror', (e) => { if (said.length < 5) said.push(one(e.message)); });
      await within(page.goto(HOME, { waitUntil: 'load', timeout: LIMITS.load }).catch((e: unknown) => { this.signal.throwIfAborted(); throw new BadPlan(`The drawing did not load: ${one(String(e), 160)}`); }), LIMITS.load + 1000, 'The drawing did not load in time. Is there a loop in it that never ends?'); const cdp = await context.newCDPSession(page); return { page, cdp, context, said };
    } catch (e) { await within(context.close(), 3000, '').catch(() => {}); throw e; }
  }
  /** Draws `frames` pictures and writes them as JPEGs, in order. Several pages work side by side; each one goes through all of the time, so code that adds up from picture to picture is right as well. */
  async film(s: Sheet, o: { frames: number; fps: number; to: Writable; tick(done: number): void; hands?: number }): Promise<void> {
    const n = Math.min(o.hands ?? 3, o.frames), ready = new Map<number, Buffer>(), end = Date.now() + LIMITS.all, long = o.frames / o.fps; let next = 0, bad: unknown, wake: () => void = () => {}; const pages = await Promise.all(Array.from({ length: n }, () => this.page(s)));
    try {
      const err = pages[0]!.said[0]; if (err) throw new BadPlan(`The drawing has a mistake in its code: ${err}`);
      const draw = async (k: number): Promise<void> => { const { cdp, said } = pages[k]!; for (let i = 0; i < o.frames && !bad; i++) {
        const t = i / o.fps, mine = i % n === k, t0 = Date.now(), r = await within(cdp.send('Runtime.evaluate', { expression: `__to(${t * 1000});if(typeof frame==='function')frame(${t},${long});__still();`, timeout: LIMITS.frame, returnByValue: true }), LIMITS.frame + 1500, `The drawing took too long at ${t.toFixed(2)} s. Is there a loop in it that never ends?`).catch((e: unknown) => { throw e instanceof BadPlan ? e : new BadPlan(`The drawing took too long at ${t.toFixed(2)} s, or it broke.`); });
        // The browser ends promises that follow each other without an end by itself and calls that a success.
        if (Date.now() - t0 >= LIMITS.frame) throw new BadPlan(`The drawing took too long at ${t.toFixed(2)} s. Is there a loop in it that never ends?`);
        const wrong = r.exceptionDetails ? one(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text) : said[0]; if (wrong) throw new BadPlan(`The drawing has a mistake at ${t.toFixed(2)} s: ${wrong}`); if (Date.now() > end) throw new BadPlan('The drawing took more than ten minutes, so I ended it. Make it simpler or shorter.'); if (!mine) continue;
        const take = () => cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true }), shot = await within(take().catch(async (e: unknown) => { if (!/Unable to capture/.test(String(e))) throw e; await new Promise((q) => setTimeout(q, 250)); return take(); }) /* a busy computer: once more */, LIMITS.frame + 4000, `The drawing did not show a picture at ${t.toFixed(2)} s.`); ready.set(i, Buffer.from(shot.data, 'base64')); wake(); while (i > next + n * 4 && !bad) await new Promise((q) => setTimeout(q, 5));
      } };
      const work = Promise.all(pages.map((_, k) => draw(k))).catch((e: unknown) => { bad ??= e; wake(); });
      while (next < o.frames) { this.signal.throwIfAborted(); if (bad) throw bad; const b = ready.get(next); if (!b) { await new Promise<void>((q) => { wake = q; setTimeout(q, 200); }); continue; } ready.delete(next++); await new Promise<void>((ok, no) => { o.to.write(b, (e) => (e ? no(new Error('The video program ended too early.')) : ok())); }); o.tick(next); }
      await work; if (bad) throw bad;
    } catch (e) { bad ??= e; this.signal.throwIfAborted(); throw e; } finally { o.to.end(); await Promise.all(pages.map((p) => within(p.context.close(), 3000, '').catch(() => {}))); }
  }
}
