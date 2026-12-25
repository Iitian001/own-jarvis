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

### 4. Journal: what was asked, how it went, why not, how long. Branch `work/journal`
SQLite on the laptop, table `journal`, one line per thing asked. **Tested on Linux with a practice AI and a pretend desk; never run on Windows.**
- [x] A line holds: time, typed / spoken / by itself, the sentence, the way (instant, recipe, plan, protocol, chat, mission), the result, the reason in Jarvis's own words, times in total and per step, programs, Jarvis's version, links to run and chat. For speech also what was heard. Said again or corrected within a minute is noted. A crash in the middle becomes a line at the next start
- [x] Written after the answer (`collect.ts` only listens to the event bus). Measured on Linux: far below 1 ms in the instant lane
- [x] Never private chats. Typed text, messages, passwords, codes and keys are cut out before anything is saved (`words.ts`)
- [x] 30 days, at most 10,000 lines or about 5 MB; older ones become numbers per day, kept 400 days. Deleting a chat deletes its lines. One switch with "learn"
- [x] Page "Journal": search, filters, the last 7 days, before and after an update, delete a line, a day or all. "What went wrong today", "show me the journal", "aaj kya galat hua", "journal dikhao"
- [x] The Improve page gets ideas from it: failed or not understood twice, said again, or broken by an update. A goal only from the owner's own whole sentences
- [x] A report: the button on the page, or `npm run report`. Masked by a list of allowed words. Nothing sends it, git ignores it
- [x] Second look by somebody who tried to break it (`tests/journal/holes.test.ts`). Repaired: a password said in front of the word ("swordfish is my password"), spelled-out numbers, Hindi digits and Hindi messages, the last words heard by voice, bare answers to "what should I write?", "write my ..." as text, everyday words of a window's name or of typed text in the steps, private chats that start several tasks at once, notes with message texts in them, lines of the same moment missing on the page
- [x] Deleted is gone everywhere: the line, "you then said" in the line before, the ideas and notes from it, and reports written after it. Notes that have nothing to do with it stay
- [ ] On the laptop: use it for a day, then look at the lines. Is something in there that should not be? Is a reason empty or of no use?
- [ ] What the rules for cutting out cannot know: private things said as a normal order or question ("create a folder named Divorce") stay readable in the journal. The masked report hides them
- [ ] A chat answer that was wrong counts as "done" unless the owner says it again or corrects it. Speech that Jarvis did not take as meant for it is not written down
- [ ] Deleted lines stay up to 7 days in the daily copies of the database (`<data>/backups`)

### 5. Downloads of pictures and videos. Branch `work/media`
"Download 3 doomsday pictures and a video." Free sources without a key: Wikimedia Commons, NASA, Openverse (`server/media`).
- [x] Sentences in English and Hinglish, "2 more", "open them", "download this: <address>", and the tool `download_media` for the chat model
- [x] Saved in Pictures/Jarvis and Videos/Jarvis with `Sources.txt` (title, author, licence, address). Only http(s), nothing from the home network, type checked by the first bytes, limits, never over another file, Stop leaves no half files
- [x] Pictures proven on Windows 11; the choice for "doomsday" (own scenes such as burning sky, volcano, ruins) was looked at by eye
- [x] Second look (Linux, the whole app and page, real internet): the owner's own long sentence works without an AI; "do not download https://..." and "... and email it" no longer download; the chat stays at the newest answer when pictures come late; "volcano" no longer brings Mars or leaves
- [ ] **A video on real Windows**: run the job "media" (`node --import tsx tests/windows/media-live.ts`) once GitHub starts machines again, or say it on the laptop
- [ ] A library that is busy is left alone for ten minutes; for videos then only NASA is left (space, sun, hurricanes)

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

**Skill packs** (branch `work/skills`; how to write one: `skills/packs/README.md`)
- [x] 37 ready-made guides in four groups, as files of the code, loaded only when needed, on and off by sentence and on the Skills page; missions, council and workshop get one fitting guide as text
  - Developer (11): `code-review`, `find-the-cause`, `plan-a-feature`, `tests-that-catch`, `check-a-page`, `ship-and-watch`, `speed-check`, `data-and-api-design`, `cloudflare-choice`, `cloudflare-state`, `cloudflare-deploy`
  - Designer (6): `design-craft` (the owner's own, whole, 12 parts), `design-review`, `accessibility-check`, `posters-and-pictures`, `small-design-system`, `interface-texts`
  - Security (11): `secure-code-review`, `threat-model`, `dependency-check`, `leaked-secrets`, `web-app-check`, `static-analysis`, `security-report`, `phishing-check`, `incident-first-hour`, `harden-laptop`, `insecure-defaults`
  - Founder (9): `idea-check`, `plan-review`, `customer-talks`, `pricing-check`, `pitch-and-investors`, `launch-planner`, `weekly-review`, `first-hires`, `competitor-research`
- [x] All of them read again line by line by a second agent, licences and `design-craft` compared with the sources, tools checked against the code. Repaired: a password is never shown, also not its first letters; two design rules that gstack has from another author are out; searches in code say what they leave out, and `find_files` now also reads Vue, Svelte, Terraform, Docker and similar files; many more sayings, words such as website/site and laptop/computer count as one, web addresses in a sentence no longer disturb
- [x] Finding, on Linux without a model: every sentence in `tests/skills/packs.test.ts` finds its guide, small talk and simple orders find none, "open notepad" stays instant. With the practice AI loaded from the chat: all of Developer, two of Designer, three of Security, two of Founder. Skills page looked at in the browser, wide and at phone width
- [ ] Finding goes by sayings: of 20 new sentences nobody had prepared for, 13 found their guide. For the others the model must look into the group by itself, or the owner names the skill
- [ ] With the real model: does it load the fitting guide by itself, and are the answers better with it?
- [ ] On the laptop: PowerShell lines of `harden-laptop`, `static-analysis`, `small-design-system`; the `curl.exe` line of `speed-check`; zoom and Tab keys of `design-review` and `accessibility-check`; Windows fonts in a poster; the browser walk of `check-a-page`; a real deploy with `cloudflare-deploy`. Semgrep, CodeQL and Gitleaks were not run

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
