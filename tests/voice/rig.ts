/** Shared by the browser tests: the smallest page with the real voice part, the real server, and a stand-in brain. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { BrainService, SettingsPatch } from '../../shared/index.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { ModelStore } from '../../server/voice/models.ts';
import voice from '../../server/voice/module.ts';
import { browser, tempDir, testApp } from '../helpers.ts';

export type Ev = { t: number; what: string; data?: Record<string, unknown> & { action?: string; text?: string; id?: string; score?: number } };
export type Hook = { ev: Ev[]; caps: { who: string; text: string }[]; peak: { mic: number; talk: number; bands: number }; v: import('../../web/src/voice/index.ts').Voice; jarvisVoice: () => Promise<Hook['v']> };
export const full = process.env.VOICE_TIER === 'full'; const models = process.env.JARVIS_MODELS ?? '', store = new ModelStore(models || '.');
const have = store.has('browser') && store.has(full ? 'kokoro' : 'piper-cori') && store.has(full ? 'moonshine-base' : 'moonshine-tiny');
export const skip = !have && process.env.JARVIS_VOICE_DOWNLOAD !== '1' ? 'no speech models here: set JARVIS_MODELS, or JARVIS_VOICE_DOWNLOAD=1 to fetch them' : false;

function buildPage(): string {
  const root = path.resolve(import.meta.dirname, '../..'), out = path.join(tempDir(), 'dist');
  execFileSync(process.execPath, ['--input-type=module', '-e', `import { build } from 'vite'; await build({ configFile: 'web/vite.config.ts', root: 'tests/voice/page', logLevel: 'error', build: { outDir: ${JSON.stringify(out)} } });`], { cwd: root, stdio: 'inherit' }); return out;
}
/** `answer` plays the brain: what it returns is streamed word by word. */
export async function voiceRig(wavFile: string, answer: (text: string, ctx: ModuleContext) => string | Promise<string>, settings: SettingsPatch['voice'] = {}, extra: (ctx: ModuleContext) => void = () => {}, launch?: () => ReturnType<typeof browser>) {
  let turns = 0; const asked: string[] = [], destinations: { conversationId: string; incognito?: boolean }[] = [];
  const brain = defineModule({ id: 'test-brain', register(ctx) {
    extra(ctx); ctx.services.provide('brain', { warm() {}, stop() { return 0; }, send: async ({ conversationId, text, source, incognito }: Parameters<BrainService['send']>[0]) => {
      destinations.push({ conversationId, incognito }); if (!incognito) ctx.db.prepare("insert or ignore into conversations(id,title,created,updated) values(?,'t',0,0)").run(conversationId); // like the real brain: a private chat has no row
      const turnId = `t${++turns}`; asked.push(text); ctx.bus.emit({ type: 'turn.start', conversationId, turnId, runId: 'r', source });
      setTimeout(async () => { for (const w of (await answer(text, ctx)).split(/(?<= )/)) ctx.bus.emit({ type: 'turn.text', turnId, delta: w }); ctx.bus.emit({ type: 'turn.end', turnId, conversationId, reason: 'done' }); }, 200); return { turnId };
    } } as unknown as BrainService);
  } });
  const app = await testApp([voice, brain], undefined, { webDist: buildPage(), ...(models ? { modelsDir: models } : {}) }); app.core.settings.ownerPatch({ voice: { ...(full ? { voiceId: 'jarvis', sttModel: 'moonshine-base' } : { voiceId: 'cori', sttModel: 'moonshine-tiny' }), ...settings } });
  const b = await (launch?.() ?? browser(['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.resolve(wavFile)}%noloop`, '--autoplay-policy=no-user-gesture-required'])), page = await (await b.newContext()).newPage(), errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(app.link()); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 15_000 });
  const start = () => page.evaluate(async () => {
    const w = window as never as Hook; w.ev = []; w.caps = []; w.peak = { mic: 0, talk: 0, bands: 0 }; const v = (w.v = await w.jarvisVoice()); v.onLog = (what, data) => w.ev.push({ t: performance.now(), what, data: data as Ev['data'] }); v.onCaption((text, who) => w.caps.push({ who, text }));
    setInterval(() => { const l = v.level(); if (v.status.state === 'speaking') { w.peak.talk = Math.max(w.peak.talk, l); w.peak.bands = Math.max(w.peak.bands, ...v.bands()); } else if (v.status.state === 'hearing') w.peak.mic = Math.max(w.peak.mic, l); }, 50); await v.start();
  });
  const read = async () => { const r = await page.evaluate(() => { const w = window as never as Hook; return { ev: w.ev, caps: w.caps, peak: w.peak, status: w.v.status }; }); if (process.env.VOICE_LOG) for (const e of r.ev) console.log((e.t / 1000).toFixed(2), e.what, JSON.stringify(e.data ?? '')); return r; };
  return { app, page, errors, asked, destinations, start, read, close: async () => { await b.close(); await app.close(); } };
}
