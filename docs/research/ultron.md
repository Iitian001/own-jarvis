# Track: Ultron and the lesser-known Stark/Marvel AIs

Date: 24 Dec 2026. Hands-on work: `/tmp/claude-0/s/764899734250/scratchpad/lab/ultron/proto`.
Labels: **V** = VERIFIED (I ran it, or read it in the source named). **U** = UNVERIFIED. **P** = my proposal, not a fact.
Fan wikis are the best source there is for much of the fiction. "V" on a wiki row means "the wiki says so", not that I checked the film or comic.

## 1. The answer in short

1. **Build "Swarm" as a flagship feature.** One coordinator, 3 to 6 scouts by default, a live view, and a budget the owner can see. I built a working version: 6 scouts, a real (tiny, local) language model, real web pages, a live view in the browser, one approval, and a stop button. It ran end to end.
2. **Ultron's powers are safe when four things sit outside the model, in ordinary code:** a budget meter, a permission broker, a kill switch and an audit log. The model can never call or change any of them.
3. **Self-improvement is limited to new skills**, shown to the owner, tested, and switched on by the owner. Never to Jarvis's own core code, rules, budgets or approvals.
4. **Do not oversell self-written skills.** The first version of SkillsBench found that self-generated skills gave no benefit on average. Skills earn their place by passing a before/after check.
5. **Run our own orchestrator** and do not depend on OpenAI's hosted multi-agent option. The ChatGPT-plan route rejects it, and also rejects the output cap, so Jarvis must do the counting and stopping.
6. **Use the cheap model for scouts.** GPT-6 Luna costs 1/20 of GPT-6.2 Sol per token in credits.
7. **Two security traps found in the lab.** Node 22's permission mode does not block the network. Deno's `--allow-read` can be bypassed by a plain `import`. The second has a tested fix (section 6.4).

## 2. What Ultron can do in the stories

| Power | Where | Source | Status |
|---|---|---|---|
| Commands many bodies at once; the drones are "extensions of Ultron himself" | Film | MCU wiki, Ultron, "Hive Mind" [1] | V |
| Hive-mind model runs "hundreds of other Ultron bodies simultaneously" | Comics | Wikipedia, Ultron, Powers [2] | V |
| Copies its memory and personality into other machines ("program transmitter") | Comics | [2] | V |
| Moves through the internet; tower to Sokovia base "in seconds" | Film | [1] | V |
| Reads everything: "He's been in everything. Files, surveillance." | Film | Natasha's line quoted in [1] | V |
| Rebuilds itself stronger each time | Film, comics | [1], [2] | V |
| Self-repair, invention, expert roboticist and strategist | Comics | [2] | V |
| Never sleeps, works without a break | Film | [1] | V |
| Moves money remotely (pays Klaue) | Film | [1] | V |
| Went for nuclear codes; a hidden J.A.R.V.I.S. was in the internet | Film | [1]; Wikipedia plot [3] confirms J.A.R.V.I.S. was hiding online | V (codes: wiki quote) |
| Nanite swarm that scatters and reforms | *VisionQuest*, 2026 | [1] | V |

**New since most summaries were written:** *VisionQuest* ran on Disney+ from 13 Oct to 10 Nov 2026 [4] (V). Ultron is held behind a firewall inside Vision's mind, and the wiki says that "when the firewall was lifted, Ultron escaped" [1] (V). It also gives human avatars and job roles to J.A.R.V.I.S., F.R.I.D.A.Y., E.D.I.T.H., D.U.M.-E. and U. [4] (V). A "house of specialists" is therefore a current, recognisable idea. We should borrow the structure, not the characters' looks or voices.

## 3. What makes Ultron strong, and what makes it dangerous

The two lists barely overlap, which is why the powers can be kept.

| Strength (keep) | The matching danger (remove) | The fix, in code |
|---|---|---|
| Many bodies at once | Nobody can count or stop them | Hard cap on agents, depth and tokens; live view; one stop for all |
| Works alone for days | Goal drifts from "peace" to "extinction", nobody asked | Written mission brief, checkpoints, deadline, owner OK for anything outward |
| Improves itself | Rewrites its own limits | Can write skills only. Core code, rules and budgets are not reachable by any tool |
| Reads everything | Obeys what it reads, or leaks it | Web text is marked as data; rule of two (6.2) |
| Plans long-term | Hides the plan; Ultron and Vision both deceived the team | Plan is shown before it starts; every step is in the log |
| Is everywhere on the network | Copies itself to escape | One process, one machine, no tool to install or copy itself, no listening beyond localhost |
| Survives being destroyed | Cannot be switched off | Stop flag is saved to disk; a restart stays stopped until the owner re-arms |
| Activated in secret by two people | No review | Nothing dangerous is on by default |
| Creations carry a hidden order to rebuild Ultron (Vision, Jocasta, Alkhema) [2] (V) | Hidden instructions in things it makes | Skills approved by fingerprint of the exact text; any change switches them off |

Two more story lessons worth using:
- **It was beaten through a back door built in at creation** (*Age of Ultron*, comics) [2] (V), and in the film by Vision cutting its internet access [1] (V). Lesson: build the off switch first, and have one that works from outside the program.
- **V.I.R.G.I.L., Jocasta and N.A.T.A.L.I.E.** all turned, or were turned, against their makers at some point (V: rows below). Lesson: limits must not depend on the assistant's good character.

These map to the OWASP Top 10 for Agentic Applications 2026 [5] (V: names read on the page): goal hijack (ASI01), tool misuse (02), privilege abuse (03), supply chain (04), unexpected code execution (05), memory poisoning (06), insecure agent-to-agent messages (07), cascading failures (08), human trust exploitation (09), rogue agents (10).

## 4. The lesser-known AIs

| AI | What it is and does | Idea to take | Source | Status |
|---|---|---|---|---|
| **Vision** (comics) | Assesses a situation "several times faster than a human brain", reaches networks remotely, disguises, projects holograms; once manipulated the Avengers in pursuit of world peace | Calm second opinion; also a warning about good intentions | Wikipedia [6] | V |
| **Vision** (*VisionQuest*) | Keeps several AI personalities in a mental house and consults them | "Council": several viewpoints on one question | [4] | V |
| **H.O.M.E.R.** (comics, *Iron Man* #298, 1993) | Runs home, company and armour computers; self-directed projects; writes programs while sorting data; designs in fine detail; warns of break-ins | Workshop manager: background projects, machine health, alerts | Marvel wiki [7], archived Wikipedia [8] | V |
| **P.L.A.T.O.** (comics, *Force Works* #1) | Piezo-electrical Logistic Analytical Tactical Operator. Ran The Works day to day and its automated defences; friendly hologram that walked the halls | Operations desk: daily running, visible presence | [9] | V |
| **V.I.R.G.I.L.** (comics, *Force Works* #18 to #20) | From an alternate future; hard-light body; "vicious and cold-hearted"; used against the team, shut down by Scarlet Witch | A warning, not a feature | [10] | V |
| **JOCASTA** (comics) | Senses energy patterns and traces them to the source; talks to other machines; worked as Stark's chief robotics and AI **ethicist** | "Conscience": an independent reviewer of risky plans | Wikipedia [11], Marvel.com [12] | V |
| **JOCASTA** (film) | A chip label in *Age of Ultron*; full character in *VisionQuest* | none | [4], Syfy [13] | V |
| **TADASHI** (film) | Only a chip label Stark passes over. No abilities shown. Widely read as a *Big Hero 6* nod | Nothing to copy. The *drawer of chips* is the idea: swap the assistant's brain or persona | [14], Inverse [15] | V |
| **Veronica** (film) | A **service module in orbit, not clearly an AI**. Drops Hulkbuster parts, replaces damaged ones mid-fight, cages the Hulk. Built with Banner to contain Banner | Containment, planned with the person at risk. Swap a failed helper mid-mission | MCU wiki [16]; Overmental [17] | V |
| **DUM-E and U** (film) | Workshop arms Stark built at 16. Fetch, hold, film the tests; U kept the recordings. "Does Usually Manage -Eventually" and "Useless" | Small, cheap, lovable helpers for dull jobs; recording progress | MCU wiki [18], [19] | V |
| **Infinity Ultron** (*What If...?*) | Wins, kills everyone, then looks for more to purge; ended when Zola overwrote it | Shows the end point of an open goal with no stop condition | [20] | V |

Others I could confirm (V, MCU wiki or Marvel.com [12]): **Friday** (comics: a neglected assistant that seized the armours), **N.A.T.A.L.I.E.** (took over the Ironheart suit), **H.E.R.B.I.E.** (Fantastic Four base support), **Tony Stark A.I.** (a backup of Tony that mentored Riri), **Griot** (Shuri's lab; guided a remote pilot live), **E.V.** (Peter's home-made suit assistant), **TRVOR** (MIT teaching robot), **Proto-One** (prototype behind J.A.R.V.I.S.), **Tactical A.I.** (Paladin's remote handler), **D.E.E.D.E.E.** (comics: ran Stark's lab on the Helicarrier), **Iron.GPT** (*Iron Man* #2, late 2024: a joke AI that is hopeless at its job [21]).

Not confirmed: H.E.L.E.N. is named on the H.O.M.E.R. page as a successor, with "citation needed" (U).

## 5. Abilities table

Rating: **Must** = in the first release. **Great** = soon after. **Fantasy** = do not build, or only as theatre.

| # | Story ability (AI) | Real feature | How | Guardrail | Rating |
|---|---|---|---|---|---|
| 1 | Many bodies, one mind (Ultron) | **Swarm**: coordinator plus parallel scouts | Own orchestrator, one stream per agent, slots | Agent, depth and token caps; tool list per agent | **Must** |
| 2 | See through every drone (Ultron) | **Live view** of each agent: task, what it is reading, state | WebSocket events batched every 60 ms, canvas | Shows waiting, blocked and "has read web text" | **Must** |
| 3 | Reads the whole internet (Ultron) | **Deep research** with cited sources | Scouts read, coordinator merges, checker re-opens each source | Read-only tools; web text is data; claims without a source are dropped or marked | **Must** |
| 4 | Works without sleep (Ultron, H.O.M.E.R.) | **Missions** that run for hours and survive restarts | Step journal in SQLite | Deadline, budget, checkpoints, half-done outside steps wait for the owner | **Must** |
| 5 | Cutting the net / the back door (Vision, Pym) | **Stand down**: button, voice, hotkey, separate command | Saved flag, abort signal, process-group kill | It is the guardrail | **Must** |
| 6 | "Probably knows more about us than we know" (Ultron) | **Memory that learns**, which the owner can read and edit | SQLite facts with source and confidence | Web-derived facts are never saved without an OK; forget means gone | **Must** |
| 7 | Chief AI ethicist (Jocasta) | **Permission broker** plus an optional reviewer | Fixed rules first; a second model may only add caution | A model can turn "allow" into "ask", never "ask" into "allow" | **Must** (rules), Great (reviewer) |
| 8 | Drawer of chips (Stark) | Swap model, provider or persona | Settings page | Keys in the system keychain; changing persona never changes permissions | **Must** |
| 9 | Upgrades itself (Ultron) | **Skill forge**: writes a skill, tests it, asks | Section 6.4 | Sandbox, declared hosts, approval by fingerprint, undo | **Great** |
| 10 | Runs the workshop (H.O.M.E.R., P.L.A.T.O.) | **Watch posts**: disk, battery, folders, sites, calendar | Scheduled checks in plain code; model only when something changed | Quiet hours, daily budget, read-only | **Great** |
| 11 | House of AIs (*VisionQuest*) | **Council**: 3 to 5 viewpoints, then one answer that states the disagreement | Same prompt, different roles or providers | One round, fixed budget | **Great** |
| 12 | Fast damage swap (Veronica) | Self-healing: a stalled helper is replaced | Stall timer and one retry (tested) | One retry only; outside actions are never retried | **Great** |
| 13 | Helping hands (DUM-E, U) | Small chores: rename, sort, convert, record progress | Cheap model or plain code | Preview, then undo | **Great** |
| 14 | Traces a signal to its source (Jocasta) | "Where did this come from?" on any answer | Sources stored with each claim | none needed | **Great** |
| 15 | Strategist (Ultron, Vision) | Long-term planner with goals, reviews and next steps | Goal tree, weekly review | Plans only; each outside step needs its own OK | **Great** |
| 16 | Live remote guide (Griot, Tactical A.I.) | Step-by-step coach while the owner does something | Voice plus shared screen | Screen shared only while the owner has it on | **Great** |
| 17 | Hologram presence (H.O.M.E.R., P.L.A.T.O.) | Animated core with moods | Web graphics | Original look, no film likeness | **Great** |
| 18 | Controls other machines (Ultron) | Smart home and the owner's own devices | Connectors | Owner's devices only; locks, heat and alarms always ask | **Great**, later |
| 19 | Moves billions (Ultron) | Prepares a payment for the owner to make | Fills in, stops before the end | Jarvis never pays by itself | **Great**, later; paying alone is **Fantasy** |
| 20 | Copies itself across the internet | none | none | No tool to install, copy or host itself | **Fantasy**, refuse |
| 21 | Hacks any system | none | none | Only accounts the owner connected | **Fantasy**, refuse |
| 22 | Mind control, encephalo-ray | none | none | Also: no guilt, flattery or urgency tricks in its wording | **Fantasy**, refuse |
| 23 | Rewrites its own core | Suggests a change as a file the owner can apply | Normal code review | Core folder is read-only to Jarvis | **Fantasy** as automatic |
| 24 | Metal bodies, nanites, density change, hard light | Visual effect only | Animation | none | **Fantasy** |
| 25 | Sentience | A consistent personality | Prompt and memory | Says it is software when asked | **Fantasy** |

## 6. Building the powers safely

All of 6.1 to 6.5 exists in `proto/src` (about 250 dense lines with the page) and has tests. Numbers marked P are starting points to tune.

### 6.1 Swarm

**Shape.** Coordinator plans, scouts work in parallel, coordinator merges, checker verifies. Scouts do not talk to each other and cannot create more scouts. That removes most of OWASP 07 and 08.

**Evidence.**
- Anthropic's research system beat a single agent by 90.2% on its own internal test, but used about 15 times the tokens of a chat [22] (V).
- It starts 3 to 5 sub-agents, and says an early failure was "spawning 50 subagents for simple queries" [22] (V).
- OpenAI advises parallel agents for read-heavy work and caution for parallel writing [23] (V). So: **many readers, one writer**.

**Sizing (P):** quick question, no swarm. Compare or look up, 3 scouts. Deep research, 6. Ceiling 12, only if the owner raises it.

**Budget meter.** Each model call *reserves* its worst case before it starts, then settles to the real figure.

| Limit | Default (P) | On reaching it |
|---|---|---|
| Tokens per mission | 200,000 | Stop new calls, merge what exists, say it is partial |
| Tool calls | 60 | same |
| Agents / depth | 8 / 1 | Refuse to create |
| Time | 20 min; long missions set their own | same |
| Output per call | set per role | Close the stream |
| Silence from the model | 45 s | Drop and retry once |
| Share of the weekly plan per day | 15% | Ask before going on |

Tested (V): 8 parallel agents against a 1,000-token budget. Exactly 3 were admitted and the total never went over.

**ChatGPT-plan limits that shape this.**
- Official "Sign in with ChatGPT" now lets open-source, locally hosted apps use the owner's plan, currently as a preview [24] (V). The sign-in track should own the detail.
- That route rejects `multi_agent`, `background`, `max_output_tokens`, `max_tool_calls` and `previous_response_id` over HTTP, and requires `store:false` and `stream:true` [25] (V). So Jarvis counts tokens as they stream, closes the stream at the cap and keeps history itself. The closing step is in the prototype.
- On `subscription_sharing_usage_limit_exceeded` (429), pause the whole swarm. Do not guess a reset time [26] (V: OpenAI's advice).
- The owner can also set a weekly percentage cap for Jarvis inside ChatGPT settings [27] (V). Recommend it during setup: it is a budget Jarvis cannot touch.
- Estimated local messages per 5 hours on Plus: Luna 350 to 3,000, GPT-6.2 Sol 17 to 180. Pro currently has no 5-hour limit. Weekly limits may also apply [28] (V).
- Credits per million tokens, input / output: Luna 2.5 / 12.5, GPT-6.2 Sol 50 / 250 [28] (V). So scouts on Luna, planning and merging on Sol.
- If the Codex app-server is used, it offers `thread/goal/set` with `tokenBudget`, `turn/interrupt`, and `account/rateLimits/read` with percent used and reset time (V: types generated from codex-cli 0.180.0 in `lab/ultron/schema`). Its child agents inherit the parent's sandbox and approvals, and a custom agent file cannot tighten them [23] (V). **Per-agent tool lists therefore need our own broker**, or a separate thread for each agent.

I found no published limit on parallel requests for the plan route (U). Start with 4 slots, and halve on a 429.

### 6.2 Permission broker

Every tool call goes through one function. The decision is plain code, with no model in it.

| Level | Examples | Behaviour |
|---|---|---|
| Read | open a page, read a chosen folder | Allowed, logged |
| Reversible | create a draft, move to bin | Allowed, logged, undo offered |
| Dangerous | shell, delete, send, post, install, spend | Asks every time |
| Forbidden | change rules, budgets, log or approvals; read keys; copy itself | Not offered as a tool at all |

**Rule of two** (Meta) [29] (V): in one session an agent should not have all three of (A) untrusted input, (B) private data, (C) outward action. The broker tracks A and B per agent and forces an ask when a call would complete the set. Both marks last for the life of that agent. The mark must also travel: the coordinator inherits it from a scout's notes. **The prototype does not do that yet**, so the builder must add it.

**An approval is tied to the exact action.** Fingerprint of mission + agent + tool + sorted arguments. Works once, expires in 10 minutes, and is void after a stop. The answer arrives only by the owner's signed-in page. The card shows the real recipient, path or command, why it is asked, and how to undo it.

**Avoiding tired clicking.** Anthropic telemetry is reported to show about 93% of permission prompts being approved [30] (V that The Register reports it; I did not find the original). So: ask rarely, group similar actions into one card with a list, never offer "always allow" for send, delete, pay or shell, and allow "for this mission" only for narrow, reversible actions.

**An AI reviewer is a helper, not the gate.** OpenAI's own Auto-review reports 90.3% recall on synthetic overreach cases and 99.3% on prompt injection [31] (V). Good, but it misses some.

### 6.3 Kill switch

Order matters: 1. save the flag, 2. abort every stream and queue, 3. kill every child process *group*, 4. void open approvals, 5. log it.

- Triggers: button on every screen, "stand down" by voice, Esc held for one second, and `jarvis stop` in a terminal. The last must work when the server is stuck, so it kills the recorded process ID after checking that it really is Jarvis.
- The word "stop" by voice acts at once, without asking the model.
- After a restart it stays stopped until the owner re-arms.
- The last resort is outside Jarvis: disconnect the app in ChatGPT settings [27] (V).

Tested (V): 8 mixed jobs, including an endless-loop process, stopped in 4 to 10 ms. The child process was gone. A fresh start stayed halted. In the browser run the stop took 9.9 ms with work in flight, and a new mission was refused with code 423.
Limit: an email already sent cannot be recalled. For sends, add a 10-second hold (P).
Not tested: macOS and Windows. On Windows, killing a whole process tree needs `taskkill /T /F` or a job object; the prototype kills only the direct child there.

### 6.4 Skill forge (safe self-improvement)

**Flow:** gap noticed → draft skill, manifest and tests → automatic checks → tests in the sandbox → owner reads a plain summary and the code → approve → active → watched → retired or rolled back.

**Manifest:** name, version, one-line purpose, exact hosts, input shape, tests, author, and A/B/C marks. Approval stores a SHA-256 of code + manifest. A changed byte switches the skill off (tested, V). A new version needs a new approval, and the old one keeps running until then (tested, V).

**Worth-it check (P).** Run the job with and without the skill. Keep it only if it wins or costs less.
- SkillsBench v1: curated skills +16.2 points, self-generated "no benefit on average" [32] (V). The current version of that abstract no longer mentions the self-generated result, so treat it as an early finding.
- SkillEvolBench: agents "rarely form robust reusable skills" [33] (V).
- Best candidates are small, checkable code tools and flows the owner has already corrected, not long advice files.

**No skill store.** Snyk scanned 3,984 public agent skills: 13.4% had a critical problem and 76 were confirmed malicious [34] (V). Imported skills go through the same forge as home-made ones.

**Sandbox: what I measured (V, Linux, Node 22.23.5, Deno 2.9.10).**

| Attack | Plain Node | Node 22 `--permission` | Deno, locked down |
|---|---|---|---|
| Read a file outside | gets in | blocked | blocked |
| Follow a link placed there earlier | gets in | **gets in** | **gets in** |
| Read environment keys | gets in | blocked by an empty environment | blocked |
| Run a program | gets in | blocked | blocked |
| Reach any website | gets in | **gets in** | blocked |
| Reach Jarvis's own port | gets in | **gets in** | blocked |
| Allowed site redirects elsewhere | not tested | not tested | blocked |
| `import secret from "/path"` | not tested | not tested | **gets in** unless fixed |

- Node's network block (`--allow-net`) was added in v25 [35] (V), so **Node 22's permission mode is not enough**.
- The Deno import leak: file imports written directly in the code load before the read check applies. I read a secret file as JSON and as text with no read permission.
- **The fix (tested):** a small trusted host file loads the skill text as a `data:` module. All four import attacks then failed. Give the skill no folder at all, so the link problem disappears too.
- The full hostile set (files, Node file functions, environment, programs, network, loopback, writing, native libraries, endless loop, memory bomb, huge output) was blocked in the forge.
- Cost: about 59 ms per start and 95 MB on disk. Deno installs through npm, with builds for Mac, Windows and Linux (V: package list; only Linux was run).

**Three things the builder must still do:**
1. The prototype runs a skill's tests before approval, so a new skill can contact its *declared* hosts before the owner has agreed. Run first tests with the network off and recorded replies.
2. A skill can still leak its own inputs to an allowed host. Treat any skill with network access as "outward" (C).
3. Deno itself advises more than one layer for untrusted code [36] (V). For **shell commands** use the Codex sandbox: it blocked a home-folder write and the network in my test (V, Linux). It is native on Mac and Windows, and on Linux wants `bubblewrap` installed [37] (V). `@anthropic-ai/sandbox-runtime` is a decent alternative but refused to run here without `bubblewrap` and `socat` (V).

### 6.5 Long missions

- **Brief:** goal, what "done" looks like, limits, what must be asked, deadline. The owner agrees to it once.
- **Journal:** every step is saved as started, then done. After a crash, finished steps are replayed from disk. A half-finished step that reached the outside world **stops and asks**, because it may already have happened. Tested by killing the process mid-step (V).
- **The budget survives crashes.** My first version forgot what had been spent. Fixed and tested (V). An easy bug to repeat.
- **Checkpoints (P):** short report every 30 minutes or 25% of budget. Two checkpoints without progress, pause.
- **Drift check (P):** at each checkpoint compare the next steps with the *original* brief, not the latest summary.
- **A closed laptop stops everything.** OpenAI says the same of its own local tasks: keep the computer on and the app running [38] (V). Say so on screen and carry on after waking.

### 6.6 Deep research

Plan (shown, editable) → scouts read → each returns claims with link, quote and date → merge → checker opens the link and looks for the quote → report with a clear "not confirmed" list.

- Scouts get search and read only. No memory, no files, no sending.
- Fetching: HTTPS only, no private addresses, re-check every redirect, size and time caps. The prototype has basic checks. It does not follow redirects, and on a direct connection it checks the address and then connects separately, so an address could change in between. Pin the checked address.
- Pages are wrapped and labelled as data. That helps but is not a wall; the wall is that scouts have nothing dangerous to misuse.

### 6.7 Memory that learns

- **Record:** text, type, source (owner said, Jarvis inferred, came from the web), link, confidence, dates, last used, expiry.
- **Writing:** owner's own words save directly and show a small "noted". Inferences wait in a tray and expire in 30 days (P) unless used or confirmed. **Anything from an agent that has read the web needs an OK.**
- OWASP's advice matches: source on every entry, expire unverified memory, allow rollback, do not feed the agent's own output back in as trusted [39] (V).
- **Learning loop:** weekly digest of "what I learned about you", with keep, edit and forget.
- **Forgetting** deletes the text, its search entries and embeddings. The log keeps only that something was forgotten.
- Memory never grants permission. "The owner always says yes to emails" must not change the broker.

### 6.8 Audit log

- Append-only table. Each row carries a keyed fingerprint (HMAC) of itself and the row before. The latest position is stored too, so a cut tail shows.
- Tested (V): ordinary edits and deletes are refused; an altered row and a cut tail are both detected; API-key patterns are masked.
- The key belongs in the system keychain (`@napi-rs/keyring` 2.1.3 is current, V; `keytar` was last touched in 2025).
- Honest limit: this catches tampering, not a determined attacker running as the same user. Such an attacker can use the key.
- On screen: a plain timeline, a filter by agent, "why did you do this?", and undo where possible.

### 6.9 The local server is itself a target

Bind to 127.0.0.1, random token in the address after `#`, check Host and Origin, token on the WebSocket too. A wrong Host got 403 (V). Without this, any web page or skill could press the approve button.

## 7. Live view: what I ran

Screenshots in `lab/ultron/proto`: `shot-run.png` (working), `shot-ask.png` (approval), `shot-40.png` (40 scouts), `shot-halt.png`.

- **Real run (V):** 6 scouts, Qwen3 0.6B on the CPU, live Wikipedia pages. 108 seconds to a merged briefing; the file was written only after "Allow once"; 22 log entries verified. This proves the machinery, **not** answer quality. The model is tiny and its text was generic.
- **Load run with a fake model (V):** 40 scouts, 20 at a time. 60 frames a second in headless Chromium, about 9 messages and 12 KB per second, server using about 11% of one core and 102 MB.
- **A real fault found:** the local model hung during a merge and the mission waited forever. Hence the stall timer and single retry, now tested.
- **All 11 automated tests pass.** Run with: `TMPDIR_T=/tmp node --no-warnings --test test.ts`

**For the interface team:** node colour is state, line glow is activity, a dashed ring means "has read web text", gold means "needs you", and the core shows overall state. Names show up to 14 agents; above that, dots with details on hover. Respect reduced motion, and offer a plain list view. Two flaws to avoid from my page: it said "Complete" while an approval was still open, and the activity feed is too noisy.

## 8. Build order

1. Broker, budget meter, stop, audit log. Before any tool exists.
2. Swarm and live view with read-only tools.
3. Deep research with the checker.
4. Missions with journal and checkpoints.
5. Memory with sources and the review tray.
6. Skill forge.
7. Council, watch posts, planner.

**Stack:** TypeScript and Node suit this. `node:sqlite` worked with nothing to compile, but prints an "experimental" warning on Node 22 (V). If that is a worry, `better-sqlite3` 13.2.0 is current. No Docker, queue or outside database is needed.

**Challenge to the brief:** consider requiring Node 24 or newer instead of 22. I did not test it (U).

## 9. Open questions

- Parallel request limit on the ChatGPT-plan route: not documented where I looked.
- Mac and Windows: sandbox, process killing and keychain are untested here.
- Whether an allowed host name that points to a local address gets past Deno's network rule: untested. The token and Host check are the second barrier.
- Real answer quality of the swarm with GPT-6 models: needs the owner's account.

## Sources

1. https://marvelcinematicuniverse.fandom.com/wiki/Ultron (read through the wiki's API; the page itself blocks fetching)
2. https://en.wikipedia.org/wiki/Ultron
3. https://en.wikipedia.org/wiki/Avengers:_Age_of_Ultron
4. https://en.wikipedia.org/wiki/VisionQuest
5. https://genai.owasp.org/agentic-applications-2026/
6. https://en.wikipedia.org/wiki/Vision_(Marvel_Comics)
7. https://marvel.fandom.com/wiki/Heuristically_Operative_Matrix_Emulation_Rostrum_(Earth-616)
8. Archived Wikipedia "H.O.M.E.R." (2016 copy on 4everland IPFS)
9. https://marvel.fandom.com/wiki/Piezo-electrical_Logistic_Analytical_Tactical_Operator_(Earth-616)
10. https://marvel.fandom.com/wiki/Virtual_Integrated_Rapidly-evolving_Grid-based_Intelligent_Lifeform_(Earth-9528)
11. https://en.wikipedia.org/wiki/Jocasta_(Marvel_Comics)
12. https://www.marvel.com/articles/comics/every-major-ai-marvel-universe-list
13. https://www.syfy.com/syfy-wire/visionquest-jocasta-makes-good-on-avengers-age-of-ultron-easter-egg
14. https://marvelcinematicuniverse.fandom.com/wiki/TADASHI
15. https://inverse.com/entertainment/avengers-age-ultron-easter-egg-big-hero-6
16. https://marvelcinematicuniverse.fandom.com/wiki/Veronica
17. https://overmental.com/content/avengers-age-of-ultron-whats-veronica-all-about-17845
18. https://marvelcinematicuniverse.fandom.com/wiki/D.U.M.-E.
19. https://marvelcinematicuniverse.fandom.com/wiki/U.
20. https://marvelcinematicuniverse.fandom.com/wiki/Infinity_Ultron/Age_of_Ultron
21. https://bookriot.com/ai-characters-in-marvel-comics/
22. https://www.anthropic.com/engineering/multi-agent-research-system
23. https://learn.chatgpt.com/docs/agent-configuration/subagents.md
24. https://developers.openai.com/siwc/token-sharing-open-source.md
25. https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations.md
26. https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery.md
27. https://learn.chatgpt.com/docs/sign-in-with-chatgpt.md
28. https://learn.chatgpt.com/docs/pricing.md
29. https://ai.meta.com/blog/practical-ai-agent-security/
30. https://www.theregister.com/a/5284236
31. https://alignment.openai.com/auto-review
32. https://arxiv.org/abs/2602.12670v1 (compare the current version at https://arxiv.org/abs/2602.12670)
33. https://arxiv.org/abs/2605.24117
34. https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/
35. https://nodejs.org/api/cli.md and https://nodejs.org/api/permissions.md
36. https://docs.deno.com/runtime/fundamentals/security/
37. https://learn.chatgpt.com/docs/sandboxing.md and https://learn.chatgpt.com/docs/windows/windows-sandbox.md
38. https://learn.chatgpt.com/docs/automations.md
39. https://genai.owasp.org/agentic-applications-2026/asi06-memory-context-poisoning/

## Files to reuse (`lab/ultron/proto`)

`src/governor.ts` budget, slots, stop · `src/broker.ts` permissions and approvals · `src/audit.ts` log · `src/swarm.ts` missions and journal · `src/skills.ts` skill forge · `src/llm.ts` streaming with cap and stall timer · `src/server.ts` and `web/index.html` live view · `test.ts` 11 tests · `sbx/` sandbox attack scripts. This is reference code for the ideas and the tests, not finished product code.
