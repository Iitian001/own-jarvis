/** A Jarvis that writes without a pause until somebody kills it. Used by storage.test.ts. */
import { testApp } from '../helpers.ts';
const app = await testApp([], process.argv[2]!), run = app.core.runs.create({ origin: 'owner' }); process.stdout.write('ready\n');
for (let i = 0; ; i++) { await app.core.gate.execute({ tool: 't', args: { i, text: 'x'.repeat(2000) }, risk: 1, kind: 'local', reversible: true, preview: 'p' }, { runId: run.id, origin: 'owner', labels: run.labels, signal: run.signal }, () => i); app.core.settings.ownerPatch({ background: {} }); app.core.audit.add('jarvis', 'n', { i }); if (i % 50 === 0) await new Promise((r) => setImmediate(r)); }
