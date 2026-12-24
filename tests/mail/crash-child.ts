/** Started by once.test.ts, which kills it while a mail is on its way. */
import tls from 'node:tls';
import { rig } from './rig.ts';
import type { FakeMail } from './servers.ts';

const { dir, cert, account } = JSON.parse(process.env.MAIL_CHILD!) as { dir: string; cert: string; account: object }; tls.setDefaultCACertificates([cert]); // only this one: a second made-up certificate with the same name confuses the check
const r = await rig({ dir, server: { account: () => account, stop: () => Promise.resolve() } as unknown as FakeMail }); r.yes(); await r.say('x').call('mail_send', { to: ['anna@far.example'], subject: 'Hi', text: 'Only once' });
