/** The whole database. Never edit a shipped entry; add a new one. A part may also ship its own `migrations` (see module.ts). */
export type Migration = { id: string; sql: string };

export const coreMigrations: Migration[] = [
  { id: 'core-1', sql: `
  create table kv(k text primary key, v text not null) without rowid;
  create table settings(section text primary key, value text not null) without rowid;
  create table secrets(name text primary key, binding text not null default '', iv blob not null, tag blob not null, data blob not null, created int not null, updated int not null);
  create table auth_sessions(token_hash text primary key, created int not null, last_seen int not null) without rowid;

  create table runs(id text primary key, parent_id text, mission_id text, agent_id text, conversation_id text, origin text not null, title text, status text not null, labels text not null default '{}', tool_calls int not null default 0, started int not null, ended int, note text);
  create index runs_started on runs(started);
  create table tool_calls(id text primary key, run_id text not null, name text not null, preview text not null default '', kind text, risk int, state text not null, started int not null, ended int, summary text, undo text, undone int);
  create index tool_calls_run on tool_calls(run_id, started);
  create table approvals(id text primary key, run_id text not null, agent_id text, origin text not null, tool text not null, title text not null, args text not null, digest text not null, preview text not null, kind text not null, risk int not null, reversible int not null, reason text not null, status text not null, created int not null, expires int not null, decided int, via text);
  create index approvals_status on approvals(status, created);
  create table grants(id text primary key, tool text not null, digest text, expires int not null, created int not null);
  create table audit(seq integer primary key, ts int not null, actor text not null, kind text not null, run_id text, tool text, body text not null, prev text not null, mac text not null);
  create trigger audit_no_update before update on audit begin select raise(abort,'audit is append-only'); end;
  create trigger audit_no_delete before delete on audit begin select raise(abort,'audit is append-only'); end;
  create table artifacts(id text primary key, run_id text, name text not null, mime text not null, file text not null, bytes int not null, untrusted int not null, private int not null, created int not null);
  create table usage(day text not null, provider text not null, model text not null, calls int not null default 0, tokens_in int not null default 0, tokens_out int not null default 0, primary key(day, provider, model)) without rowid;
  ` },
  { id: 'brain-1', sql: `
  create table conversations(id text primary key, title text not null default '', incognito int not null default 0, created int not null, updated int not null);
  create table messages(id text primary key, conversation_id text not null references conversations(id) on delete cascade, role text not null, origin text not null, text text not null, blocks text, source text, run_id text, ts int not null);
  create index messages_conv on messages(conversation_id, ts);
  create virtual table msg_fts using fts5(text, content='messages', content_rowid='rowid', tokenize='porter unicode61 remove_diacritics 2');
  create trigger msg_ai after insert on messages begin insert into msg_fts(rowid, text) values(new.rowid, new.text); end;
  create trigger msg_ad after delete on messages begin insert into msg_fts(msg_fts, rowid, text) values('delete', old.rowid, old.text); end;
  create trigger msg_au after update of text on messages begin insert into msg_fts(msg_fts, rowid, text) values('delete', old.rowid, old.text); insert into msg_fts(rowid, text) values(new.rowid, new.text); end;
  /* a provider's own message format (encrypted reasoning, signatures), replayed only to the brain that wrote it */
  create table native_items(id integer primary key, conversation_id text not null references conversations(id) on delete cascade, provider_id text not null, turn_id text not null, item text not null, ts int not null);
  create index native_conv on native_items(conversation_id, id);
  create table summaries(conversation_id text not null references conversations(id) on delete cascade, upto_ts int not null, text text not null, created int not null, primary key(conversation_id, upto_ts)) without rowid;
  /* keys are in secrets as provider:<id> */
  create table providers(id text primary key, label text not null, kind text not null, base_url text, models text not null default '{}', enabled int not null default 1, ord int not null default 100, state text not null default 'untested', note text, created int not null);
  ` },
  { id: 'tools-1', sql: `
  create table memories(id text primary key, area text not null, text text not null, quote text not null, source_msg text not null, status text not null default 'active', importance int not null default 5, pinned int not null default 0, valid_from int not null, valid_to int, superseded_by text, uses int not null default 0, last_used int, created int not null, updated int not null);
  create index memories_status on memories(status);
  create virtual table mem_fts using fts5(text, area, content='memories', content_rowid='rowid', tokenize='porter unicode61 remove_diacritics 2');
  create trigger mem_ai after insert on memories begin insert into mem_fts(rowid, text, area) values(new.rowid, new.text, new.area); end;
  create trigger mem_ad after delete on memories begin insert into mem_fts(mem_fts, rowid, text, area) values('delete', old.rowid, old.text, old.area); end;
  create trigger mem_au after update of text, area on memories begin insert into mem_fts(mem_fts, rowid, text, area) values('delete', old.rowid, old.text, old.area); insert into mem_fts(rowid, text, area) values(new.rowid, new.text, new.area); end;
  create table memory_tombstones(source_msg text not null, quote_hash text not null, ts int not null);
  create table jobs(id text primary key, kind text not null, title text not null, when_json text not null, text text not null default '', watch text, tools text, grace_ms int not null default 3600000, next_at int, enabled int not null default 1, fails int not null default 0, created int not null);
  create index jobs_next on jobs(enabled, next_at);
  create table fires(job_id text not null, slot int not null, state text not null, started int not null, ended int, owner text not null, note text, primary key(job_id, slot)) without rowid;
  create table nudges(id text primary key, topic_key text not null unique, level text not null, text text not null, status text not null, created int not null);
  create table mcp_servers(id text primary key, name text not null, config text not null, enabled int not null default 0, approved_hash text, state text, created int not null);
  create table mcp_tools(server_id text not null references mcp_servers(id) on delete cascade, name text not null, hash text not null, risk int not null default 2, enabled int not null default 1, primary key(server_id, name)) without rowid;
  ` },
  { id: 'swarm-1', sql: `
  create table missions(id text primary key, goal text not null, finish_test text, plan text, budget text not null, spent text not null, state text not null, answer text, error text, conversation_id text, created int not null, deadline int not null, ended int);
  create table agents(id text primary key, mission_id text not null references missions(id) on delete cascade, parent_id text, name text not null, task text not null, state text not null, doing text, tokens int not null default 0, labels text, result text, error text, started int, ended int);
  create index agents_mission on agents(mission_id);
  create table steps(id text primary key, mission_id text not null references missions(id) on delete cascade, agent_id text, key text not null, effect text not null, state text not null, out text, unique(mission_id, key));
  create table skills(name text not null, version int not null, kind text not null, description text not null, source text not null, state text not null, sha text not null, manifest text not null, untrusted int not null default 0, created int not null, approved_at int, last_used int, primary key(name, version)) without rowid;
  ` },
  { id: 'voice-1', sql: `
  create table speech_log(id text primary key, turn_id text, text text not null, heard int not null default 0, ts int not null);
  ` },
  { id: 'screen-1', sql: `
  /* controls the owner chose to trust, and saved steps for commands that worked before */
  create table trusted_controls(key text primary key, label text not null, created int not null, last_used int) without rowid;
  create table macros(name text primary key, phrase text not null, steps text not null, sha text not null, uses int not null default 0, last_used int, created int not null) without rowid;
  create table screen_timings(id integer primary key, ts int not null, command text not null, lane text not null, ms real not null, ok int not null);
  ` },
  /* Older sessions were kept in a cookie, which other local programs could read. They end here; one "npm start" opens a new page. Nothing else changes. */
  { id: 'core-2', sql: 'delete from auth_sessions' },
  /* the steps and changes on a question card, so they are still there after the page is opened again */
  { id: 'core-3', sql: 'alter table approvals add column extra text' },
  /* page and server now prove to each other that they know the session key; the old rows cannot do that */
  { id: 'core-4', sql: 'delete from auth_sessions; alter table auth_sessions add column sealed text' },
  /* one row per thing asked (server/journal). Deleting a chat takes its rows with it. journal_days keeps only numbers of the days whose rows are gone. */
  { id: 'journal-1', sql: `
  create table journal(id text primary key, ts int not null, day text not null, source text not null, own int not null, text text not null, key text not null, way text not null, result text not null, reason text not null default '', fault text not null default '', ms int not null, waited int not null default 0, slow int not null default 0, steps text not null default '[]', apps text not null default '', speech text, again text, again_text text, version text not null, run_id text, conversation_id text, mission_id text);
  create index journal_ts on journal(ts); create index journal_day on journal(day); create index journal_key on journal(key, ts); create index journal_chat on journal(conversation_id); create index journal_mission on journal(mission_id);
  create table journal_days(day text not null, version text not null, way text not null, asked int not null, done int not null, failed int not null, unclear int not null, slow int not null, spoken int not null, again int not null, ms int not null, primary key(day, version, way)) without rowid;
  create trigger journal_chat_gone after delete on conversations begin delete from journal where conversation_id=old.id; end;
  ` },
];
