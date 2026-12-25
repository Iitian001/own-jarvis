# Plan: the one list for laptop and cloud

Read this first, wherever you work. Change it in the same commit as the work, so the other side always knows the truth.
`docs/HANDOFF.md` says how things fit together, `docs/TESTED.md` says what was really tested.

✅ done · 🟡 half done · ⬜ not started. "Done" means built and tested on GitHub's Windows. What only the laptop can prove stands under "Laptop".

## Switching between laptop and cloud
1. **Only one side works on a branch at a time.**
2. **Before you start:** `git switch <branch>`, `git pull`, `npm install`, read this file.
3. **Before you stop, also in the middle:** update this file, then commit and push. Half-finished work is fine on its own branch, never on `main`. The cloud computer is thrown away: what is not pushed is lost.
4. `main` must always start. Join a branch into `main` only when `npm run typecheck`, `npm test` and the Windows checks on GitHub are green.
5. Before joining, bring the branch up to date: `git merge origin/main`.
6. If `native/` changed on both sides, do not merge the `.exe` files by hand: `node native/build.mjs` makes them and `SHA256SUMS` again.

To continue, start Claude Code in this folder and say: **"Read docs/PLAN.md and continue with <name of the part>."**

## Who works on what now (25 Dec 2026)
- **Cloud:** `work/protocols`, `work/workshop`, `work/overlay` and `work/faults` (the known faults below). Please do not change these four branches on the laptop until this line is gone.
- **Laptop:** the owner tests `main`. Write what goes wrong under "Found on the laptop" at the end of this file, or tell Claude in the chat.
- By the owner's wish the cloud runs no Windows tests for this round: what it adds is built, but not tested until the owner tried it.

## ✅ Done, on `main`
| Part | Where |
|---|---|
| Chat on the ChatGPT plan, other providers by address and key | `server/brain`, `server/providers`, `server/auth` |
| Memory, reminders, watching things, voice, many agents at once, email, tool servers | `server/memory`, `schedule`, `voice`, `swarm`, `mail`, `mcp` |
| Jarvis improves its own code, with a way back | `server/improve` |
| Web versions: YouTube, WhatsApp, Telegram | `server/fastlane/web.ts` |
| **New:** "I cannot watch for your mouse and keyboard" is fixed; `npm run doctor` | `native/windows-hands`, `server/screen/hands.ts` |
| **New:** Jarvis is a Windows program with its own window, icon next to the clock, Ctrl+Alt+J, starts with Windows, comes back after a crash | `native/windows-app`, `scripts/app.mjs` |
| **New:** works in Notepad, File Explorer, Settings, Paint, Calculator, Control Panel, and across them | `server/fastlane/programs.ts` |
| **New:** real YouTube songs are found; "Playing" is said only when the player is seen; emails keep capitals and commas | `server/fastlane` |

## 🟡 Half done, each on its own branch
All three hold the newest `main` and pass the type check. None of them can be used yet.

### 1. Protocols: one sentence starts many things. Branch `work/protocols`
"When I say work mode, open Chrome, VS Code and Spotify ..." **Built, ready to try on the laptop. Nobody ran it on Windows yet.** On Linux the new tests (`tests/protocols`) passed on a pretend desktop, and the page was looked at once.
- [x] Registered (`server/protocols/module.ts`). `server/brain/chat.ts` asks it before the fast lane, only with the owner's own words
- [x] Make by saying it (English, Hinglish), see the steps, "yes" or "no". Steps the rules do not know go to the model once (`draft.ts`); what it writes is read by the same rules
- [x] By voice or text: run, "try work mode", "what does work mode do", "add paint to work mode", "remove ...", "start work mode every weekday at 9", "never start work mode by itself", "turn on the good night protocol", "delete work mode" (asks)
- [x] Several tasks in one sentence without saving: up to 30, programs start together, also without commas when every name is known
- [x] Page "Protocols": make, change as lines, try without effect, run, on and off, delete, earlier runs. The steps of what runs now stand over the input on every page, with Stop and Undo
- [x] Starts by itself: time, laptop start, wake, program opens or closes, battery, charger, download, network. It waits up to 10 minutes for the owner's hands to rest, asks before closing, and leaves out steps that write, press or send
- [x] Tools for the chat model: `do_together`, `protocol_list`, `protocol_run`, `protocol_draft`. They refuse once the chat has seen outside text
- [x] Read once more from the owner's sentence to the end, and repaired: a start by itself gave up for 10 minutes after one touch of the mouse; "open Spotify, WhatsApp and Google Chrome" was not understood; long lists of files made a sentence slow; the yes for Clean desk became worthless when a download ended meanwhile; Esc twice did not end the answer of the model that had started it; damaged rows closed the page; the chat kept "working" after a protocol; what is said by "Run now" was not shown or spoken
- [ ] On the laptop: windows really land left and right; start with Windows "fast startup" (read from the Windows log); wake after sleep; network names; brightness and lock
- [ ] A timer or reminder as a step; choosing between two programs of the same name by voice; a "say it again differently" for a draft (today: change it on the page)

### 2. Workshop and council. Branch `work/workshop`
"Build me a website for my shop." "Ask the council whether I should ..."
- [x] Safe files and versions of a project (`server/workshop/files.ts`)
- [x] A box for programs that Jarvis wrote (`native/windows-box`, `server/workshop/box.ts`), with tests
- [x] Council: first version in `server/swarm`, with tests on a practice AI
- [ ] `server/workshop/module.ts`: plan, several agents write, run, check, repair, show, "make it blue", undo
- [ ] The page for projects; council in the agents view
- [ ] Reached plan limit and Stop in the middle; one whole project on real Windows

### 3. Command bar and glass display in Rust. Branch `work/overlay`
Ctrl+Alt+Space opens a small bar over any program; a thin layer shows what Jarvis does.
- [x] Written in `native/windows-app/src`: drawing (`draw.rs`, `pic.rs`, `glow.rs`), connection to the server (`live.rs`), only real clicks and keys of the owner count (`real.rs`), what Jarvis does now (`work.rs`)
- [ ] **These six files were never compiled:** `main.rs` does not name them with `mod` yet. Expect errors first.
- [ ] The windows themselves, the shortcut, focus back to the program that was in front
- [ ] Screen control must not see it, press it, or count it as something in the way
- [ ] Pictures and times on real Windows

## ⬜ Faults that are known
- [ ] **First: the new Notepad of Windows 11 loses words while Jarvis types** ("Milk and bread" becomes "Milk and"; lines can break in the wrong place). Jarvis notices and says "The field shows something else than I typed." See `native/windows-hands/src/input.rs` and `eyes.rs`; `tests/windows/typing-probe.ts` in the history of `work/programs` measures it. The laptop has this Notepad, so it is the best place to fix it
- [ ] The Windows 11 check (`programs11`) is red: 6 of its 7 failures are this Notepad, the other is closing Task Manager. The other 12 regular Windows checks were green on 25 Dec
- [ ] Old Calculator (Windows Server): "work out 4500 plus 1250" ends with "I cannot find Four"
- [ ] "Save it as my house in pictures" is not understood without the AI
- [ ] A page that does not load is still answered with "Done"
- [ ] Own names for own sites ("open my music app"), and "open <address> and play a song" there
- [ ] A small black spot in the middle of the core of light on computers without a graphics chip
- [ ] `tests/improve/slower.test.ts` fails now and then: the same code can measure more than 10% faster. The measurement needs more rounds

## ⬜ Not started
Phone access · camera · Outlook sign-in · world map · a race against Skydive (never claim "faster" before)

## Laptop: only the owner's laptop can prove these
- [ ] `npm run app`: own window, icon next to the clock, still there after a restart of Windows
- [ ] `npm run doctor`: everything fine, and it sees the real mouse
- [ ] "open youtube and play jadugarni song": a song really plays (GitHub's machine is asked to sign in)
- [ ] "open notepad and type hello", "open calculator and work out 12 plus 30"
- [ ] Move the mouse while Jarvis works: it pauses. Esc twice: it stops
- [ ] Sleep and wake; a whole day without a stop
- [ ] Voice with the real microphone
- The rest of the list is in `docs/TESTED.md`

## Tools on the laptop
Node 24 and Git are enough for everything except `native/`. For Rust parts also: Rust (https://rustup.rs) and "Desktop development with C++" from the Visual Studio Build Tools. Without them, push the branch: the cloud can build `native/`.

## Found on the laptop
(nothing yet)
