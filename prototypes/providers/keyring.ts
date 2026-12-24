import { Entry } from '@napi-rs/keyring';
try { const e = new Entry('jarvis', 'master'); e.setPassword('x'); console.log('got', e.getPassword()); e.deletePassword?.(); } catch (e: any) { console.log('ERR', e.name, e.message); }
