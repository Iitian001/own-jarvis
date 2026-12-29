/** By hand, not a test: a plan file through the real tool in the real app, first as a draft, then for good. The home is a throw-away one.
 *  node --import ./tests/home.mjs --import tsx tests/video/demo.ts plan.json folder-for-the-result [folder-with-the-recordings] */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tools from '../../server/tools/module.ts';
import video from '../../server/video/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';

const [plan, to, from] = process.argv.slice(2) as [string, string, string?], input = JSON.parse(fs.readFileSync(plan, 'utf8')) as object, app = await testApp([tools, video]);
try {
  if (from) app.core.settings.ownerPatch({ files: { folders: [from] } }); const asked = autoAnswer(app, false), run = app.ctx.runs.create({ origin: 'owner' }); fs.mkdirSync(to, { recursive: true });
  for (const draft of [true, false]) {
    const t = Date.now(), r = await run.exec({ callId: String(draft), name: 'make_video', input: { ...input, draft } }), name = draft ? 'draft' : 'final'; console.log(`\n${name}: ${r.ok ? 'made' : 'failed'} in ${((Date.now() - t) / 1000).toFixed(1)} s, questions: ${asked.length}`);
    for (const b of r.content as { type: string; text?: string; data?: string }[]) if (b.type === 'image') fs.writeFileSync(path.join(to, `${name}.jpg`), Buffer.from(b.data!, 'base64')); else console.log(b.text); if (!r.ok) process.exitCode = 1;
  }
  for (const made of [path.join(os.homedir(), 'Videos', 'Jarvis'), path.join(os.homedir(), 'Documents', 'Jarvis', 'Videos')]) for (const f of fs.existsSync(made) ? fs.readdirSync(made) : []) fs.copyFileSync(path.join(made, f), path.join(to, f));
} finally { await app.close(); }
