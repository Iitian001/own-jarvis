import { Entry } from '@napi-rs/keyring'; const mode = process.argv[2];
for (const store of ['secret-service', 'keyutils'] as const) try { const e = new Entry('jarvis', 'master-key', { linux: { store } }); if (mode === 'set') e.setPassword('A'.repeat(44)); console.log(store, mode, 'ok', e.getPassword()?.length ?? null); } catch (x: any) { console.log(store, mode, 'ERR', x.code, x.message); }
