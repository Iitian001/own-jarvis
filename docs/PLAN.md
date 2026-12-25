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
"When I say work mode, open Chrome, VS Code and Spotify ..."
- [x] Shapes and rules (`shared/protocols.ts`), saving (`store.ts`), reading the owner's sentence (`words.ts`), running side by side (`run.ts`), starting by itself (`starts.ts`), clean desk with Undo (`sort.ts`), ready-made ones (`ready.ts`)
- [ ] `server/protocols/module.ts` and its line in `server/main.ts`: nothing calls the files above yet
- [ ] The page: list, make, change, try without effect, run, delete
- [ ] Tests (there are none yet), then one sentence that opens and places several programs on real Windows
- [ ] Try to break it: a start by itself never sends, pays, deletes or takes the mouse from the owner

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
All of these are changed in the code. Nothing here was seen on Windows yet: a point is done when it works on the laptop.
- [ ] **First: the new Notepad of Windows 11 lost words while Jarvis typed.** In the logs always the end of one group of up to 8 keys was gone, and later groups arrived. Most likely, not proven: Notepad drops waiting keys while something reads its text. Now nothing reads while keys are on their way, every piece is checked before the next one, only what is missing is added, and the clipboard is the last way (what was in it is given back). Typing begins only when the cursor rests, and nothing is typed again across an Enter in a program where Enter can send. Where the text box takes text directly, no keys are used. Code: `native/windows-hands/src/sure.rs`, `typed.rs` (rules, with tests), `clip.rs`. Other programs keep the fast way
- [ ] Closing Task Manager: cannot be done, because it runs with higher rights. Jarvis says so
- [ ] Old Calculator (Windows Server): gets keys of the number pad instead of buttons. "work out 12 plus 30 and copy it" works in one sentence. Whether its answer can be read is not known; otherwise Jarvis tells its own count and says so
- [ ] "Save it as my house in pictures" is understood without the AI. "as a pdf", "as my template", "as the same file" still go to the AI
- [ ] A page that does not load is no longer "Done": Jarvis says that it did not open and why (`server/fastlane/pages.ts`)
- [ ] Own names: "call music.example.in my music app", "open my music app and play the top song", "show my names", "forget my music app", and the list in Settings. "Open <address> and play a song" presses a plain Play button (`server/fastlane/names.ts`)
- [ ] Black spot in the middle of the core of light: could not be made to appear on Linux, neither before nor after. The places in the drawing that can give an impossible number are closed; look at it on a computer without a graphics chip
- [ ] Drawing without a graphics chip is measured and gets at most about a quarter of the time, otherwise a still picture, also when the quality was chosen by hand; the owner is told. `jarvis.exe` gives a busy but living server 3 to 7 minutes instead of 30 seconds, and a little more priority
- [ ] Measuring in `server/improve` takes 9 pairs in changing order (`compare.ts`), so the same code should no longer count as faster. `tests/improve/slower.test.ts` was not run again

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
