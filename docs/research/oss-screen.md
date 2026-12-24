# Open source for screen and computer control (track "screen")

24 Dec 2026. VERIFIED = I read the code or ran it here. UNVERIFIED = the project says so, or I could not test it.
Everything I ran was on Linux: Node 22, Xvfb 1280x800, openbox, Chromium. **Nothing was run on macOS or Windows.**

## Answer first

1. **Hands: use `@trycua/cua-driver` (MIT) as a dependency.** One npm package with prebuilt binaries for Mac, Windows and Linux, x64 and arm64. It runs inside our Node process with no compiler and no separate daemon. I drove Chromium with it.
2. **Loop: port the design of `mzyazuan12/glide` (MIT, plain JavaScript).** The model writes one short command per line, and each line runs while the model is still writing the next. It already streams from Codex app-server, our main brain.
3. **Interrupt: build our own.** cua-driver has no "owner touched the mouse, so stop" feature. `uiohook-napi` plus an `AbortSignal` did it here in about 15 ms.
4. **Eyes: build our own frame feed.** cua-driver screenshots are full PNGs, 207 to 262 ms each here. That is fine for a check and too slow for live view. `node-screenshots` took about 10 ms to capture and 24 ms to make a JPEG.
5. **Do not build on UI-TARS-desktop.** It was archived on 9 Nov 2026.

## What I measured (VERIFIED, Linux virtual desktop only)

| Test | Result |
| --- | --- |
| cua-driver 0.85.0 loaded in Node 22, `--ignore-scripts` install | works, 53 tools, `embedded: true` |
| cua full-desktop PNG | median 207 and 262 ms in two runs (296 to 336 ms when shrunk to 1024) |
| cua accessibility tree of Chromium, 68 elements | median 1469 ms over 4 reads; repeat "since latest" reads 293 ms |
| cua click by name in the background ("Press Me") | landed, 464 ms; mostly tree lookup |
| cua click by screen pixel | landed, median 55 ms (landing checked on the last click only) |
| cua typing | "hello cua driver äß 你好" correct; 500 characters in 101 ms |
| cua `run_steps`, 40 steps with 100 ms gaps | 40/40, 4338 ms |
| **Owner takeover: uiohook sees mouse, aborts `run_steps`** | 3 tries: hook fired after 12 to 17 ms (includes starting xdotool), call ended 0.4 to 7.4 ms later, 9 of 40 steps done, none after |
| node-screenshots 0.2.9 | capture 10.4 ms, JPEG 23.6 ms |
| robotjs 0.9.1 | capture 6.5 ms, move 0.12 ms (its default delay adds about 20 ms) |
| usecomputer 0.3.0 | click 0.48 ms, screenshot 95 ms, `windowList` unsupported on Linux |

Traps found while testing:

- **Coordinates are rescaled to the last screenshot.** After a 1024-wide screenshot, my click at (300,300) landed at (375,375). This is documented behaviour. Always pass the `capture_id` of the picture the model saw.
- **Default tree budget is 1000 ms.** Chromium's tree on Linux did not fit, so "click by name" failed until I raised the limit. Do not read the tree before every action.
- **Background text entry failed** on the Chromium field: the driver asked for foreground mode or `/dev/uinput`. Plan for a visible foreground fallback.
- **It refused to click a system password prompt** that popped up. A good safety default.
- **Our own clicks also trigger uiohook.** It has no "injected" flag, so we must filter our own events (see "Takeover").

## Go-deep candidates

### 1. trycua/cua, folder `libs/cua-driver`: use as dependency
- https://github.com/trycua/cua. MIT (LICENSE.md): copy with notice. Last commit 24 Dec 2026. Rust with generated TypeScript bindings. 8,587 commits, 199 author emails, since Jan 2025; 36.9k stars. Looks real.
- **How it works** (paths under `libs/cua-driver/rust/crates/`)
  - `cua-driver-core/src/batch_tools.rs:4-13`: `run_steps`, up to 64 steps in one call, each step re-checked, with `expect` checks and one final `observe`.
  - `script_tool.rs:4-24`: `run_script`, model-written JavaScript in a sealed QuickJS with only the `cua` API. 30 s and 100 calls by default.
  - `damage_settle.rs:4-23`: waits end at the first changed frame instead of a fixed sleep. macOS only.
  - `fast_path/mod.rs:4-17`: act on remembered targets with a last-moment check. Off by default.
  - `ui_tree_revision.rs:14-19`: refuses an action if the window tree has changed.
  - `platform-windows/src/dxgi_duplication.rs`: DXGI capture for fullscreen windows.
- **Missing or broken**: no takeover (my search found no user-input hook; `user_activity.rs:4-14` only delays a few Mac background actions), and no public live-frame feed in the TypeScript SDK. The issue search for "cua-driver" showed 480 open issues. Examples from that page: #6823 some Windows "background" routes use real foreground input; #3906 windows with long lists never return on macOS; #2688 crash on Intel macOS 14.1.2; #7930 Chrome on X11 ignores keys after background input.
- **OS**: Mac 13+ for the npm package, Windows x64/arm64, Linux X11 plus several Wayland desktops. Its own test ledger claims 122/122 Windows and 145/145 Mac rows (UNVERIFIED).
- **Notes**: on macOS, `create()` prefers a separate CuaDriver.app; pass `embedded: true`. The npm library had no PostHog text in it, but the separate CLI has telemetry **on by default** (`cua-driver/src/telemetry.rs:4-9`); if we ever ship the CLI, set `CUA_DRIVER_RS_TELEMETRY_ENABLED=false`. Several releases a week, so pin the exact version. **Skip the optional `cua-perception` add-on: AGPL-3.0.**

### 2. mzyazuan12/glide: port the loop
- https://github.com/mzyazuan12/glide. MIT. Last commit 23 Dec 2026. JavaScript plus one Objective-C helper. **19 commits, 1 author, 0 stars, one week old.** Take the ideas and code, not a dependency.
- **How it works** (all read, not run)
  - `src/loop.js:3-11`: the reply is a stream of lines; each runs when complete. No tool round trip per action.
  - `src/grammar.js`: the command language: `click 640,300 "Save as"`, `text`, `key`, `scroll`, `look`, `ask`, `done`.
  - `src/loop.js:951`: the next picture must be newer than the last action plus 120 ms; `:936-947` tells the model which area changed.
  - `src/loop.js:998`: long text is typed while the model is still writing it.
  - `src/aim.js`: moves the click onto the real control or words when the model is a little off.
  - `src/desk.js:88`: 12 pictures a second, longest side 1280, JPEG quality 0.55, newest always ready.
  - `src/loop.js:316-363`: owner input aborts the reply. Mouse and keyboard are tracked separately, so moving your mouse does not stop it typing. It resumes after 350 ms of quiet.
  - `src/safety.js`: words such as Send, Pay and Delete start a review, in many languages.
  - `src/agents.js:174-222`: **Codex app-server streaming in about 45 lines**, with shell, web and MCP switched off and `turn/interrupt` on stop.
- **Its speed claim** (UNVERIFIED): first command after 0.64 s with Claude Haiku 5.5. No Codex figure is given, so we must measure ours.
- **Missing**: Mac only. The helper `native/livedesk.m` (4,089 lines) would need Windows and Linux versions; cua-driver plus our own capture replaces it. It sends JPEG files on disk, not video.

### 3. saadkamal/opensky: learn, and port pieces
- https://github.com/saadkamal/opensky. MIT. Last commit 24 Dec 2026. JavaScript and Electron, Mac, Windows and Linux. 878 commits, 37 author emails in 10 days; 7.9k stars. Real, very young. **The closest thing to Jarvis.**
- **How it works**: `app/codex.js:82-100` starts `codex app-server --stdio`; `:308` gives it one `desktop` tool through `dynamicTools`; `:425` runs the tool call; `:399` asks for a faster service tier if the account has one. `app/input-guard.js` handles takeover by polling: pointer more than 5, 10 or 16 pixels off target means the owner moved it. It also copes with drifting game controllers and stuck keys. `app/controls/windows-helper.cs` reads Windows buttons in a separate process so a hung app cannot freeze us. `app/native.js` calls the system directly through `koffi`.
- **Speed** (its own numbers, UNVERIFIED): 3.47 s median from end of speech to first action using a ChatGPT subscription; 266 ms for local voice shortcuts that skip the model. **So a subscription brain through app-server feels like seconds, not Skydive speed.** Local shortcuts matter.
- **Missing**: one screenshot, then one batch, then wait. Glide's line streaming is faster in design.

### 4. colonelpanic8/freefall: learn the idea, with care
- https://github.com/colonelpanic8/freefall. MIT. Last commit 23 Dec 2026. Rust, Linux, Windows, Android. 479 commits, 19 author emails.
- **What it is**: an unofficial client that connects to **OpenAI's real Skydive** with the owner's Codex login. `docs/protocol.md` describes it: WebRTC H.264 video, Opus audio and a command channel to `chatgpt.com/realtime/sd`. I read this and did not connect.
- **Why care**: this is the only route I found to true Skydive speed on a subscription. **Risks**: undocumented, already changed once in December (version check returning 403), needs an account with Skydive access, uses up the owner's quota, and may break OpenAI's terms. If offered at all, make it an experimental switch, off by default, with the owner told the risk.
- **Good ideas to port**: `src/backend/takeover.rs:1-3` times a command from when it arrived, so queued work from before the owner touched the mouse never runs; commands need a fresh frame; `docs/protocol.md` "Parent-directed sessions" shows a slow planner guiding a fast operator through a short queue.

### 5. lymvista/DeskDive: learn the idea
- https://github.com/lymvista/DeskDive. MIT or Apache-2.0. Last commit 24 Dec 2026. Rust, all three systems. 121 commits, 38 author emails; 5.9k stars in 9 days.
- Useful target from `docs/benchmarks.md`: every held key and button is released within 100 ms of stop. It claims under 1 ms on X11 and 2.6 ms on Windows (UNVERIFIED), and says which cases were not measured.
- Its confirm step can only be answered locally, never by the AI or an MCP client. Copy that rule. No Node package, so not a dependency.

### 6. bytedance/UI-TARS-desktop: skip as a base
- https://github.com/bytedance/UI-TARS-desktop. Apache-2.0. Last commit 9 Oct 2026. **Archived** (GitHub search confirms; the page says 9 Nov 2026). 353 open issues, now frozen; #591 is "Missing clicks".
- `packages/ui-tars/sdk/src/GUIAgent.ts:116-430`: screenshot, model, act, sleep, repeat. No streaming. `packages/ui-tars/operators/nut-js/src/index.ts` uses `@computer-use/nut-js` 4.2.0 (Jan 2025), a fork of nut.js, whose public repo last changed in May 2024. Stop is checked between steps; I found no owner-takeover hook.
- Still worth reading: the operator interface and the model action parser.

### 7. microsoft/OmniParser: skip for v1
- https://github.com/microsoft/OmniParser. Last commit 24 Nov 2026. Python.
- **Licence is mixed**: the LICENSE file is CC BY 4.0, the README badge says MIT, the new v3 icon weights are described as MIT, and **the older Ultralytics-based detectors stay AGPL** (README lines 16, 70-71). `requirements.txt` still installs `ultralytics`.
- Needs PyTorch and OCR packages, too heavy for "a couple of commands". Current GPT vision models can point at things directly. Reconsider only for weak local models.

## Small Node packages

| Package | Licence | Use |
| --- | --- | --- |
| `uiohook-napi` 1.5.5 | MIT wrapper; the bundled libuiohook source is **LGPL**. Fine as an npm dependency, keep its notices, do not paste its code in | **Use** for takeover and double Escape. Prebuilt for all three. Wayland not covered. On macOS it needs an input permission |
| `node-screenshots` 0.2.9 | npm metadata says Apache-2.0 while the packaged LICENSE is MIT text; both permissive | **Use** for the first frame feed. Polls; no change events |
| `usecomputer` 0.3.0 | MIT | Backup for fast clicks. Global listening is Mac only |
| `robotjs` 0.9.1 | MIT | Backup. Alive again (Aug 2026), no accessibility tree |
| `@cherrystudio/computer-use` 0.4.2 | MIT | Good typed SDK, but **needs Node 24**; our plan is Node 22 |
| nut.js | Apache-2.0 | Skip, public repo stale since 2024 |

Also seen: `vercel-labs/agent-desktop` (Apache-2.0, tidy `--skeleton` trees and stale-ref errors, ships a CLI and a C library, no Node SDK in its README; good ideas), `QwenLM/open-computer-use` (Apache-2.0, contains a cua-driver copy, says it has an unresolved Mac crash), `amontlabs/lcu` (MIT wrapper around OpenAI's own closed runtime from the ChatGPT app: do not redistribute), `PallavAg/skydive-mac-cli` (MIT, macOS 26+, hands a task to the owner's installed Skydive by pressing its buttons: a cheap optional extra).

## Star warnings

- `walidboulanouar/freefall`: 41.8k stars in 9 days with 69 commits, 2 names doing most of them. There is real code (about 120k lines) and thousands of issues, so it may be hype, not fraud. I could not prove either. Its stars say nothing about quality. Not the same project as colonelpanic8/freefall.
- Several names collide ("open-skydive", "OpenSkydive", "freefall", "opendive"). Projects in this wave warn about fake download sites. Install only from the exact repo or npm name above.
- Every Skydive alternative is under two weeks old. Treat all their benchmarks as marketing.

## What real Skydive does (OpenAI's page)

Live video of the whole desktop plus audio straight into the model. The owner's input always wins; moving the mouse takes over, and Escape twice stops. It pauses for review before sending or deleting. It claims 17x faster than the old computer use, 26x on the fastest tier. The page mentions no API. We can copy the feel (streamed commands, takeover, review), not the model's live video input.

## Suggested build for Jarvis

1. **Frames**: `node-screenshots` at 5 to 12 pictures a second only while a task runs, longest side 1280, JPEG. Skip identical frames and keep the newest with a timestamp. Later, swap in ScreenCaptureKit and DXGI, which report changes.
2. **Brain**: one warm app-server thread. The model answers in command lines; run each from `item/agentMessage/delta`. Same grammar for base URL and API key providers.
3. **Hands**: cua-driver, pixel click first, with accessibility used to correct the aim and to verify. Use `run_steps` when the steps are certain.
4. **Takeover**: uiohook runs in its own small process. Any real owner input aborts the model turn and the driver call and releases held keys. Escape twice ends the task.
   - Telling our events apart: macOS tags them (`livedesk.m:276-280`), Windows checks `LLMHF_INJECTED` (`takeover/win32.rs:57-63`). uiohook exposes neither, so v1 ignores events that match our own last target within a few milliseconds, or uses the pointer-distance check from OpenSky. A small native helper is the proper fix.
5. **Safety**: local review card for send, pay, delete and install. Only the owner can approve, never the model. Never touch password or permission prompts.
6. **Local shortcuts**: "scroll down", "open Notes" and "stop" run without the model.

## Not tested

- macOS and Windows behaviour, permission prompts, Retina and multi-screen scaling, Wayland. **First job on the owner's real laptop.**
- Any live model or account. No login or key was used.
- Glide's test suite: the sandbox's safety check blocked running it, so Glide is judged from its source only.
- Per-repo GitHub API was not available, so commit counts come from git, stars from search, and issues from public pages (summarised by a page reader).

Clones kept in `/tmp/claude-0/s/764899734250/scratchpad/lab/oss/screen` (575 MB). My test scripts `t1.mjs` to `t5.mjs` are in its `run-cua` folder.
