/** TESTS ONLY: the real brain and providers, signed in to a stand-in plan server that refuses what the real one refuses, with a clock the test can move. */
import { authModule } from '../../server/auth/module.ts';
import brainModule from '../../server/brain/module.ts';
import type { JarvisModule } from '../../server/core/module.ts';
import { providersModule } from '../../server/providers/module.ts';
import type { ProviderInfo } from '../../shared/index.ts';
import { FakeModel, type Script } from '../fake-model/server.ts';
import { pairedPage, testApp } from '../helpers.ts';
import { fakeSignIn } from './plan.ts';

export async function rig(o: { other?: boolean; /** the other one counts as a model on the internet, so it can answer several at once */ far?: boolean; extra?: JarvisModule[] } = {}) {
  const idp = await fakeSignIn(), plan = (await new FakeModel().start()).asPlan(), other = await new FakeModel().start(), clock = { ahead: 0 };
  const app = await testApp([authModule(idp.ep), brainModule, providersModule({ planBase: plan.url, now: () => Date.now() + clock.ahead }), ...(o.extra ?? [])]), page = await pairedPage(app), s = await page.open();
  await fetch((await page.api<{ url: string }>('POST', '/api/auth/login')).body.url); await s.waitFor('providers', (x) => !!x.providers[0]?.models.smart);
  const add = async (m: FakeModel, label = 'Other') => (await page.api<ProviderInfo>('POST', '/api/providers', { label, kind: 'openai-chat', baseUrl: m.url, key: 'sk-other-key-123456', models: { fast: 'fake-fast', smart: 'fake-smart' } })).body.id;
  const otherId = o.other ? await add(other) : ''; if (o.far) await page.api('POST', `/api/providers/${otherId}/test`); if (o.far) app.db.prepare("update providers set extra='{\"net\":\"public\"}' where id=?").run(otherId); plan.reset(); other.reset(); let n = 0;
  const ask = async (text: string, id = `t${++n}`) => { const from = s.events.length; s.send({ type: 'chat.send', conversationId: id, text }); const end = await s.waitFor('turn.end', (e) => e.conversationId === id && s.events.indexOf(e as never) >= from); return { id, end, events: s.events.slice(from) }; };
  const brain = app.ctx.services.get('brain'), helper = async (h: { private?: boolean; tools?: string[]; text?: string } = {}) => { const run = app.ctx.runs.create({ origin: 'agent', agentId: `a${++n}`, ...(h.tools ? { tools: h.tools } : {}) }); const r = await brain.agent({ run, instructions: 'You help.', input: [{ type: 'text', text: h.text ?? 'go' }], private: h.private }); run.finish('done'); return r; };
  const list = async () => (await page.api<ProviderInfo[]>('GET', '/api/providers')).body, set = (b: object) => page.api('PATCH', '/api/settings', b), both = (x: Script, y: Script = x) => { plan.reset(); other.reset(); plan.script(x); other.script(y); };
  return { idp, plan, other, clock, app, page, s, otherId, add, ask, brain, helper, list, set, both, end: async () => { s.close(); await app.close(); idp.stop(); await plan.stop(); await other.stop(); } };
}
