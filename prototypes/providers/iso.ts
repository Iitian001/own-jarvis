import { CodexBrain } from './codex-brain.ts'; import { start, log } from './fake.ts';
const s = await start(); const L = '/tmp/claude-0/s/764899734250/scratchpad/lab/providers/codex';
const b = new CodexBrain({ bin: L + '/node_modules/.bin/codex', cwd: L + '/work', env: { PATH: process.env.PATH, HOME: L + '/home', CODEX_HOME: L + '/home', FAKE_KEY: 'k', NO_PROXY: '*' }, args: ['-c', `model_providers.fake={name="fake",base_url="http://127.0.0.1:${s.port}/v1",wire_api="responses",env_key="FAKE_KEY",stream_max_retries=0}`] });
await b.start(); const base = { isolatedDynamicTools: true, ephemeral: true, environments: [], model: 'resp', modelProvider: 'fake', baseInstructions: 'You are Jarvis.', developerInstructions: 'Be brief.', dynamicTools: [{ type: 'function', name: 'weather', description: 'w', inputSchema: { type: 'object', properties: {} } }] };
for (const [l, x] of Object.entries({ bare: {}, approval: { approvalPolicy: 'never' }, sandbox: { sandbox: 'read-only' }, both: { approvalPolicy: 'never', sandbox: 'read-only', cwd: L + '/work' } })) {
  const i0 = log.length; const r = await b.call('thread/start', { ...base, ...x }).catch(e => (console.log(l, 'ERR', e.message), null)); if (!r) continue;
  const inj = await b.call('thread/inject_items', { threadId: r.thread.id, items: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'EARLIER' }] }] }).then(() => 'ok', e => e.message);
  await b.call('turn/start', { threadId: r.thread.id, input: [{ type: 'text', text: 'q', text_elements: [] }] }).catch(e => console.log('turn ERR', e.message)); await new Promise(r => setTimeout(r, 600));
  const q = log.slice(i0).find(l => l.url.endsWith('/responses'))?.body; console.log(l, 'inject', inj, 'tools', JSON.stringify(q?.tools?.map((t: any) => t.name ?? t.type)), 'bytes', JSON.stringify(q ?? {}).length, 'input', JSON.stringify(q?.input?.map((i: any) => (i.role ?? i.type) + ':' + i.content?.map((c: any) => (c.text ?? '').slice(0, 30)).join('|'))).slice(0, 400));
}
await b.dispose(); process.exit(0);
