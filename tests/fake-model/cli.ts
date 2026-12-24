// npm run fake-model -- 47999     Then add it in Settings as a provider: http://127.0.0.1:47999/v1
import { FakeModel } from './server.ts';
const f = await new FakeModel().start(Number(process.argv[2]) || 47999);
console.log(`Fake model (for tests only) at ${f.url}`);
