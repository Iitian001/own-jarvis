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
- [x] `server/workshop/module.ts` and `flow.ts`: plan, several agents write, run, check, repair (3 rounds at most), show, "make it blue", undo. `shop.ts` keeps the projects, `check.ts` tries them
- [x] The page for projects (`web/src/views/workshop`); council in the agents view, with its own box to ask
- [x] A folder the owner already has: read, explained, changed only after a yes to every line
- [x] Reached plan limit and Stop in the middle: what is there stays, "Go on" continues (tested with a practice AI)
- [x] Second reading: files the owner changes during the work are kept, a locked Jarvis builds nothing, a held file is tried again (virus scanner, OneDrive), Hindi names, damaged records, and the box proves itself first, so a box that Windows does not start is said plainly and not "repaired"
- [ ] One whole project on real Windows with a real AI: a page, a program with photos, a folder. **Nobody has done that yet**
- [ ] Only plain pages and single Node programs without packages. No React, no Python, no programs with a window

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

### 4. Posters in the real Paint. Branch `work/poster`
"Make a poster in Paint: THE LAST SUNRISE", "make 3 doomsday posters in paint", "make a poster in paint from my picture burning sky with the title NO TOMORROW". Tool for the chat model: `paint_poster`.
- [x] `scene.ts`: four layouts (sunrise, meteor, storm, black sun) in five moods as plain filled shapes. `words.ts`: the sentences. `paint.ts`: mouse and keyboard in both Paints. `picture.ts`: reads the saved PNG, so a lost shape or a line in the wrong place is seen and painted again. `review.ts`: the painter may touch only tools and its own two files, only in the window it opened
- [x] How: Paint opens a sheet that has a strip with a pot for every colour under it; the brush is dipped there with Paint's own colour picker, and the strip is cut off at the end. Nothing of the scene is prepared
- [x] On Linux on a pretend Paint of both kinds: whole posters without a question, owner's mouse in between, a lost shape, Esc twice, two in a row, the tool
- [x] Read once more and repaired, seen on the pretend Paint only: small screens and screens at 125% and 150% (the size of the sheet is measured, not assumed); a title keeps its place when Paint takes only small letters; a file name with a number like "(2)" or a long one no longer asks; several posters of one scene get different titles; "open paint and make a doomsday poster", "one meteor and one storm"; after a stop it says which unfinished file is there
- [ ] **On real Windows no poster was finished yet.** GitHub starts no machine since 25 Dec, 13:33 UTC (billing). Run the jobs `poster` (older Paint) and `poster11` (new Paint) by hand, or on the laptop: `node --import tsx tests/windows/poster-live.ts`. Look at the folder `pictures`. Not sure there: the size of letters in the new Paint, corners at the edge, speed
- [ ] The copy of the owner's picture (Windows' own drawing part cuts it) was never run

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
