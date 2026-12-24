-- Jarvis database, version 1. Copy to server/db/schema.sql. Every statement may run again safely.
-- Times are epoch milliseconds. JSON columns hold the shapes named in shared/contracts.ts.
-- Secrets never go here in plain text: only the encrypted blobs in `secrets`.
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
PRAGMA secure_delete = ON;

CREATE TABLE IF NOT EXISTS kv (            -- 'schema', 'halted', 'mode', 'host_id', 'audit_head'
  k TEXT PRIMARY KEY, v TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS settings (      -- one row per top-level key of Settings
  k TEXT PRIMARY KEY, v TEXT NOT NULL CHECK (json_valid(v))
) STRICT;
CREATE TABLE IF NOT EXISTS secrets (       -- DPAPI or AES-GCM blob; `bound` is mixed into the encryption
  ref TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('windows','key-file')), bound TEXT NOT NULL DEFAULT '', blob BLOB NOT NULL, updated INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (      -- owner's browser tabs; only the hash of the token
  token_hash TEXT PRIMARY KEY, created INTEGER NOT NULL, last_seen INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS providers (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, dialect TEXT NOT NULL, base_url TEXT NOT NULL,
  net TEXT NOT NULL CHECK (net IN ('public','loopback','lan')), key_ref TEXT, key_last4 TEXT,
  enabled INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL DEFAULT 'untested', state_text TEXT NOT NULL DEFAULT '',
  models TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(models)), created INTEGER NOT NULL
) STRICT;

-- chats and runs ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', incognito INTEGER NOT NULL DEFAULT 0,
  untrusted INTEGER NOT NULL DEFAULT 0, private INTEGER NOT NULL DEFAULT 0, urls TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(urls)),
  summary TEXT, summary_upto TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS missions (
  id TEXT PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, goal TEXT NOT NULL, done_when TEXT NOT NULL, owner_words TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('planning','running','needs-owner','paused','done','partial','failed','stopped')), why TEXT,
  budget TEXT NOT NULL CHECK (json_valid(budget)), spent TEXT NOT NULL DEFAULT '{"tokens":0,"toolCalls":0}' CHECK (json_valid(spent)),
  report TEXT CHECK (report IS NULL OR json_valid(report)), started INTEGER NOT NULL, deadline INTEGER NOT NULL, ended INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('chat','worker','job','protocol','learn','screen')),
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, parent_id TEXT, mission_id TEXT REFERENCES missions(id) ON DELETE CASCADE, agent_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('running','waiting','done','stopped','budget','loop','error','interrupted')), why TEXT,
  owner_words TEXT NOT NULL DEFAULT '', model TEXT, steps INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, started INTEGER NOT NULL, ended INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS runs_state ON runs(state); CREATE INDEX IF NOT EXISTS runs_chat ON runs(chat_id, started);
CREATE TABLE IF NOT EXISTS messages (      -- what the owner sees
  n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, run_id TEXT,
  role TEXT NOT NULL CHECK (role IN ('owner','assistant','notice')), origin TEXT NOT NULL CHECK (origin IN ('owner','pasted','assistant','tool','outside','system')),
  text TEXT NOT NULL, extra TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra)), -- images, tools, sources, via
  state TEXT NOT NULL CHECK (state IN ('writing','done','interrupted','error')), at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS messages_chat ON messages(chat_id, n);
CREATE TABLE IF NOT EXISTS turns (         -- what the model sees: Turn as JSON, in order
  n INTEGER PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, run_id TEXT NOT NULL, message_id TEXT, turn TEXT NOT NULL CHECK (json_valid(turn)), at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS turns_chat ON turns(chat_id, n);
CREATE TABLE IF NOT EXISTS artifacts (     -- long tool results, kept as files in <data>/artifacts
  id TEXT PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, run_id TEXT NOT NULL, file TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL,
  untrusted INTEGER NOT NULL, private INTEGER NOT NULL, at INTEGER NOT NULL
) STRICT;

-- safety ----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY, digest TEXT NOT NULL, run_id TEXT NOT NULL, chat_id TEXT NOT NULL, tool TEXT NOT NULL, args TEXT NOT NULL, card TEXT NOT NULL CHECK (json_valid(card)),
  consequence TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('pending','approved','denied','expired','cancelled','used')),
  created INTEGER NOT NULL, expires INTEGER NOT NULL, decided INTEGER, via TEXT CHECK (via IS NULL OR via IN ('click','key','voice'))
) STRICT;
CREATE INDEX IF NOT EXISTS approvals_state ON approvals(state);
CREATE TABLE IF NOT EXISTS grants (
  id TEXT PRIMARY KEY, tool TEXT NOT NULL, scope TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, UNIQUE (tool, scope)
) STRICT;
CREATE TABLE IF NOT EXISTS undo (
  id TEXT PRIMARY KEY, tool TEXT NOT NULL, title TEXT NOT NULL, data TEXT NOT NULL CHECK (json_valid(data)), run_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'ready' CHECK (state IN ('ready','used','failed')), at INTEGER NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS audit (         -- each row holds the SHA-256 of itself and the row before
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL, run_id TEXT, tool TEXT NOT NULL, args TEXT NOT NULL, risk INTEGER NOT NULL, decision TEXT NOT NULL,
  reason TEXT NOT NULL, outcome TEXT NOT NULL, ms INTEGER, prev TEXT NOT NULL, hash TEXT NOT NULL
) STRICT;
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'the log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'the log is append-only'); END;
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0, calls INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, provider, model)
) STRICT;

-- memory ----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS memories (
  n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, area TEXT NOT NULL CHECK (area IN ('about','preferences','people','routines','projects','corrections')),
  text TEXT NOT NULL, quote TEXT NOT NULL, source_msg TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('active','proposed','superseded','archived')),
  importance INTEGER NOT NULL DEFAULT 5 CHECK (importance BETWEEN 1 AND 10), pinned INTEGER NOT NULL DEFAULT 0, superseded_by TEXT, uses INTEGER NOT NULL DEFAULT 0, last_used INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS memories_state ON memories(state); CREATE INDEX IF NOT EXISTS memories_next ON memories(superseded_by);
CREATE TABLE IF NOT EXISTS forgotten (     -- hashes only, so the same thing is not learned again
  quote_hash TEXT PRIMARY KEY, at INTEGER NOT NULL
) STRICT;
CREATE VIRTUAL TABLE IF NOT EXISTS mem_fts USING fts5(text, area, content='memories', content_rowid='n', tokenize='porter unicode61 remove_diacritics 2');
CREATE VIRTUAL TABLE IF NOT EXISTS mem_tri USING fts5(text, content='memories', content_rowid='n', tokenize='trigram'); -- Chinese, Hindi word parts, typing errors
CREATE TRIGGER IF NOT EXISTS mem_ai AFTER INSERT ON memories BEGIN
  INSERT INTO mem_fts(rowid, text, area) VALUES (new.n, new.text, new.area); INSERT INTO mem_tri(rowid, text) VALUES (new.n, new.text); END;
CREATE TRIGGER IF NOT EXISTS mem_ad AFTER DELETE ON memories BEGIN
  INSERT INTO mem_fts(mem_fts, rowid, text, area) VALUES ('delete', old.n, old.text, old.area); INSERT INTO mem_tri(mem_tri, rowid, text) VALUES ('delete', old.n, old.text); END;
CREATE TRIGGER IF NOT EXISTS mem_au AFTER UPDATE OF text, area ON memories BEGIN
  INSERT INTO mem_fts(mem_fts, rowid, text, area) VALUES ('delete', old.n, old.text, old.area); INSERT INTO mem_tri(mem_tri, rowid, text) VALUES ('delete', old.n, old.text);
  INSERT INTO mem_fts(rowid, text, area) VALUES (new.n, new.text, new.area); INSERT INTO mem_tri(rowid, text) VALUES (new.n, new.text); END;
CREATE VIRTUAL TABLE IF NOT EXISTS msg_fts USING fts5(text, content='messages', content_rowid='n', tokenize='porter unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS msg_ai AFTER INSERT ON messages BEGIN INSERT INTO msg_fts(rowid, text) VALUES (new.n, new.text); END;
CREATE TRIGGER IF NOT EXISTS msg_ad AFTER DELETE ON messages BEGIN INSERT INTO msg_fts(msg_fts, rowid, text) VALUES ('delete', old.n, old.text); END;
CREATE TRIGGER IF NOT EXISTS msg_au AFTER UPDATE OF text ON messages BEGIN INSERT INTO msg_fts(msg_fts, rowid, text) VALUES ('delete', old.n, old.text); INSERT INTO msg_fts(rowid, text) VALUES (new.n, new.text); END;

-- time, missions, protocols ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, when_json TEXT NOT NULL CHECK (json_valid(when_json)), do_json TEXT NOT NULL CHECK (json_valid(do_json)), owner_words TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1, level INTEGER NOT NULL DEFAULT 3 CHECK (level BETWEEN 0 AND 4), grace_ms INTEGER NOT NULL DEFAULT 3600000,
  delivery TEXT NOT NULL CHECK (delivery IN ('at_least_once','at_most_once')), next_at INTEGER, fails INTEGER NOT NULL DEFAULT 0, watch_state TEXT, created INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS jobs_due ON jobs(enabled, next_at);
CREATE TABLE IF NOT EXISTS fires (
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, slot INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('started','retry','done','failed','missed','interrupted')),
  boot_id TEXT NOT NULL, text TEXT, started INTEGER NOT NULL, ended INTEGER, PRIMARY KEY (job_id, slot)
) STRICT;
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY, mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('lead','worker','checker')), task TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued','thinking','using-tool','waiting','done','failed','stopped')), doing TEXT NOT NULL DEFAULT '', tokens INTEGER NOT NULL DEFAULT 0, tools INTEGER NOT NULL DEFAULT 0, started INTEGER, ended INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS agents_mission ON agents(mission_id);
CREATE TABLE IF NOT EXISTS steps (         -- mission journal: 'done' steps are replayed after a restart
  mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE, key TEXT NOT NULL, effect TEXT NOT NULL CHECK (effect IN ('none','outside')), state TEXT NOT NULL CHECK (state IN ('started','done')), out TEXT, at INTEGER NOT NULL, PRIMARY KEY (mission_id, key)
) STRICT;
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY, topic TEXT NOT NULL, level INTEGER NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, origin TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(origin)), at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0, spoken INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE IF NOT EXISTS protocols (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, phrases TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(phrases)), steps TEXT NOT NULL CHECK (json_valid(steps)), read_back INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS screen_macros ( -- learned shortcuts; approvals are never stored
  id TEXT PRIMARY KEY, said TEXT NOT NULL UNIQUE, pattern TEXT NOT NULL, slots INTEGER NOT NULL, lines TEXT NOT NULL CHECK (json_valid(lines)), uses INTEGER NOT NULL DEFAULT 0, bad INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL
) STRICT;
INSERT INTO kv(k, v) VALUES ('schema', '1') ON CONFLICT(k) DO NOTHING;
