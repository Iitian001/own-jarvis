/**
 * The stage held open, for trying sentences one by one without voice and film:
 *   npx tsx tests/stage/live.ts <file> --models=<folder> [--programs] [--clean] [--setup=<chain>]      then add lines to the file: a sentence | :view | :shot <file> | :end
 * TESTS ONLY.
 */
import fs from 'node:fs';
import path from 'node:path';
import { builtPage } from '../ui/drive.ts';
import { SETUP } from './apps.ts';
import { nap } from './screen.ts';
import { Stage } from './stage.ts';

const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), file = process.argv[2]!;
const page = builtPage(), s = await Stage.open({ models: arg('models')!, page, voices: path.join(path.dirname(file), 'voices'), programs: process.argv.includes('--programs'), ...(process.argv.includes('--clean') ? { desk: true, silent: true } : {}), size: [2040, 900] }); if (arg('setup')) SETUP[arg('setup')!]?.(s.home); console.log('ready');
for (let on = true, n = 0; on; await nap(60)) for (const l of fs.readFileSync(file, 'utf8').split('\n').slice(n, -1)) {
  n++;
  const [cmd, rest = ''] = l.startsWith(':') ? [l.split(' ')[0]!, l.slice(l.indexOf(' ') + 1)] : ['', l]; if (!l.trim()) continue;
  if (cmd === ':end') { on = false; break; } if (cmd === ':view') { const v = await s.view() as { title: string; app: string; items: unknown[][] }; console.log(`${v.app} "${v.title}"\n${v.items.map((i) => JSON.stringify(i)).filter((i) => !rest || rest === ':view' || new RegExp(rest).test(i)).join('\n')}`); continue; }
  if (cmd === ':shot') { await s.screen.tool('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', '1600x900', '-i', s.screen.name, '-frames:v', '1', rest]); console.log('shot'); continue; } if (cmd === ':yes' || cmd === ':no') { const n = s.events.length, acts = s.hands.log.length, asks = s.hands.asks.length, at = Date.now(), a = await s.press(cmd === ':yes' ? 'Allow once' : 'Do not allow'); for (const to = Date.now() + 30_000; Date.now() < to && !s.events.slice(n).some((e) => e.type === 'lane' || e.type === 'turn.end' || e.type === 'approval.request'); ) await nap(20); const e = s.events.slice(n).find((e) => e.type === 'lane'); console.log(`${a ? 'pressed' : 'no question'}: ${Date.now() - at} ms ${String(e?.result?.say ?? '').slice(0, 300)}\n   ${[...s.hands.asks.slice(asks).filter((x) => x.ms > 3).map((x) => ({ at: x.at, t: `${x.op} ${x.ms}` })), ...s.hands.log.slice(acts).map((x) => ({ at: x.at, t: `DID ${x.what.slice(0, 30)} ${x.ms}` }))].sort((x, y) => x.at - y.at).map((x) => `${Math.round(x.at - at)} ${x.t}`).join(' | ')}`); continue; }
  if (cmd === ':wins') { console.log(JSON.stringify((await s.look()).panes)); continue; } if (cmd === ':x') { console.log(await s.screen.tool('xdotool', rest.split(' '))); continue; }
  const from = s.events.length, acts = s.hands.log.length, { end } = await s.write(l), news = () => s.events.slice(from), done = () => news().find((e) => (e.type === 'lane' && e.result?.handled !== false) || e.type === 'turn.end' || e.type === 'error' || e.type === 'approval.request'); for (const to = Date.now() + 45_000; !done() && Date.now() < to; ) await nap(20); const e = done(); await nap(150);
  console.log(`"${l}" ${e ? e.at - end : '-'} ms, ${e?.type} ${e?.result?.lane ?? ''} ok:${e?.result?.ok} "${String(e?.result?.say ?? e?.result?.why ?? e?.error?.message ?? e?.message ?? (e?.approval ? `${e.approval.title} / ${e.approval.preview}` : '')).slice(0, 300)}"\n   ${news().filter((x) => x.type === 'screen.action').map((x) => `${x.text} (${x.ms})`).join(' | ')}\n   ${s.hands.log.slice(acts).map((x) => `+${x.at - end - x.ms} ${x.what} ${x.ms}${x.ok ? '' : ' FAILED'}`).join(' | ')}`); if (!e) console.log(news().map((x) => x.type).join(' '));
}
await s.close(); process.exit(0);
