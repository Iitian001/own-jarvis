import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RunOptions, ToolResult } from '../../shared/index.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import mail, { mailOf } from '../../server/mail/module.ts';
import tools from '../../server/tools/module.ts';
import { autoAnswer, pairedPage, tempDir, testApp } from '../helpers.ts';
import { FakeMail, trust, type Options } from './servers.ts';

trust();
export const PASS = 'abcdefghijklmnop';
/** The app with one connected account at the stand-in provider, and a run the way a chat turn makes one. */
export async function rig(o: Options & { add?: boolean; dir?: string; server?: FakeMail; /** the folder was used before */ again?: boolean } = {}) {
  const server = o.server ?? await new FakeMail(o).start(), dir = o.dir ?? tempDir(), files = tempDir(), held: { ctx?: ModuleContext } = {}, app = await testApp([tools, mail, defineModule({ id: 'mail-probe', register(c) { held.ctx = c; } })], dir), ctx = held.ctx!, page = await pairedPage(app); await page.api('PATCH', '/api/settings', { files: { folders: [files] } });
  if (o.add !== false && !o.again) { const r = await page.api<{ id: string; error?: string }>('POST', '/api/mail/accounts', server.account()); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); }
  const say = (text: string, more: Partial<RunOptions> = {}) => { const run = app.core.runs.create({ origin: 'owner', ownerText: text, ...more }); return { run, call: async (name: string, input: object = {}): Promise<ToolResult & { text: string }> => { const r = await run.exec({ callId: randomUUID(), name, input } as never); return { ...r, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n') }; } }; };
  /** Everything Jarvis wrote to its database, as raw text. */
  const saved = (): string => { ctx.db.pragma('wal_checkpoint(TRUNCATE)'); return fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => fs.readFileSync(path.join(dir, f), 'latin1')).join('\n'); };
  return { server, app, ctx, page, files, dir, say, saved, part: mailOf(ctx.db), yes: (y: Parameters<typeof autoAnswer>[1] = true) => autoAnswer(app, y), close: async () => { await app.close(); await server.stop(); fs.rmSync(files, { recursive: true, force: true }); } };
}
export type Rig = Awaited<ReturnType<typeof rig>>;
export const ids = (text: string): string[] => [...text.matchAll(/^id: (\S+)$/gm)].map((m) => m[1]!);
