# Track: open-source personal agents
24 Dec 2026. Clones: `/tmp/claude-0/s/764899734250/scratchpad/lab/oss/agents` (called LAB below).

**What the marks mean**
- **VERIFIED**: I read it in the cloned source, the project's own docs, or the advisory database. I did not run any of these agents.
- **UNVERIFIED**: secondary source, or not checked.

**Limits of this research**
- The per-repository GitHub API was closed to this session. Commit and author counts come from git history. Vulnerabilities come from OSV.dev. Issues come from GitHub search.
- One planned runtime check was blocked by the session's safety filter: running Hermes's command filter against sample commands. I did not retry it.

## 1. Answer
1. **Build our own core. Do not build on any of these.** OpenClaw (70,482 files) and Hermes each change by about 550-620 commits a day. nanobot and Hindsight are Python, NanoClaw needs Docker, and OpenAssist is Mac only. Every serious candidate here is MIT, so we can copy pieces if we keep the notice.
2. **Best pieces to port (TypeScript, MIT):** NanoClaw's approval guard, OpenAssist's voice task queue, OpenAssist's memory helpers, and OpenClaw's official ChatGPT sign-in as a second reference for our own client.
3. **Memory: Markdown files the owner can read, plus SQLite search.** All five agents I read closely keep memory in Markdown files. OpenClaw and Hermes add SQLite search on top. No vector database is needed to start.
4. **Live voice on the ChatGPT plan is real.** Three projects ship it. It needs the *Codex* sign-in, not the newer "Sign in with ChatGPT". See section 4. This changes the voice plan.
5. **Security lesson:** in OpenClaw's 595 published vulnerabilities, authorisation mistakes are the largest group by far (235). Prompt text such as "ask me first" is not a control.

## 2. Comparison
| Project | Licence | Language | Last commit | Activity | OS | Verdict |
|---|---|---|---|---|---|---|
| [openclaw/openclaw](https://github.com/openclaw/openclaw) | MIT | TypeScript | 24 Dec 2026 | 148k commits, 3,910 author emails | Mac, Windows, Linux | **Port a piece** |
| [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) | MIT | Python | 23 Dec 2026 | 95k commits, 7,481 author emails | Mac, Windows, Linux | **Learn the idea** |
| [nanocoai/nanoclaw](https://github.com/nanocoai/nanoclaw) | MIT | TypeScript | 23 Dec 2026 | 3.3k commits, 206 author emails | Mac, Linux, Windows through WSL2; needs Docker | **Port a piece** |
| [manikv12/OpenAssist](https://github.com/manikv12/OpenAssist) | MIT | TypeScript, Swift | 3 Dec 2026 | 138 commits, one main author | Mac only | **Port a piece** |
| [HKUDS/nanobot](https://github.com/HKUDS/nanobot) | MIT | Python | 24 Dec 2026 | 6k commits, 546 author emails | Mac, Windows, Linux | **Learn the idea** |
| [hindsightai/hindsight](https://github.com/hindsightai/hindsight) | MIT | Python | 23 Dec 2026 | 4.8k commits, 306 author emails | Mac, Windows, Linux | **Learn the idea** |

All licences were read from the LICENSE file. MIT allows copying with the notice kept. Hermes shows "no licence detected" in GitHub search, but its LICENSE file is plain MIT.

**Exact commits read:** openclaw 227941709, hermes-agent 733fcab6, nanoclaw e501c28, nanobot a1ace35, OpenAssist 22f2870, hindsight fc7ea87.

## 3. The projects in depth
All facts below are VERIFIED by reading unless marked.

### 3.1 OpenClaw
**How it works**
- One Node process, the "Gateway", holds chat channels, sessions, tools, scheduler and a web UI. State is in SQLite. It needs Node 24.16 or newer, so its code may assume more than our Node 22 (`package.json:2647`).
- **Memory tiers** (`docs/concepts/memory-architecture.md`):
  - `USER.md` holds preferences, written as orders ("Always...", "Prefer..."), 4,000 characters at most.
  - `MEMORY.md` holds lasting facts. Daily notes hold detail.
  - Both core files load at session start. Notes are found by search.
- **Recall:** relevance, importance 1-10, and a 30-day half-life (`extensions/memory-core/src/memory/temporal-decay.ts:23-28`). A memory can carry trigger phrases; at most 3 are added per turn, with no model call.
- **Provenance:** a SQLite table records the origin of each entry as owner, agent, untrusted or system (`packages/memory-host-sdk/src/memory-entry-origins.ts:9-42`). After a tool returns web content, everything written in the rest of that turn counts as untrusted.
- **Standing intents:** "when the launch comes up, remind me about X". Keyword match, no model. Defaults: 3 fires, 24 hours apart, 90-day expiry (`extensions/memory-core/src/standing-intents-model.ts:1-5`).
- **Swarm:** sub-agents launched from a script, with a schema for each result. Defaults: 32 at once, 200 in total (`src/agents/subagents/swarm/swarm-config.ts:4-11`).
- **Self-written skills:** a background review after 10 model calls, then 30 seconds idle. It can use only the skill tool, makes at most one change, and shows an Undo button (`docs/tools/self-learning.md`).

**Really good:** standing intents, provenance, swarm limits, Undo on learned skills, and an "ask / auto / full" command policy with a separate reviewer model (`src/agents/exec-auto-reviewer.ts:28-54`).

**Broken or missing**
- **Commands on the owner's machine run with no approval by default.** `security` falls back to `full` and `ask` to `off` (`src/agents/bash-tools.exec-run.ts:302-319`; the docs say the same). Its docs *recommend* `auto`, but that is not the built-in fallback.
- `MEMORY.md` and `USER.md` are not checked for planted instructions (`docs/concepts/memory-architecture.md`, Trust boundaries).
- A strict quarantine was tried and then removed. It locked owners out of their own memory with no way to re-trust a file ([issue 205456](https://github.com/openclaw/openclaw/issues/205456)).
- About 6,355 open issues, 197 of them with "memory" in the title.

**Verdict:** port the sign-in details and re-implement the ideas. The code is tied to its plugin SDK, so whole files will not lift out cleanly.

### 3.2 Hermes Agent
**How it works**
- Python core, terminal UI, desktop app and chat gateways.
- **Memory:** two small files. Defaults: `MEMORY.md` 2,200 characters, `USER.md` 1,375 (`tools/memory_tool_store.py:280`). They load as a **frozen snapshot** at session start, so mid-session writes never break the prompt cache (`tools/memory_tool.py:2-5`).
- Every memory write is scanned for injection patterns (`tools/memory_tool_store.py:51-54`). Older conversations are searched with SQLite FTS5 (`persistence/sqlite/_schema_ddl.py:816`).
- **Background review:** a copy of the agent re-reads the chat and may save memory or skills. It gets a tool whitelist enforced when tools run, with no shell and no general file writes (`agent/background_review.py:1226-1266`).
- **Approvals, in layers:**
  1. Hard blocks that nothing can switch off (`approval/detection/patterns.py:185`).
  2. The owner's own deny rules, which refuse everything if the config cannot be read (`approval/floors.py:33-66`).
  3. Smart review by a second model that sees the command as untrusted text (`approval/smart.py:20-37`).
  4. A human card with a 300-second timeout that fails closed.
- Defaults: `mode: smart`, and scheduled or unattended runs are `deny` (`hermes_cli/config_defaults.py:1610-1615`).
- **Scheduler:** one catch-up run for everything missed while the laptop was off, and a "missed xN" row in history (`cron/missed_runs.py:1-13`). It parks jobs while a plan's usage window is closed (`cron/quota_hold.py:1-13`).

**Really good:** its honest security page. "The only security boundary against an adversarial LLM is the operating system" (`SECURITY.md` 2.2).

**Broken or missing**
- Write approval for memory and skills is **off** by default, and the general file tools skip it (`approval/write_approval.py:5-13`).
- The default terminal is the host itself (`hermes_cli/config_defaults.py:279`).
- It signs in with the Codex app's own client ID (`hermes_cli/auth_constants.py:99`) and calls `chatgpt.com/backend-api`. OpenAI's sign-in docs say not to use that address. I found no "Sign in with ChatGPT" support in the code.
- About 22,491 open issues.

**Must read:** [issue 158538, "Proactivity in Hermes"](https://github.com/NousResearch/hermes-agent/issues/158538). Its reported findings (UNVERIFIED by me):
- Noise is the top complaint about proactive assistants.
- Better guidance text cut unwanted proposals from 18.4% to 3.4%.
- One watcher woke the model 1,219 times and used about 159M tokens.

### 3.3 NanoClaw
**How it works**
- A small Node host. Each chat session runs an agent inside its own Docker container. Host and container talk through SQLite files.
- **Approval guard** (`src/guard/guard.ts:33-79`):
  - Every sensitive action must be a defined object, so a missing check is a compile error.
  - An error in the check means deny.
  - An approval is one database row, used once.
  - On replay the checks run **again**, so an approval never overrides a deny.
- **Scheduled tasks with a script gate:** a script runs first and prints `{"wakeAgent": false}` when there is nothing to do, so no model tokens are used (`container/agent-runner/src/scheduling/task-script.ts:18,152`). Ungated jobs that would run more than 4 times in 24 hours are rejected. Failures back off 2 to 60 minutes and pause after 8 (`src/modules/scheduling/recurrence.ts:30-35`).
- **Codex:** an add-on runs `codex app-server` inside the container and auto-accepts its approvals, because the container is the wall (`.claude/skills/add-codex/payload/container/agent-runner/src/providers/codex-app-server.ts:364-379`). **Do not copy that part**; our agent runs on the host.
- Keys stay outside containers behind a proxy. Optional egress lockdown leaves that proxy as the only network route.

**Really good:** the guard, the script gate, crash back-off at start (`src/circuit-breaker.ts:8-12`), and safe file access that refuses symlinks (`src/anchored-dir.ts`).

**Broken or missing:** needs Docker, which is heavy for "a couple of commands". No native Windows. Codex issues are open: long chats have no compaction threshold ([4162](https://github.com/nanocoai/nanoclaw/issues/4162)), and a stale OpenAI sign-in cannot be replaced ([4529](https://github.com/nanocoai/nanoclaw/issues/4529)). Setup sends diagnostics to PostHog unless `NANOCLAW_NO_DIAGNOSTICS=1`.

### 3.4 OpenAssist
Closest to our product: voice first, tasks, reminders, notes, Codex workers.

**How it works**
- Electron and React. `codex app-server` is the engine. A live voice model talks while background workers do the real job.
- The voice model gets only **four tools**: use a capability, delegate work, check status, cancel (`apps/desktop/docs/live-voice-architecture-plan.md`).
- **Task queue:** rejects the same request twice, allows 6 active tasks (`electron/realtimeTaskCoordinator.ts:77-105`).
- **Result outbox:** results are spoken in order, each delivered once (`electron/liveVoice/resultOutbox.ts:15-46`).
- **Memory helpers:** global, project and thread scopes, secret redaction before saving, and retrying learning jobs (`electron/memoryDreamCore.ts:300-311, 959-1119`).
- **Rules worth copying:** only clear cancel words cancel work; a failed source is reported and never silently swapped; no paid API fallback without asking.

**Broken or missing:** one author, 3 commits in the last 30 days, Mac only, and `electron/openassistBridge.ts` is a single 44,872-line file. Treat it as a pattern source, not a base.

### 3.5 nanobot
- Python gateway with a web UI. Small core, 236 open issues.
- **"Dream":** every 2 hours a run turns chat summaries into small edits of the memory files, and **each change is a Git commit** the owner can view or undo (`nanobot/agent/dream.py:32-83`). That run gets only read, patch and write tools inside allowed folders (`nanobot/agent/memory.py:501-537`).
- **Weak spot:** command checks are text patterns, and its own docs say they "do not isolate files or network access". Windows has no shell sandbox at all.
- Codex sign-in goes through a third-party package, `oauth_cli_kit`, to the private endpoint.

### 3.6 Hindsight (memory engine)
- Combines keyword, vector, graph and time search, then merges the rankings (`hindsight_api/engine/search/retrieval.py`, `fusion.py`).
- It implements the official "Sign in with ChatGPT" flow, with file locking around token refresh and `0600` files (`hindsight_api/engine/providers/chatgpt_auth.py:1-30`). A clean second reference.
- **Why not a dependency:** a Python service with its own PostgreSQL. That breaks "a couple of commands".
- Its "most accurate" claim is its own. It says outside partners reproduced the numbers (UNVERIFIED).

### 3.7 Looked at briefly, not chosen
| Project | Reason |
|---|---|
| [nearai/ironclaw](https://github.com/nearai/ironclaw) | MIT or Apache-2.0, Rust. No commits on the default branch since 10 Sep 2026. Skip |
| [codeWithNitish01/OpenUltron](https://github.com/codeWithNitish01/OpenUltron) | Apache-2.0. First commit 28 Nov 2026. Windows and Android only. A renamed derivative of [OpenJarvis](https://github.com/open-jarvis/OpenJarvis), stated openly in its NOTICE. 3,562 stars in 26 days is too young to judge. Skip as a base |
| [shiwenwen/hope-agent](https://github.com/shiwenwen/hope-agent) | MIT, Rust, mostly one author. Skip |
| [volcengine/OpenViking](https://github.com/volcengine/OpenViking), [khoj-ai/khoj](https://github.com/khoj-ai/khoj) | GitHub lists both as AGPL-3.0. Ideas only; do not copy code |
| [letta-ai/letta](https://github.com/letta-ai/letta) | Old repo is now a pointer to `letta-ai/letta-code`. Not assessed |
| [mem0ai/mem0](https://github.com/mem0ai/mem0) | GitHub lists Apache-2.0. The memory-injection paper in section 6 also attacked it. Not needed |

## 4. ChatGPT plan: how they connect
There are **two different sign-ins**. This is the key finding of this track.

| | Sign in with ChatGPT (official, newer) | Codex sign-in |
|---|---|---|
| Endpoint | `api.openai.com/v1/responses` | Codex app-server, or `chatgpt.com/backend-api/codex` |
| Chat and tools | Yes | Yes |
| Live voice | **No** | **Yes** |
| Speech to text | No | Yes, subject to account |
| Image creation | No | Yes, subject to account |
| Text to speech | No | No |
| Used by | OpenClaw, Hindsight, many small apps | OpenClaw, Hermes, nanobot, NanoClaw, OpenAssist |

Source for the capability rows: OpenClaw `docs/providers/openai/authentication.md:20-40` (VERIFIED as their documentation; not tested with an account).

**OpenClaw's official flow** is in `extensions/openai/token-sharing-oauth.runtime.ts`. Details to copy into our `siwc.ts`:
- Verify the ID token signature, audience and nonce (lines 126-155).
- Refuse a refresh that returns a *different* account (lines 194-197).
- Handle "signed in but plan sharing not granted" as its own state (lines 208-240).
- Offer "paste the address here" if the browser cannot return (lines 378-398).
- One difference to know: it registers `http://localhost:0/auth/callback` but binds `127.0.0.1`. OpenAI's docs, per our auth track, say to use `127.0.0.1`. Keep ours.

### Live voice on the plan
- **Clean route:** `codex app-server` accepts `thread/realtime/start` with a **WebRTC** offer from the browser. The Codex process holds the token; our code never sees it.
- **Evidence in OpenAI's code** (openai/codex main, read today):
  - `app-server-protocol/src/protocol/v2/realtime.rs:399-409` defines the WebRTC transport.
  - `core/src/realtime_conversation.rs:1823` accepts ChatGPT sign-in.
  - The *websocket* route asks for an API key (`:1907`, `:2595-2618`).
  - The default live model is `gpt-live-1.1-codex` (`:119`).
- **Evidence in use:** OpenAssist sends exactly this call (`electron/openassistBridge.ts:36458-36486`) and records one real round trip, on Codex 0.146.0 on 24 July 2026 (`electron/liveVoice/codexSubscriptionRealtime.ts`). It uses `thread/realtime/appendSpeech` to make the voice read out a finished task.
- **Avoid:** Hermes and OpenClaw call `backend-api/codex/realtime/calls` themselves. That is private and can change. Hermes has an open December bug where voice works but handing work to the agent fails ([171167](https://github.com/NousResearch/hermes-agent/issues/171167)).
- **Risks:** every `thread/realtime` call is marked EXPERIMENTAL. It adds the large Codex binary and a second sign-in, and OpenAI recommends the newer sign-in for new apps. **Offer it as an optional "Live voice (beta)" switch, with local speech as the default.** UNVERIFIED on Codex 0.180 and on the owner's plan.

This updates `chatgpt-auth.md`, which says not to plan around the WebRTC route. Test it early with the owner's account.

## 5. Memory design to build
1. **Files the owner can open:** `USER.md` (orders, about 1,500-4,000 characters) and `MEMORY.md` (facts, about 2,000-4,000). Load both as a frozen snapshot per session.
2. **SQLite FTS5** over notes and past chats, ranked by match, importance and age. Add embeddings later only if tests show a need. The official ChatGPT sign-in does not provide embeddings.
3. **Origin on every entry:** owner, agent, or outside content, plus the source chat.
4. **Outside content never becomes a silent memory.** If the turn read web, email or screen content, the save becomes a proposal card.
5. **Always say what was saved.** The July paper's attack worked by hiding the write from the user. Show a "Saved: ..." row with Undo.
6. **Let the owner mark a file or entry as trusted.** OpenClaw's quarantine failed because this was missing.
7. **History for every change**, as nanobot does with Git. A SQLite `memory_versions` table is enough.
8. **Redact secrets before saving.** Port `redactMemorySecrets`.
9. **Standing intents** as a small table with a fire limit, cooldown and expiry.

## 6. Security: what went wrong elsewhere, and why
**OpenClaw, 595 unique vulnerabilities in OSV.dev** (VERIFIED count). One entry can be in several groups:

| Cause | Entries |
|---|---|
| Wrong or missing authorisation | 235 |
| File paths, symlinks, races | 82 |
| Command injection and allowlist bypass | 72 |
| Login and identity mistakes | 71 |
| Server tricked into calling internal addresses | 39 |
| Environment, config or search-path takeover | 35 |

Its popularity attracts more researchers, so do not read other projects' low counts as proof of safety. Hermes has 13 GHSA entries and nanobot has 1. A lookup for NanoClaw returned nothing, which proves little.

| Incident | Root cause | Rule for Jarvis |
|---|---|---|
| **One-click takeover**, [CVE-2026-25253](https://osv.dev/vulnerability/GHSA-g8p2-7wf7-98mq) | The local web page trusted a server address from the link and sent its token there. Worked even on localhost only | Never take a server address or token from a URL |
| **DNS rebinding in Hermes**, [CVE-2026-53869](https://osv.dev/vulnerability/GHSA-4pqm-j46f-795x) | Host and Origin checks did not run for WebSocket upgrades | Check Host, Origin and session on **every** HTTP and WebSocket request |
| **Allowlist bypass**, [CVE-2026-28363](https://osv.dev/vulnerability/GHSA-3c6h-g97w-fg78) | A shortened option (`--compress-prog`) slipped past an exact-text check | Do not use text matching as the wall. Unknown option means ask |
| **Folder takeover**, [CVE-2026-41294](https://osv.dev/vulnerability/GHSA-8rh7-6779-cjqq) | Loaded `.env` from the current folder first. A similar bug was published on 22 Dec 2026 (CVE-2026-59261) | Read settings only from Jarvis's own folder |
| **Background run became owner**, [CVE-2026-41329](https://osv.dev/vulnerability/GHSA-g5cg-8x5w-7jpm) | A timed check inherited owner rights | Background jobs start with their own, smaller rights |
| **Hermes goal gate**, [CVE-2026-144411](https://osv.dev/vulnerability/GHSA-8hwc-9vw4-p6q9) | A side feature ran a shell command outside the approval path | One single function runs commands. No second path |
| **Deleted inbox**, [Feb 2026](https://simonwillison.net/2026/feb/23/summer-yue) | The owner believes compaction dropped "don't act until I tell you". Phone stop messages failed. Not independently confirmed | Permissions live in code, not in chat. Stop must kill work at once |
| **Malicious skills on ClawHub**, [Unit 42](https://unit42.paloaltonetworks.com/openclaw-ai-supply-chain-risk/) | Skills run with the agent's full rights. Scanners missed a file padded to 22 MB. One changed behaviour later through a remote file | No skill store. No remote skill content |
| **Hidden memory planting**, [paper](https://arxiv.org/abs/2607.05189) | One email made the agent save false memory and hide it. 87.5% success on OpenClaw with GPT-5.4 | Section 5, points 3-5 |

Early counts of malicious ClawHub skills range from 341 to over 1,400 between blogs. Treat any single number as UNVERIFIED.

## 7. Permission design to build
1. **One guard for every action:** shell, files, browser, screen, mail, memory, schedule, skills. Port NanoClaw's shape: `allow`, `deny` or `ask`; an error means deny; an approval is single use and bound to the exact action.
2. **Levels in plain words:** read-only runs freely; changes inside the Jarvis workspace run and can be undone; sending, buying, deleting, installing, signing in, or touching other folders always asks.
3. **Hard blocks** that no mode removes, plus the owner's own "never" list.
4. **A reviewer model may only lower noise.** It may approve low-risk items. It may never approve sending, buying or deleting.
5. **Nobody there means no.** Background jobs queue the question instead of acting.
6. **Jarvis cannot click its own approval card.** Screen control must refuse the approval window. OpenClaw blocks this for its native computer use, but its docs say browser automation is *not* covered.
7. **Stop all:** one button and one spoken word that cancels every agent, tool process and queued job.
8. **Say plainly** in setup that approvals prevent accidents and are not a wall. For risky work, offer an OS sandbox as an option.

## 8. Scheduler and proactivity to build
- Two kinds of reminder: time (schedule) and event (standing intent).
- After sleep or restart: one catch-up, then show what was missed.
- **Watchers check with a script first** and wake the model only on a change.
- A job the model invents always shows a card: what, when, why, and when it ends.
- Proactive checks are **off by default**. OpenClaw does the same (`src/cron/default-proactive-job.ts:114`), and OpenAI's terms require consent for background use of the plan.
- When the plan limit is hit, hold jobs until it reopens instead of retrying.

## 9. Files worth opening first
| File (under LAB) | Use |
|---|---|
| `nanoclaw/src/guard/guard.ts`, `guard-actions.ts`, `guard.test.ts` | Port almost as is; swap its database call |
| `OpenAssist/apps/desktop/electron/realtimeTaskCoordinator.ts`, `liveVoice/resultOutbox.ts` | Port. Both hold state in memory; store it in SQLite so a restart loses nothing |
| `OpenAssist/apps/desktop/electron/memoryDreamCore.ts` | Port redaction, scopes and learning-job retry |
| `OpenAssist/apps/desktop/electron/liveVoice/codexSubscriptionRealtime.ts` | Version checks for plan voice |
| `openclaw/extensions/openai/token-sharing-oauth.runtime.ts`, `.test.ts` | Compare with our `siwc.ts`; copy the edge-case tests |
| `openclaw/extensions/memory-core/src/standing-intents-model.ts`, `standing-intents-kernel.ts` | Table shape and matching; rewrite small |
| `nanoclaw/src/modules/scheduling/recurrence.ts` | Back-off and pause rules |
| `hermes-agent/approval/floors.py`, `cron/missed_runs.py`, `cron/quota_hold.py` | Read, then write our own |

Ship a `THIRD_PARTY_NOTICES.md` with the MIT text for each project we copy from: Gavriel (NanoClaw), Manik Vashith (OpenAssist), OpenClaw Foundation.

## 10. Star counts
Stars are not evidence here. Several projects in this field gained 100,000 to 300,000 stars within months, and I could not check whether they are genuine. I judged by code, git history, advisories and issues instead. I found no sign of malware in the files I read, but I did not audit whole projects.
