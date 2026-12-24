# Hand-off (24 Dec 2026)

**State: the app is written, but not joined and tested as a whole.** The owner now continues on the Windows laptop; the cloud work has stopped. No real ChatGPT login and no real model has been used yet.
Read `docs/ARCHITECTURE.md` for how it fits together and `docs/BUILD-REPORTS.md` for what each part tested, did not test, and needs from the others.

| Part | State |
|---|---|
| Foundation, sign-in and providers, tools and memory, swarm and skills, voice, screen control | Written, with a report. Each part's own tests were run on Linux |
| Interface (`web/`) | Mostly written. Its agent was cut off by the usage limit, so there is no report; its newest edits and tests are unchecked |
| Joining the parts, licence notices | **Not done** |
| Attacking the finished app | **Not done** |
| Closing the helper's holes (section "MUST READ for screen control") | **Not started.** The fixes exist in `prototypes/speed-verify` for an older copy; `patch.py` there explains each one |

Last check of the code pushed here: `npm run typecheck` gives 0 errors. The full tests were not run on this final version.
Real Windows (GitHub's machine, versions of 24 Dec, about 08:45 UTC): the app started in 3.5 to 4.2 s; helper self-test 36 passed, 0 failed, 2 skipped. `tests/windows/picture.ts` failed, see "weak computers".

## Next steps, in order
1. On the laptop: `npm install`, `npm start`, `npm test`, then the scripts in `tests/windows`. Fix what fails.
2. Close the helper's safety holes before the owner uses screen control for anything real. Every item needs a test that fails on the old code.
3. Join the parts: go through "Needs from the other parts" in `docs/BUILD-REPORTS.md`. Two items there are already fixed: the crash in `server/providers/net.ts` and the double `tools/recheck` route.
4. The owner signs in with ChatGPT. Check a plain answer, a tool, a web search, a picture and four answers at once. Time the first word.
5. Check every ruling in `docs/research/challenge.md` against the code. `tests/windows/start-smoke.mjs` still uses a session cookie, which that report rules out.
6. Fix the start sequence and animation on weak computers.
7. Write `THIRD_PARTY_NOTICES.md` (the lists are in the build reports), then attack the whole app and fix what gets through.
8. About 20 real tasks on the laptop: record success and time. Only then compare with Skydive.

## MUST READ: `docs/research/challenge.md` overrides the older reports
Its rulings are requirements for the app, and integration and attack work must check every one:
- Fix all 6 kernel and memory holes (section 5); port `prototypes/fact-check` fixed copies and keep `kernel-holes.ts` as a regression test. Taint labels are set BEFORE a tool runs and are stored per chat.
- No session cookie: token in `sessionStorage`, sent as a header and as the first WebSocket message.
- ChatGPT plan: tools in the `jarvis` namespace, prompt in `instructions`, allow-listed fields only, no SDK retries, own `plan-limit` state. Use `strict-siwc.mts` as the test server.
- `web_search` is a Jarvis tool through the gate, never hosted search inside the reply.
- Approvals by consequence (table in section 5). Sending asks unless the owner named that recipient in the request. Pay, permanent delete, shell, install, locks always ask.
- Auto mode does not cover the screen until the 5 fixes in section 7 exist; screen control stays off until the Windows owner-input watcher works.
- `node:sqlite` and Windows DPAPI for secrets are the recommended choices.
- When switching provider, old turns go as JSON, never as free text that can pose as the owner.

## MUST READ for screen control: `docs/research/speed-windows.md`, sections 3 and 6
Holes found by attacking the prototypes. The app was copied from the unfixed versions, so check that each is closed in `native/`, `server/screen` and `server/fastlane`, with a test:
- An approval works once, expires, and covers everything filled in on that window ("pay Priya 100" must not approve "pay Mallory 90000").
- A stopped or replaced task never acts again (task numbers in Node and in the helper). Two tasks never share the hands.
- Owner mouse or keys pause for the whole task, also between two messages. Slow movement adds up.
- "please stop", "ok stop", "hey jarvis stop" stop. "volume up" runs once.
- The site is checked again at the final button. Web pages cannot disguise a button as a text field or tab.
- Only plain local paths open. Start menu: only an exact match of the app the owner named, never uninstallers. Addresses made by the model with a query or long path ask.
- Office automation (`com`) uses the same one-use approvals.
Speed facts for honest wording: real-Windows helper numbers are in the "Windows app" runs; do not claim "faster than Skydive" until it is raced.

## Must fix: weak computers (seen on real Windows without a graphics chip, 24 Dec)
Pictures: the "Windows picture" workflow (`tests/windows/picture.ts`).
- The start sequence was still showing lines more than 60 s after opening. It must follow the clock, end within 3 s whatever the frame rate, and never hold back the chat box.
- The animation used so much processor that the helper failed to fill a box (`not_found` after 4.9 s). Lower the quality by itself when frames are slow, down to a still picture; pause drawing while the window is covered or hidden and while Jarvis uses the screen.
- Done when `tests/windows/picture.ts` passes and its first picture shows the chat, not the start sequence.

## Proven with the prototypes, and how
| Part | Result | Where |
|---|---|---|
| ChatGPT sign-in + streaming + tools | Full loop works against a FAKE server; OpenAI's real sign-in page accepted our request and we stopped there | `prototypes/chatgpt-signin`, `docs/research/chatgpt-auth.md` |
| Other providers by URL + key | Tested against a fake server | `prototypes/providers`, `providers.md` |
| Interface (animated core, 4 themes, all screens) | Working prototype, sample text | `prototypes/interface`, `hud.md`, `docs/images` |
| Swarm, budgets, stop switch, tamper-evident log, skills | 11 automated tests pass on Linux, tiny local model | `prototypes/swarm`, `ultron.md` |
| Memory, reminders, approvals core | Prototype with tests | `prototypes/assistant`, `agent.md` |
| Screen control on a virtual Linux desktop | 18/18 safety and 18/18 behaviour tests | `prototypes/screen-hands`, `prototypes/screen-brain`, `screen-control.md` |
| Real Windows machine | Real click and typing confirmed by the test window | `.github/workflows/windows-probe.yml`, `windows-ci.md` |
| Open source: what to use, port, avoid | Decided | `open-source.md` |

## Notes
- GitHub runs the Windows workflows when the files they watch change. Put `[skip ci]` in the commit message to avoid that.
- Prototypes are Linux-era experiments: some contain absolute paths under `/tmp/claude-0/...` and expect npm installs. Reuse the code, do not run them blindly.
- Reports mention lab paths; `prototypes/` holds the source. Models, recordings and third-party clones were left out; `open-source.md` lists where to download them, with checksums.
- `voice/src/phonemize-upstream.mjs` comes from another project: check its licence before shipping.
