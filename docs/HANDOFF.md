# Hand-off (24 Dec 2026, evening, after testing on the owner's laptop)

**State: the parts work together on the owner's real Windows laptop, with the owner's real ChatGPT plan.** The owner's own small edits are in. Work continues in the cloud.
Read `docs/ARCHITECTURE.md` for how it fits together and `docs/BUILD-REPORTS.md` for what each part does. Where those two disagree with this page, this page is newer.

## Tested on the laptop (Windows 11, 12 cores, 125% screen scale)
| What | Result |
|---|---|
| Type check, all unit tests, voice loop with real speech engines | Pass |
| Browser tests | Each one passed during the day. **The last rerun on the final code was not finished** (battery empty, computer overloaded): `core/page`, `ui/views` and `voice/approve` ran into the time limit, `ui/setup`, `ui/page`, `ui/weak`, `screen/browser` were not reached. Run them all first |
| `tests/windows`: start, tools, voice, helper self-test (38 passed, 1 skipped: no music was playing), `screen-live.ts` | Pass |
| Real ChatGPT plan: plain answer, calculator tool, web search, four answers at once | 8 of 8 right. First word 1.3 to 1.8 s when quick, 5.6 s for the first one after a start, 6.6 s with a web search |
| Real model working the screen: "open the calculator app and then work out 12 plus 30 in it" | All steps done, 8.7 s, each button asked first |

Not tested: `tests/windows/picture.ts` (weak computers), a real WhatsApp, mail or calendar message, pictures as input, other providers with a real key, a second monitor.

## Found and fixed here, each with a test that failed before
- **After opening a program Jarvis typed into the window that was still in front.** It now waits for the new window, and touches nothing if it does not come (`arrived()` in `server/screen/control.ts`).
- A plan with no steps counted as "done", so nothing happened and nothing was said. The chat now gets the sentence.
- The question before "Send" cut texts at 200 letters, left out ticked boxes, and could miss the newest text. It now reads every field again from the window (`fresh` in the helper's `fact`).
- Stop or Esc twice between two steps did not end the work. "please stop" and "hey jarvis stop" did not stop it either.
- Work that came in between could make the next words land in the wrong window. After a yes, Jarvis took the window while the owner was still typing.
- The final Send or Save button is pressed only on the right site, and the question names the site.
- A plan asks before it opens an address with a query or a long path, a program that runs commands, or a file on another computer. A pay or delete button that claims to be a text field asks.
- Words spoken in a private chat were kept on disk for 30 days.
- The program in front was unknown when its window got its title late. One line colour in the `vigil` theme was too faint. Tests left files behind and hung on Windows.

## Next steps, in order
1. **Too many questions in harmless programs.** Calculator asks for every single digit. The rule "default to asking" is right, but the owner will not use it like this. Idea: one question for a whole plan in one program, showing all its steps.
2. Rulings in `docs/research/challenge.md` that the code does not follow yet: the session is a cookie (it must be a token in `sessionStorage`); no own `plan-limit` state (it uses `quota` and guesses 10 minutes); keys use `@napi-rs/keyring`, not DPAPI; the database is `better-sqlite3`, not `node:sqlite`. `tests/windows/start-smoke.mjs` uses the cookie too.
3. In the helper itself (Rust): task numbers, one-use tickets, one-use approval for `com` (nothing calls `com` today), and refusing `\\host` paths. The server covers these today; the helper should not have to trust it. `prototypes/speed-verify/patch.py` explains each one.
4. `finish()` checks that the expected text is on the page, not that nothing was added (an extra Cc, for example).
5. Right after a start, until the list of programs is loaded (about 1 s), "open calculator" goes to the slower planner.
6. Run `tests/windows/picture.ts` and finish "weak computers" below.
7. Write `THIRD_PARTY_NOTICES.md` (the lists are in the build reports), remove the unused `ai` and `@ai-sdk/*` packages, let the Windows workflow run the full tests. Then attack the whole app and fix what gets through.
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
Holes found by attacking the prototypes. On 24 Dec most were closed in `server/screen` and `server/fastlane` (see "Found and fixed here"); what is left is in "Next steps", 3 and 4. The full list:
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
