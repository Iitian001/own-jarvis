// "npm run report": writes one file about how Jarvis is doing, for the next session that works on it. It works with Jarvis running, stopped or broken.
// Names, numbers, addresses, files and message texts are replaced by marks. Nothing is sent: the file waits in the data folder until you give it to someone.
//   npm run report -- --real-words     keeps your sentences as you said them
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { VERSION } from '../server/core/config.ts';
import { makeReport } from '../server/journal/report.ts';
import { versionOf } from '../server/journal/version.ts';
import { plain } from './plain.mjs';
import { dataFolder } from './versions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), data = dataFolder(), file = path.join(data, 'jarvis.sqlite');
if (!fs.existsSync(file)) { console.log('Jarvis has not been started on this computer yet, or it keeps its data somewhere else. There is nothing to report.'); process.exit(1); }
let db; try {
  db = new Database(file, { readonly: true, timeout: 3000 }); if (!db.prepare("select 1 from sqlite_master where name='journal'").get()) { console.log('This database is from before the journal. Start Jarvis once with "npm start", then try again.'); process.exit(1); }
  const kv = (k) => db.prepare('select v from kv where k=?').pluck().get(k), was = JSON.parse(kv('journal.health') ?? '{"list":[]}'), last = db.prepare('select version from journal order by ts desc limit 1').pluck().get();
  const r = makeReport({ db, dataDir: data, logsDir: path.join(data, 'logs'), root, version: last ?? versionOf(VERSION, root), health: was.list, healthAt: was.at, plain: process.argv.includes('--real-words') });
  console.log(`Written: ${r.path}\n\n${r.masked ? 'Names, numbers, addresses, files and texts are replaced by marks.' : 'YOUR REAL WORDS ARE IN IT.'} Look at it once. Then paste it into a chat, or put it into your private repository. Nothing was sent.`);
} catch (e) { console.log(`The report could not be made: ${plain(e)}`); process.exitCode = 1; } finally { db?.close(); }
