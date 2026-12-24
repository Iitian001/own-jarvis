/** Starts the whole app with a fake model and a real browser page. Used by the page tests and for taking pictures of every screen. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import * as z from 'zod';
import type { BrowserContextOptions, Page } from 'playwright-core';
import { defineModule } from '../../server/core/module.ts';
import { defineTool, type Agent, type Mission } from '../../shared/index.ts';
import { FakeModel } from '../fake-model/server.ts';
import { browser, pairedPage, tempDir, testApp } from '../helpers.ts';

/** Builds the page once per test file. Vite allows one build of a project at a time, so when another test file is building, wait for it. */
export function builtPage(): string {
  if (process.env.JARVIS_TEST_DIST) return process.env.JARVIS_TEST_DIST; // a page that was built before, for example to see that a new test fails on the old one
  const root = path.resolve(import.meta.dirname, '../..'), out = path.join(tempDir(), 'dist'), end = Date.now() + 40_000;
  for (;;) {
    const r = spawnSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--config', path.join(root, 'web/vite.config.ts'), '--logLevel', 'error'], { cwd: root, encoding: 'utf8', env: { ...process.env, JARVIS_WEB_DIST: out } });
    if (r.status === 0) return out; if (!/another Vite build/.test(r.stderr + r.stdout) || Date.now() > end) throw new Error(`The page does not build: ${r.stderr}${r.stdout}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
  }
}
export const GPU = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
/** Two small real tools, so the page can be tested without depending on what the TOOLS part offers. */
const probe = (done: string[]) => defineModule({ id: 'ui-probe', register(ctx) {
  ctx.tools.register(defineTool({ name: 'probe_send', title: 'Send this message?', description: 'Sends a message (test).', core: true, input: z.object({ to: z.string(), text: z.string() }), risk: 3, kind: 'send', reversible: false, preview: (a) => `To: ${a.to}\n\n${a.text}`, run: (a) => { done.push(a.to); return Promise.resolve(`Sent to ${a.to}.`); } }));
  ctx.tools.register(defineTool({ name: 'probe_note', title: 'Write a note', description: 'Writes a note (test).', core: true, input: z.object({ text: z.string() }), risk: 1, kind: 'local', reversible: true, preview: (a) => a.text, run: async (a, c) => { c.report('Opening the notebook'); await new Promise((r) => setTimeout(r, 120)); done.push(a.text); c.undoable({ text: a.text }); return 'Written.'; }, undo: (d) => { done.push(`undo ${(d as { text: string }).text}`); return Promise.resolve(); } }));
} });
export async function drive(o: { dist?: string; provider?: boolean; quality?: 'auto' | 'low' | 'high'; ready?: boolean } = {}) {
  const fake = await new FakeModel().start(), done: string[] = [], dist = o.dist ?? builtPage();
  const { default: fs } = await import('node:fs'), { pathToFileURL } = await import('node:url'), root = path.resolve(import.meta.dirname, '../../server');
  const mods = []; for (const d of fs.readdirSync(root)) { const f = path.join(root, d, 'module.ts'); if (d !== 'core' && fs.existsSync(f)) try { mods.push((await import(pathToFileURL(f).href)).default); } catch (e) { console.error(`(part ${d} does not load: ${(e as Error).message.split('\n')[0]})`); } }
  const app = await testApp([...mods, probe(done)], tempDir(), { webDist: dist }), owner = await pairedPage(app);
  if (o.ready !== false) await owner.api('PATCH', '/api/settings', { owner: { name: 'Sam', place: 'Oslo', language: 'en' } });
  await owner.api('PATCH', '/api/settings', { look: { quality: o.quality ?? (process.platform === 'win32' ? 'auto' : 'low') } /* GitHub's Windows has no graphics chip: there the page chooses the still picture by itself */ });
  if (o.provider !== false) { const r = await owner.api<{ id: string }>('POST', '/api/providers', { label: 'Test provider', kind: 'openai-chat', baseUrl: fake.url, key: 'test-key', models: { fast: 'fake-fast', smart: 'fake-smart' } }); if (r.status === 200) await owner.api('POST', `/api/providers/${r.body.id}/test`); }
  const chrome = await browser(GPU);
  const open = async (size = { width: 1440, height: 900 }, before?: () => void, { cpu, ...more }: BrowserContextOptions & { /** times slower than this computer */ cpu?: number } = {}) => { const c = await chrome.newContext({ viewport: size, ...more }), page = await c.newPage(), errors: string[] = []; if (cpu) await (await c.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu }); page.on('console', (m) => { if (m.type() === 'error' && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', (e: Error) => errors.push(e.message)); await page.addInitScript('globalThis.__name ??= (f) => f'); /* tsx adds calls to this helper */ if (before) await page.addInitScript(before); await page.goto(app.link()); return { page, errors }; };
  return { app, fake, owner, done, open, close: async () => { await chrome.close(); await app.close(); await fake.stop(); } };
}
export const say = async (page: Page, text: string): Promise<void> => { await page.fill('.composer textarea', text); await page.keyboard.press('Enter'); };
/** Shapes for the event bus, as the SWARM part sends them. */
export const agent = (id: string, name: string, doing: string, state: Agent['state'] = 'running'): Agent => ({ id, missionId: 'm1', name, task: `Look into ${name.toLowerCase()} and note the sources.`, state, doing, tokens: 9000, started: Date.now() - 74_000 });
export const mission = (agents: Agent[], x: Partial<Mission> = {}): Mission => ({ id: 'm1', goal: 'Compare the three best laptops for video editing under 1500 euros, with sources', state: 'running', budget: { tokens: 300_000, toolCalls: 200, wallMs: 1_200_000, agents: 6, depth: 2 }, spent: { tokens: 84_000, toolCalls: 31, agents: agents.length, startedAt: Date.now() - 96_000 }, created: Date.now() - 96_000, agents, ...x });
