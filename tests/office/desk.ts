/**
 * What the tests of the direct way into Office share. TESTS ONLY.
 * `Libre`: a real LibreOffice on a screen nobody sees, answering through the stand-in tests/stage/office-uno.py. `room`: the real Jarvis (words, rules, gate) with a pretend desktop whose windows carry the numbers of the real ones.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import fastlane from '../../server/fastlane/module.ts';
import { HostLink, setOfficeLink, type OfficeLink } from '../../server/office/link.ts';
import type { Answer, OfficeApp, Op } from '../../server/office/ops.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { WindowsHost } from '../../server/tools/os/os.ts';
import type { Approval } from '../../shared/index.ts';
import { autoAnswer, carefulApp, tempDir, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

const PY = '/usr/bin/python3.12', AS = ['--user', '--map-user=1000', '--map-group=1000'], nap = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const has = (f: string): boolean => (process.env.PATH ?? '').split(':').some((d) => fs.existsSync(path.join(d, f)));
/** Why it cannot run here, or false. */
export const noLibre = (): string | false => { const l = ['soffice', 'Xvfb', 'unshare', 'xdotool'].filter((f) => !has(f)); if (process.platform !== 'linux' || l.length || !fs.existsSync(PY)) return `needs Linux with LibreOffice and python3-uno (${l.join(', ')})`; try { execFileSync('unshare', [...AS, PY, '-c', 'import uno'], { stdio: 'ignore' }); return false; } catch { return 'needs python3-uno'; } };
export class Libre {
  private ps: ChildProcess[] = []; private env: NodeJS.ProcessEnv; readonly home: string; readonly link: OfficeLink; private pipe = `jarvis-test-${process.pid}`; /** every request that went out, with its time */ readonly log: { app: OfficeApp; ops: Op[]; ms: number }[] = [];
  private constructor(n: number) { this.home = tempDir(); for (const f of ['Documents', 'Pictures', 'Desktop']) fs.mkdirSync(path.join(this.home, f)); const own = path.join(this.home, '.config/libreoffice/4/user'); fs.mkdirSync(own, { recursive: true }); fs.writeFileSync(path.join(own, 'registrymodifications.xcu'), '<?xml version="1.0" encoding="UTF-8"?>\n<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><item oor:path="/org.openoffice.Office.Impress/Misc/NewDoc"><prop oor:name="AutoPilot" oor:op="fuse"><value>false</value></prop></item></oor:items>\n'); /* no window over a new presentation */ this.env = { ...process.env, DISPLAY: `:${n}`, HOME: this.home, LANG: 'C.UTF-8', SAL_USE_VCLPLUGIN: 'gtk3', GDK_BACKEND: 'x11' }; const l = new HostLink(new WindowsHost(['unshare', [...AS, PY, path.join(import.meta.dirname, '../stage/office-uno.py'), this.pipe, this.home, 'C:\\Users\\Sam']])); this.link = { ask: async (app, hwnd, ops, ms) => { const t = performance.now(); try { return await l.ask(app, hwnd, ops, ms); } finally { this.log.push({ app, ops, ms: Math.round(performance.now() - t) }); } }, warm: () => l.warm(), within: (ms) => l.within(ms), close: () => l.close() }; }
  static async open(): Promise<Libre> {
    let n = 80; while (fs.existsSync(`/tmp/.X${n}-lock`)) n++; const l = new Libre(n); l.ps.push(spawn('Xvfb', [`:${n}`, '-screen', '0', '1600x900x24'], { stdio: 'ignore' })); for (let i = 0; !fs.existsSync(`/tmp/.X11-unix/X${n}`) && i < 100; i++) await nap(50); if (has('openbox')) l.ps.push(spawn('openbox', [], { env: l.env, stdio: 'ignore' })); return l;
  }
  private ids(kind: string): number[] { try { return execFileSync('xdotool', ['search', '--onlyvisible', '--class', `libreoffice-${kind}`], { env: this.env, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean).map(Number); } catch { return []; } }
  /** Opens a new, empty one and gives the number of its window. */
  async window(kind: 'calc' | 'writer' | 'impress'): Promise<number> {
    const was = this.ids(kind); this.ps.push(spawn('unshare', [...AS, 'soffice', '--norestore', '--nologo', '--nofirststartwizard', `--accept=pipe,name=${this.pipe};urp;`, `--${kind}`], { env: this.env, stdio: 'ignore' })); const app = ({ calc: 'excel', writer: 'word', impress: 'powerpoint' } as const)[kind];
    for (let i = 0; i < 300; i++) { await nap(100); for (const id of this.ids(kind)) if (!was.includes(id) && !(await this.link.ask(app, id, [{ op: 'facts' }], 5000).catch(() => ({ stop: true })) as { stop?: unknown }).stop) { this.log.length = 0; return id; } } throw new Error(`LibreOffice ${kind} did not open.`);
  }
  async facts(app: OfficeApp, hwnd: number): Promise<Record<string, any>> { const r = await this.link.ask(app, hwnd, [{ op: 'facts' }], 5000); if (r.stop) throw new Error(r.stop.say); this.log.pop(); return r.did[0]!; } // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Puts something in with its own hands, past Jarvis. Python with `x` as the document. */
  hand(hwnd: number, app: OfficeApp, code: string): string { return execFileSync('unshare', [...AS, PY, path.join(import.meta.dirname, 'hand.py'), this.pipe, this.home, 'C:\\Users\\Sam', String(hwnd), app, code], { encoding: 'utf8', timeout: 15_000, stdio: ['ignore', 'pipe', 'inherit'] }).trim(); }
  picture(file: string): void { execFileSync('import', ['-window', 'root', file], { env: this.env, timeout: 10_000 }); }
  async close(): Promise<void> { this.link.close(); for (const p of this.ps.reverse()) p.kill(); await nap(300); fs.rmSync(this.home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
/** Answers from a list, and remembers what it was asked. For tests that need no Office. */
export class Script implements OfficeLink {
  readonly asked: { app: OfficeApp; hwnd: number; ops: Op[] }[] = []; private f: (app: OfficeApp, ops: Op[], hwnd: number) => Answer | Promise<Answer>; constructor(f: Script['f']) { this.f = f; }
  async ask(app: OfficeApp, hwnd: number, ops: Op[]): Promise<Answer> { this.asked.push({ app, hwnd, ops }); return this.f(app, ops, hwnd); } warm(): void {} within(_ms: number): Promise<boolean> { return Promise.resolve(true); } close(): void {}
}
export type Room = { d: FakeDesk; asked: Approval[]; say(s: string): Promise<{ ok: boolean; say: string; ms: number }>; ctx: ModuleContext };
export async function room(link: OfficeLink, set: (d: FakeDesk) => void, f: (r: Room) => Promise<void>, o: { yes?: boolean; careful?: boolean } = {}): Promise<void> {
  setOfficeLink({ ...link, ask: link.ask.bind(link), warm: () => link.warm(), within: (ms) => link.within(ms), close: () => {} }); const d = new FakeDesk(); let ctx!: ModuleContext; const app = await (o.careful ? carefulApp : testApp)([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), asked = autoAnswer(app, o.yes ?? false);
  try {
    const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run(); set(d);
    await f({ d, asked, ctx, say: async (text) => { const t = performance.now(), r = await ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }); return { ok: r.handled && !!r.ok, say: r.handled ? r.say ?? '' : 'not understood', ms: Math.round(performance.now() - t) }; } });
  } finally { asked.off(); await app.close(); setOfficeLink(undefined); }
}
