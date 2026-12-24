# Open source: what Jarvis uses, ports, borrows and avoids

24 Dec 2026. This settles the four reviews: `oss-screen.md`, `oss-browser.md`, `oss-jarvis.md`, `oss-agents.md` (same folder).

- **VERIFIED** = I checked it myself today. **REVIEW** = a reviewer's finding I did not repeat. **UNVERIFIED** = a project's own claim, or nobody could test it.
- Everything run so far was on Linux without a real screen, microphone or GPU. **Nothing has been run on macOS or Windows, and no real ChatGPT account has been used.**

## 1. Decision

1. **Build our own core.** No project is a base we should fork. The good ones are too big, tied to one system, or written in Python.
2. **Depend on 8 npm packages**, pinned to exact versions, plus `onnxruntime-web` and 2 small voice models (section 2).
3. **Port small pieces from 7 projects** (section 3). All are MIT or Apache-2.0, so copying is allowed if we ship their notices.
4. **Keep the Codex program optional.** `chatgpt-auth.md` found that OpenAI's "Sign in with ChatGPT" lets our own server call the model directly for a personal local app. That avoids an unpacked download of about 390 to 515 MB. The Codex program is then only for live voice on the plan and for coding jobs. **This differs from the current project plan, which names Codex app-server as the brain. Settle it before building.**
5. **Interface: our own.** `hud.md` already has a working original core, so we no longer port `adewaskar/jarvis`.

## 2. Depend on these

I re-read each licence file and checked the last commit on GitHub today. All match the reviews except where section 5 says so.

| Package, pinned | Job | Licence | Last commit | Rule for using it |
|---|---|---|---|---|
| `playwright-core` 1.66.1 | Drive the browser | Apache-2.0 + NOTICE | 23 Dec 2026 | Library only, not its MCP server. Mask fields before the model sees anything |
| `@trycua/cua-driver` 0.85.0 | Mouse, keyboard, windows | MIT; its runtime parts are **MPL-2.0** | 24 Dec 2026 | `embedded: true`. Never install the `cua-perception` add-on (AGPL-3.0) |
| `uiohook-napi` 1.5.5 | "The owner touched the mouse", Escape twice | MIT wrapper, **LGPL** library inside | 21 Mar 2026 | **Only in a separate process** (section 5) |
| `node-screenshots` 0.2.9 | Live picture feed | npm says Apache-2.0, LICENSE file is MIT. Both allow our use | 22 Dec 2026 | Wrap calls in try/catch; it throws when there is no display |
| `defuddle` 0.19.13 | Article to clean text | MIT | 20 Nov 2026 | **In a worker we can kill**, with a 5 s limit (section 5) |
| `@livekit/wakeword` 2.2.0 | "Hey Jarvis" | Apache-2.0 + NOTICE, models included | 17 Dec 2026 | Threshold about 0.5, then a speech-to-text check |
| `@ricky0123/vad-web` 0.0.31 | Is someone speaking? | ISC, plus MIT for the Silero model | 12 Sep 2026 | npm package has no licence file: copy both texts from the repo |
| `better-sqlite3` 13.2.0 | Storage and search | MIT | 14 Nov 2026 | Chosen in `agent.md`. Loads here without its install script, FTS5 works |
| `@openai/codex` 0.180.0 | Optional: live voice, coding jobs | Apache-2.0 + NOTICE | 24 Dec 2026 | Download only when the owner turns the feature on |

**Models to ship or download on first run**

| Model | Licence | Get it from | SHA-256 (VERIFIED) |
|---|---|---|---|
| `hey_jarvis.onnx`, 7.4 MB | Apache-2.0 | `livekit/livekit-wakeword` GitHub release. **It is not inside the npm package** | `8b554c50809888ac14f67fa21acc3bd85e58f5678ee4f2be5d0041f9a2e62843` |
| `smart-turn-v3.2-cpu.onnx`, 8.7 MB | BSD-2 | `pipecat-ai/smart-turn-v3` on Hugging Face. **It is not in its GitHub repo** | `2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f` |

**Checks I ran on Node 22.23**
- All packages install with `--ignore-scripts` and load. `cua-driver` loaded with 205 exports.
- The two voice packages share one copy of `onnxruntime-web` 1.31.1. It takes 145 MB in `node_modules`, so serve only the files the page needs.
- `npm audit`: 4 high warnings, all from one old `domutils` under `defuddle`. This in our `package.json` brings it to zero and still reads a normal article: `"overrides": { "domutils": "4.1.2" }`.

## 3. Port these pieces

Copy small files, adapt them, and add this header to each: *source URL, commit, licence, "modified for Jarvis"*. For Apache-2.0 files the change note is required.

| # | From (commit) | Files | What we take | Work needed |
|---|---|---|---|---|
| 1 | **mzyazuan12/glide** `e7c647f`, MIT | `src/grammar.js`, `line-stream.js`, `aim.js`, `safety.js`; the design of `loop.js` | One command per line; each runs while the next is being written. Aim correction. Typing ahead | Rewrite in TypeScript. Remove macOS shortcut names. **Do not** port `native/livedesk.m`; cua-driver replaces it |
| 2 | **saadkamal/opensky** `20b21ac`, MIT | `app/input-guard.js`, `app/controls/windows-helper.cs` | Pointer more than 5, 10 or 16 px off target means the owner moved it. Stuck-key handling | Port the first. Keep the second as the pattern for a Windows helper |
| 3 | **browser-use/browser-use-pi** `0c23e97`, MIT | `src/ax.ts` (751 lines), `fillSecret` in `src/policy.ts:166` | Shortest page text that keeps clickable ids. Password filling the model never sees | **Replace the auto-accept at `ax.ts:121-133` with a pause that asks the owner.** Do not simply delete it: an open box blocks every later browser call. Add ids for clickable `div`s and our hidden-text filter |
| 4 | **nanobrowser/nanobrowser** `09ffdf4`, Apache-2.0 | `src/browser-control/core/text.ts`, `interaction/classify.ts`, `perception/masking.ts`, `src/agent/guards.ts` | Random-code markers around page text, pay/delete/submit detection, masking, loop stops | These lift out easily. `gate.ts` is tied to their extension: rewrite it. Add the owner's languages |
| 5 | **katipally/openlive** `c1c59de`, Apache-2.0 + NOTICE | `apps/web/src/lib/live/voiceText.ts`, `turn.worker.ts`, turn presets in `pipelineConfig.ts:103-109`, `packages/shared/src/speech/timing.ts`, `apps/web/src/proxy.ts`; behaviour of `voiceEngine.ts` | Pause then decide, heard-only history, "mm-hm" lists, turn detection, local server check | `voiceEngine.ts` has 1,513 lines and about 20 imports: re-implement its rules, do not copy it |
| 6 | **nanocoai/nanoclaw** `e501c28`, MIT | `src/guard/guard.ts`, `guard-actions.ts`, `types.ts`, `guard.test.ts`; back-off in `modules/scheduling/recurrence.ts:23-35` | One decision function. Errors mean deny. Checks run again after approval | Add the three fixes in section 5 |
| 7 | **manikv12/OpenAssist** `22f2870`, MIT | `apps/desktop/electron/liveVoice/resultOutbox.ts` (73 lines), `realtimeTaskCoordinator.ts`, `redactMemorySecrets` at `memoryDreamCore.ts:301`, `apps/desktop/src/codexSubscriptionWebRTC.ts` (143 lines) | Results spoken once and in order, duplicate-task check, secret removal, browser side of live voice | The first two live in memory only: store them in SQLite |

**Read, then write our own:** `openclaw/openclaw`. MIT, last commit today. Its code is tied to its own plugin kit.
- `extensions/openai/token-sharing-oauth.runtime.ts`: compare with our `siwc.ts`. Copy the edge cases: refuse a refresh that returns another account, and treat "signed in but plan sharing not granted" as its own state.
- `extensions/memory-core/src/standing-intents-model.ts:1-5`: 3 fires, 24 hours apart, 90-day expiry.
- `packages/memory-host-sdk/src/memory-entry-origins.ts:9-42`: owner, agent, untrusted, system.

## 4. Notices to ship

Create `THIRD_PARTY_NOTICES.md` with each full licence text and these lines:

- **MIT:** Copyright (c) 2026 Glide contributors; (c) 2026 Saad Kamal and Opensky contributors; (c) 2026 Browser Use contributors; (c) 2026 Gavriel; (c) 2025 Manik Vashith; (c) 2020-present Silero Team. Add (c) 2026 OpenClaw Foundation if any of its code is copied.
- **Apache-2.0:** Nanobrowser (it has no NOTICE file). OpenLive: include its NOTICE text, "Copyright 2026 Yashwanth Reddy Katipally". LiveKit wakeword: include its NOTICE text.
- **BSD-2:** (c) 2024-2025, Daily (Smart Turn). **ISC:** (c) 2022-present ricky0123.
- **LGPL (libuiohook) and MPL-2.0 (cua-driver runtime):** use as unmodified packages, keep their notices, paste none of their code.

Private use on one laptop triggers very little of this. Do it from day one anyway, so sharing Jarvis later needs no clean-up. "Jarvis" and "Ultron" are Marvel names: choose another name before publishing.

## 5. Where the reviews needed correcting

I spot-checked roughly 40 file-and-line claims. Most were exact or a few lines off. These change what we build:

1. **`uiohook-napi` can kill our whole server.** VERIFIED: with no X display, `start()` aborted Node (exit 134) and try/catch did not help. It must run in its own child process, restarted if it dies. If it is not running, screen control must refuse to start, because the owner could not interrupt it.
2. **`defuddle` can hang on a hostile page.** VERIFIED: 1,000 nested `div`s took 3 to 5 s, 3,000 took about 30 s, 6,000 passed 40 s. The `domutils` fix did not help. Running it inside the browser page worked on a normal article in 70 ms, but the 3,000-level test page also passed 60 s there; I did not find which step hung. Use a worker, stop it after 5 s, then fall back to plain page text.
3. **NanoClaw's approval is not always tied to the exact action.** The tie is an optional callback per action (`guard-actions.ts:39`), and the message one compares only the recipient. Our version must:
   - require a hash of the exact tool and arguments, with no way to leave it out;
   - use up the approval in one database update **before** running, not delete it after. NanoClaw's click handler already does this kind of update, but `guard()` checks only that the row exists;
   - expire approvals.
4. **Nanobrowser's payment block is a switch, off by default** (`controller.ts:487`). In Jarvis it is always on.
5. **OpenAssist's live-voice check names an old model**, `gpt-live-1-boulder-alpha`, checked in July. Codex source now defaults to `gpt-live-1.1-codex`. Read the version from the program; do not copy the list.
6. **cua-driver's `capture_id` fixes scaling, not staleness.** Its docs say, for one Linux desktop, that it does not prove the picture is current. We must check picture age ourselves.
7. **OpenSky's 266 ms local shortcut** was measured on a page in an offscreen window. Its 3.47 s figure comes from six requests. Both are UNVERIFIED and best treated as rough targets.

**Confirmed again**
- Playwright's AI snapshot returned my test password in plain text, and passed text with `opacity:0`. The cause is at `packages/injected/src/ariaSnapshot.ts:324-325`.
- browser-use-pi accepts every "Are you sure?" box by itself.
- Codex source: live voice over WebRTC needs no API key, while WebSocket does (`codex-rs/core/src/realtime_conversation.rs`, about 1905-1960).
- OpenClaw falls back to running host commands without asking (`src/agents/bash-tools.exec-run.ts:302-319`).

## 6. Ideas to adopt

**Screen control**
- The model streams short commands. The newest picture is always ready, and never older than the last action plus 120 ms.
- Click by pixel first; use the accessibility tree to correct and to check, not before every action.
- Track the owner's mouse and keyboard separately. Resume after 350 ms of quiet. Escape twice ends the task.
- Time each command from when it arrived, so old queued work never runs after a takeover (colonelpanic8/freefall).
- "Scroll", "open Notes" and "stop" run without the model.

**Browser**
- A separate Jarvis browser profile. The owner signs in once to chosen sites.
- About 8 small tools. Return only what changed.
- After reading one site, ask before sending anything to another. The reviewed projects do not appear to do this.
- Test with a scripted hostile model whose bad calls must be refused by code (Nanobrowser `set-i.ts`).

**Voice**
- Speech over a reply pauses it. A real interruption cuts it; a cough resumes it.
- Answering a permission question never cancels that question.
- After a reply, a 3-second window needs no wake word.
- Reminders and finished work wait for a gap. One short filler line, then silence.

**Memory, jobs and safety**
- Files the owner can read, SQLite search, an origin on every entry, "Saved" with Undo.
- Content from web, email or screen can only *propose* a memory.
- Watchers run a cheap script first and wake the model only on a change.
- After sleep: one catch-up run, and show what was missed. When the plan limit is hit, hold jobs until it reopens (Hermes).
- Nobody there means no. Jarvis can never click its own approval window.

## 7. Avoid

| Project | Why |
|---|---|
| UI-TARS-desktop | Archived. Waits for the model before every action |
| OmniParser | Heavy Python. Mixed licences; older detector is AGPL |
| OpenClaw or Hermes as a base | Hundreds of commits a day, 595 published OpenClaw vulnerabilities, commands allowed by default |
| `chatgpt.com/backend-api` called directly | OpenAI's docs say not to. Hermes, nanobot and parts of OpenClaw do it |
| Real Skydive through colonelpanic8/freefall | Uses a private service, may break OpenAI's terms, can stop any day. **Do not build it in the first version** |
| browser-use 1.0 agent | Runs model-written code with the owner's rights |
| Stagehand | npm 3.0.4 was malicious; its step cache needs their cloud |
| openWakeWord models, LiveKit turn detector, TEN VAD | Non-commercial or restricted licences |
| jarvis-codex (GPL-3.0); Khoj, OpenViking, BrowserOS (AGPL) | Ideas only. Copying would bind our licence |
| isair/jarvis, vierisid/jarvis, ethanplusai/jarvis, IRIS-AI, viekeoleas/jarvis | Non-commercial, source-available or no licence. No code or prompt text |
| adewaskar/jarvis scene | MIT and good looking, but `hud.md` already has an original core without its libraries. Its music has unclear rights, and its lines imitate the film character |
| walidboulanouar/freefall, lexmount/moli | Star counts do not fit their history. Not proof of anything bad; do not rely on them |
| Any skill marketplace, "undetectable" browsers, CAPTCHA solvers | Malicious skills are documented; the others risk the owner's accounts |

## 8. Where Jarvis should beat all of them

| Area | What others lack | Our target (judgement, to measure) |
|---|---|---|
| **One safety gate** | Voice, screen, browser and jobs use separate checks, or none by default | One function for every action; approval tied to the exact action and used once |
| **Stop** | cua-driver has no takeover; OpenSky checks by polling | Owner input stops screen actions in under 100 ms. "Stop" halts voice, agents and jobs at once |
| **Cross-site protection** | Not found in any reviewed browser project | Data read on site A never goes to site B without asking |
| **Private fields** | Playwright leaks passwords; every tool tested showed card numbers | Passwords, codes and card numbers never reach the model |
| **All brains, one experience** | Many work with one provider only | Same commands, voice and approvals on ChatGPT or any URL and key |
| **Windows and Linux** | Glide and OpenAssist are Mac only | All three systems, each tested before we claim it |
| **Honest swarm** | Limits are high (OpenClaw 32 at once, 200 total) and failures easy to miss | 4 to 6 at once by default, a visible budget, failed agents shown |
| **Easy start** | Docker, Postgres, Python or huge downloads | Two commands, Node only. Large extras download on request |

**What we should not promise:** true Skydive speed. OpenAI's Skydive sends live video into its own model. We can match the feel (streamed commands, instant takeover, review cards), but a subscription brain may still need seconds to begin.

## 9. Build order and first tests on the owner's laptop

**Order:** gate and approvals, then sign-in and model streaming, browser, local voice, screen control, swarm, optional live voice.

**Test early, because the design depends on them:**
1. Sign in with ChatGPT and make one real call. Time the first word.
2. cua-driver and `node-screenshots` on the real screen: permissions, scaling, second monitor.
3. Takeover: move the mouse during a long action, 20 times.
4. "Hey Jarvis" in the owner's voice, 20 to 30 times, then an evening with the TV on.
5. Echo: interrupt Jarvis through laptop speakers.
6. Only then, one two-minute live voice call through Codex.

**Known gaps**
- `uiohook-napi` does not cover Wayland on Linux (REVIEW). Disable screen control there in version 1 and say so.
- It also cannot tell our own clicks from the owner's. Version 1 uses OpenSky's distance check; the proper fix is a small helper per system. Windows marks injected input, and macOS lets us tag ours.
- Open issues could not be read directly for any repository, because the per-repo GitHub API was closed.
- Glide, OpenLive, OpenSky, OpenAssist and NanoClaw were read, not run. Give each ported piece its own tests.

My test scripts are in `/tmp/claude-0/s/764899734250/scratchpad/lab/oss/decide/t`.
