// Starts a mission in a process of its own, so the test can end that process the hard way.
import type { Swarm } from '../../server/swarm/engine.ts';
import { j, PLAN, roleOf, story, world } from './kit.ts';
const [dir, where] = process.argv.slice(2) as [string, 'writer' | 'hands'], x = await world({ dir });
x.fake.script(story((r, role) => {
  if (role === 'lead' && where === 'hands') return j({ ...PLAN, action: 'Set the volume to 3', actionTools: ['volume'] });
  if (role === where) { process.send!({ at: where, scouts: x.fake.requests.filter((q) => roleOf(q) === 'scout').length }); return { chunks: Array.from({ length: 900 }, () => 'word '), gapMs: 50 }; }
  return undefined;
}));
const m = await (x.app.ctx.services.get('swarm') as Swarm).launch({ goal: 'Compare heat pumps', by: 'owner' }); process.send!({ id: m.id });
