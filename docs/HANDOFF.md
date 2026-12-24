# Hand-off (24 Dec 2026)

**State: research and separate prototypes. The Jarvis app itself is not built yet.** Nothing here has been run with a real ChatGPT login or on the owner's laptop.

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

## Proven, and how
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

## Unfinished when this was written
- **Voice**: `prototypes/voice` is partial; `voice.md` is a stub.
- **Fast Windows helper**: `prototypes/windows-hands`, partial.
- **Speed layer** (instant commands, planning during speech): `prototypes/fast-brain`, partial.
- **Screen safety**: the word-list check was beaten; `screen-control.md` has the replacement design in progress.
- **Final fact-check and build plan** (`SPEC.md`): not written yet.
Check `git log` first: a cloud session may have pushed finished versions since.

## Next steps, in order
1. Finish the four items above, then write `docs/research/SPEC.md`.
2. Build: approval gate and log, sign-in and streaming, interface, tools and memory, voice, Windows screen control, swarm.
3. On the laptop: owner signs in; time the first word; run about 20 real tasks and record success and time.

## Notes
- Prototypes are Linux-era experiments: some contain absolute paths under `/tmp/claude-0/...` and expect npm installs. Reuse the code, do not run them blindly.
- Reports mention lab paths; `prototypes/` holds the source. Models, recordings and third-party clones were left out; `open-source.md` lists where to download them, with checksums.
- `voice/src/phonemize-upstream.mjs` comes from another project: check its licence before shipping.
