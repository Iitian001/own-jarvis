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
- [x] A process of its own (`jarvis.exe --top`, `top.rs`), started and restarted by `side.rs`. When it ends, the window, the icon and the server keeper go on. Its log is `logs/bar.log` in the data folder
- [x] Command bar: type, paste, history, answer in the bar, Stop, Open in Jarvis, microphone key, focus back to the program that was in front. A taken shortcut falls back to the one with Shift and is said plainly
- [x] Glass display: steps, the next target, light at the screen edges, questions. Only real input answers (`real.rs`); a long question must be read to its end first
- [x] Server part `server/overlay`, page Settings > On top, sentences ("open the command bar", "turn off the glass display", "change the command bar shortcut to Ctrl Alt K")
- [x] Screen control waits while the owner types in the bar. The windows are tool windows that clicks fall through, and they ask Windows to leave them out of pictures
- [x] Started once under Wine with a practice AI: opened, typed, answered, a question allowed and refused, ended with its parent. Wine has no see-through windows and no caret positions
- [x] Read through a second time and repaired: a held Ctrl+Alt that Windows forgot (after Ctrl+Alt+Del or a locked screen) can no longer turn a typed Y into a yes; the bar does not close when it is opened during screen work, and always has Stop then; a bar that hangs is ended after about 30 seconds and started again; a crash in any part of it starts it again; the bar shows the words while the owner speaks, and why the microphone did not start; long texts end at their last line; the glass stays away from our own window and from the bar on narrow screens
- [ ] **Never run on real Windows.** To look at there: transparency, focus in programs run as administrator (keys and clicks there do not reach us), several screens and scales, the microphone key, screen control with the glass on, CPU while it moves
- [ ] The touch keyboard, Win+H dictation and input methods (Chinese, Japanese) cannot type into the bar: only real keys count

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
