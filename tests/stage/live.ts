/**
 * The stage held open, for trying sentences one by one without voice and film:
 *   npx tsx tests/stage/live.ts <fifo> --models=<folder> [--programs]      then write lines into the fifo: a sentence | :view | :shot <file> | :end
 * TESTS ONLY.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { builtPage } from '../ui/drive.ts';
import { nap } from './screen.ts';
import { Stage } from './stage.ts';

const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), fifo = process.argv[2]!;
const page = builtPage(), s = await Stage.open({ models: arg('models')!, page, voices: path.join(path.dirname(fifo), 'voices'), programs: process.argv.includes('--programs') }); console.log('ready');
for (let on = true; on; ) for await (const l of readline.createInterface({ input: fs.createReadStream(fifo) })) {
  const [cmd, rest = ''] = l.startsWith(':') ? [l.split(' ')[0]!, l.slice(l.indexOf(' ') + 1)] : ['', l]; if (!l.trim()) continue;
  if (cmd === ':end') { on = false; break; } if (cmd === ':view') { const v = await s.view() as { title: string; app: string; items: unknown[][] }; console.log(`${v.app} "${v.title}"\n${v.items.map((i) => JSON.stringify(i)).filter((i) => !rest || rest === ':view' || new RegExp(rest).test(i)).join('\n')}`); continue; }
  if (cmd === ':shot') { await s.screen.tool('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', '1600x900', '-i', s.screen.name, '-frames:v', '1', rest]); console.log('shot'); continue; } if (cmd === ':wins') { console.log(JSON.stringify((await s.look()).wins)); continue; } if (cmd === ':x') { console.log(await s.screen.tool('xdotool', rest.split(' '))); continue; }
  const from = s.events.length, acts = s.hands.log.length, { end } = await s.write(l), news = () => s.events.slice(from), done = () => news().find((e) => (e.type === 'lane' && e.result?.handled !== false) || e.type === 'turn.end' || e.type === 'error' || e.type === 'approval.request'); for (const to = Date.now() + 45_000; !done() && Date.now() < to; ) await nap(20); const e = done(); await nap(150);
  console.log(`"${l}" ${e ? e.at - end : '-'} ms, ${e?.type} ${e?.result?.lane ?? ''} ok:${e?.result?.ok} "${String(e?.result?.say ?? e?.result?.why ?? e?.error?.message ?? e?.message ?? '').slice(0, 300)}"\n   ${news().filter((x) => x.type === 'screen.action').map((x) => `${x.text} (${x.ms})`).join(' | ')}\n   ${s.hands.log.slice(acts).map((x) => `${x.what} ${x.ms}${x.ok ? '' : ' FAILED'}`).join(' | ')}`); if (!e) console.log(news().map((x) => x.type).join(' '));
}
await s.close(); process.exit(0);
