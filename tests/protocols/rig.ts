import { FakeDesk } from '../screen/fake-desk.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import protocols from '../../server/protocols/module.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { pairedPage, testApp } from '../helpers.ts';

/** The real parts on a pretend desktop. `answer`: what the model writes when it is asked. */
export async function rig(answer?: object) {
  const d = new FakeDesk(); d.apps.push({ name: 'Visual Studio Code', target: 'app:Visual Studio Code' }); d.on1['app:Visual Studio Code'] = () => { d.win('Code.exe', 'Welcome - Visual Studio Code'); };
  let x!: ModuleContext; const asked: string[] = []; const brain = { warm() {}, complete: async (o: { input: string }) => { asked.push(o.input); return { text: '', json: answer, usage: {}, providerId: '', model: '' }; } };
  const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), defineModule({ id: 'b', register(c) { c.services.provide('brain', brain as never); c.services.provide('providers', { ready: () => !!answer, list: () => [] } as never); } }), tools, fastlane, protocols]);
  const say = (text: string, conversationId = 'c') => x.services.get('protocols').tryHandle({ text, conversationId, source: 'typed', signal: new AbortController().signal }); return { d, app, x, say, asked, page: await pairedPage(app) };
}
