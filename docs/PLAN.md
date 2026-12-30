# Plan: the one list for laptop and cloud

Read this first, wherever you work. Change it in the same commit as the work, so the other side always knows the truth.
`docs/HANDOFF.md` says how things fit together, `docs/TESTED.md` says what was really tested.

✅ done · 🟡 half done · ⬜ not started. "Done" means built and tested on GitHub's Windows. What only the laptop can prove stands under "Laptop".

**Now (29 Dec): the laptop has the turn.** First test `main` with the owner, then the branch `lab` below (`work/w-video` is in it). Half done: 🟡 `work/w-blend` (Blender by hand, models as plans, castle). Everything about them: `docs/HANDOFF.md`, "START HERE".

## 🟡 Branch `lab`: new things, tried out apart from `main` (29 Dec, cloud)
The owner's wish: everything new only here. Order: the look, then the live camera, hand gestures, the video studio. All four are built and tested in the cloud (29 Dec: 1,000 tests of every group that they touch pass, 33 of the Windows program in Wine); real Windows, a real camera and real ChatGPT are open.

On the laptop: close Jarvis, `git fetch origin lab`, `git checkout lab`, `npm run app`. Back to the tested version: `git checkout main`, `npm run app`.
- [x] **The mind** instead of the thread shapes: a brain of 16,000 to 52,000 points of light (`web/src/core/mind.ts`, `core.ts`, `shaders.ts`). A thought or a step lights its own place, light runs from one to the next. Several agents = several small minds. A question = a question mark or a letter. A picture the owner shows, or Jarvis makes, goes through the mind (`web/src/lib/imagine.ts`)
- [x] What he thinks stands beside it in words with a line to its place; a step that failed is struck through (`web/src/parts/thoughts.tsx`, `web/src/lib/thoughts.ts`). The owner's words fly in
- [x] Empty conversation: the mind has the whole window. Menu: four words (Talk, Work, Memory, Settings), the pages of a group in a line above the page
- [x] Kept: still picture without a graphics chip, reduced motion, nothing drawn while Jarvis works on the screen or the window is hidden, giving way on slow computers. Tests: `tests/ui/thinking.e2e.ts`, `mind.test.ts`, all other page tests
- [ ] On the laptop: how smooth is it (settings, Look)? Do real thoughts come with the owner's own ChatGPT sign-in? Tested only with the practice model
- [x] The same small mind over the desktop: a brain of 2,600 points in the glass display and the command bar (`native/windows-app/src/glow.rs`), new `jarvis.exe`. Every new step lights a place; a question = the question mark. About 3 ms a picture, all 33 tests pass in Wine
- [ ] Look at it on real Windows
- [x] **The small Jarvis on the desktop** (owner, 30 Dec: "a small shape that does not hide the complete screen"): a living brain in the corner whose 24,000 points become what he does: brush, note, lens, film, letter, tick and so on; a question = question mark, sending = letter; five agents = five small brains (`native/windows-app/src/pal.rs`, `top.rs`). Click = the command bar beside him, double click = the big window, drag = a new home, right click = menu. He flies beside the place he works on; clicks go through him then. Hidden for a film in full screen and while the big window is in front. "hide yourself", "show yourself", "go small", "open the big window"; Settings > On top. The big window stays closed at the start once the owner has closed it
- [x] Tried with the real program and the real server in Wine: every point above except the double click's big window and Hide in the menu. 40 tests of the Windows program pass. Processor there: 10% of one core awake, 24% at work, 0.2% asleep (after 90 seconds), 0 hidden
- [ ] The small Jarvis on real Windows: how smooth, the size at 125% and 150%, two screens, double click, a film in full screen, battery
- [x] **Paintings of people look like the person** (owner, 30 Dec): the forms alone gave a face without eyes. Now small strokes follow where the painting differs most from the photo (`server/poster/touch.ts`), without a limit: they end when one more would no longer be seen. Several painters think at the same time, one for the whole picture and one for each face or pair of hands, each with colours of its own; one hand paints, since Windows has one mouse. "Touch it up" (`touch_up_painting`) goes on in the same Paint window. The photo stays in memory only, for an hour at most
- [x] **10,000 strokes** ("paint me with 10,000 strokes"): the picture is cut into pieces for 20 painters, faces and hands come last. Mean colour error of 255 on a portrait, whole / face / hands: 3 painters with 4,427 strokes 4.86 / 7.22 / 5.97; 10 painters 4.63 / 7.06 / 5.91; 20: 4.59 / 7.19 / 5.82; 50: 4.52 / 7.03 / 5.87. More painters hardly matter; a small face is held back by the size of a point on the sheet
- [x] **Goes near for faces and hands** (owner, 30 Dec): after a finest painting Paint is zoomed to 200% (100% on a wide sheet), the wheel is turned until the place is in sight, and small strokes are painted there. Where the sheet lies is found by comparing the screen with the picture itself; when that is not sure, nothing is painted from near and it is said. Colours are dipped in the picture. Practice Paint at 100% and 150% Windows scale, also with the owner turning the wheel in between: strokes land where they were planned. Mean error of the owner's face 8.5 without, 5.1 with it (planned strokes)
- [ ] Try the zoom in the real Paint on the laptop: its zoom steps, the wheel, and the free grey beside the sheet are known only from its looks
- [ ] Measure a finest painting (up to some 4,500 strokes, about 70 colours) in the real Paint on the laptop: time, and whether every small oval arrives
- [x] **Live camera** (`server/camera`, `web/src/lib/eyes.ts`, `web/src/parts/seeing.tsx`): button, "turn on the camera", "camera off". Live picture with a red sign on every page. Words that need eyes ("look at my wall", "what am I holding") take one picture along at once. Rules in code: only the owner's own words or the button, never agents, schedules or watchers; off on Stop, when the window is put away and after three quiet minutes; the last picture stays ten minutes in memory and never goes to the disk. Tests: `tests/camera`, `tests/ui/eyes.e2e.ts`
- [x] **"Iron Man is on my wall, draw him in Paint"** (`paint_what_you_see`, `server/poster/trace.ts`): finds the edges of the poster, straightens it, reads its real shapes and colours in a thread of its own and paints them in Paint. Drawings on paper come out as clean lines on white, photos with up to 320 forms on a wide sheet. Filmed from the voice to the saved picture: `tests/stage/wall.ts`
- [ ] The camera on the laptop: a real camera, the real Paint with a wide sheet, and does ChatGPT give the corners well enough? Tested with a made-up wall, the practice Paint and a practice AI
- [x] **Hand signs** (`shared/signs.ts`, `server/camera/hands.ts`, `web/src/lib/hands*.ts`): "turn on hand control" or the button under the live picture. Open hand held up = play or pause, and Jarvis holds still when it is working; swipe = next or back (slides, pages, songs); two fingers up or down = scroll, faster further away; pinch and pull = window left, right, full, away. The hand is found on this computer by Google's MediaPipe (Apache 2.0, one 8 MB file the first time); pictures never leave it, and the package's own reporting to Google is cut off. A sign can never answer a question, click or write. Tests: `tests/camera/{signs,hands}.test.ts`, with the real engine and filmed hands: `tests/stage/hands-live.ts`
- [x] The camera may stay on behind other programs, but only while the display on top of Windows shows "Camera on" (new `jarvis.exe`, tested in Wine)
- [ ] Hand signs on the laptop: a real hand and camera (pinch and pull was only tested with made-up points), PowerPoint, YouTube, and the sign on top of Windows. Run `npm install` once after switching to `lab`
- [x] **Video studio** joined from `work/w-video` (`server/video`, `docs/VIDEO.md`): "cut the first 5 seconds of my latest video", "make it upright for Instagram", "take the pauses out" without a model, and whole reels from a plan (cuts, camera, titles, own music, drawn scenes). Only new files, never over an old one. All 28 of its tests pass
- [ ] Video studio on the laptop: the question that installs ffmpeg on Windows, and a reel planned by ChatGPT itself

### Tried on the laptop, 29 Dec 2026 (evening)
- [x] Whole suite on `lab`: 1,841 green; of 13 red ones 12 were only overload (green alone), one was real and is fixed ("paste it" said "I have copied nothing yet" when Windows was late with the clipboard).
- [x] **Word, Excel, PowerPoint start once.** Whoever asked again while the program was still starting got a second and third window. Now `ScreenControl.again` waits for the one that comes; `open_app` opens a program once per order.
- [x] **Excel and Word answer at once after they were opened.** Windows' list of running programs has them only after they lost the focus once; now their window is asked itself (`JarvisOffice.Desk.Of`).
- [x] The start page of Office: "make a new workbook" takes the empty sheet from it, also when the page draws itself anew meanwhile.
- [x] **After one "undo that" nothing could be coloured in Excel any more, and PowerPoint made no table.** A flaw of PowerShell 5.1; all writes now go through `JarvisOffice.Desk.Set`. New writes of colours, sizes and the like must use it too.
- [x] A busy Office is asked again for up to 3 s (`Patient`) instead of failing.
- [x] **Every field was read by the wrong number.** The helper took the number of the question for the number of the field, so `desktop.words`/`empty` got the text of some other field, or none ("I cannot read what stands there" in Word). The field is now `of`, in the helper too (rebuilt); a question that still carries `id` is refused loudly. A pretend desk could not show this: `office-live.ts` checks it with the real Word ("the page as the helper reads it").
- [x] A cold Excel swallowed 23 presses on "Blank workbook" and said "No empty page opened there": press and Esc now take turns (`takePaper`). Right after opening, Office gets 6 s for its first answer.
- [x] Who needs a window of its own (a new picture in Paint, a second browser window) gets one, also seconds after the last: `since` in `Who`.
- [x] **The nine office orders with Jarvis itself, live: all nine right, 95 s, every program opened exactly once** (windows were counted all the time).
- [x] "Sort it by price" sorted the words under "Price basis" by the alphabet and said done. With words about money the column with figures is meant (`named` in `office/sheet.ts`).
- [x] **Camera, "draw me, I am sitting on my chair":** the bright wall was taken for paper and the light was cleaned away, so shirt, chair and wall came out white. `paint_what_you_see` now has `of`: "flat" (drawing, poster, page) or "room" (a person, a thing, the room).
- [x] Paint sometimes puts a "#" of its own before the code of a colour ("##0A0A0"), and the whole picture was given up after 7 minutes. The code is typed again now, every second time without our "#".
- [x] The menu "Shape outline" came late, was pressed twice, and the second press asked the owner about "Close". A press that opens a menu goes out once (`tap`).
- [x] **The face came out nearly black:** the camera was looked through 0.7 s after it was turned on, but this laptop's camera needs 1 to 2 s until a face is bright (measured: brightness 129 at 0.5 s, 198 from 0.8 s, dark parts gone after 2 s). Jarvis now waits until the light stands still and takes the middle of five pictures, which removes the noise (`web/src/lib/light.ts`). The camera itself gives 1280 x 720 at most; that is used in full.
- [x] A form that filled a corner of the sheet was cut off slantwise: the newest Paint swallows a click on a handle of the sheet. Two points close beside it take its place (`besideHandles`).
- [x] **A portrait took more than 16 minutes and was not finished.** Most of the time went into the window "Edit colours". A colour that comes again is now dipped from a small pot in the strip under the picture (`fromPot`, `fillPot`): seen in the real Paint, 35 mixes instead of about 120, face with eyes and mouth ready after 14 minutes. Tried and thrown away: sorting the forms more cleverly by colour gave more changes, not fewer (86 instead of 78).
- [x] **Then measured from the log: 2,729 single corner clicks were 7.8 of those 14 minutes,** because after each the helper waited for a change that cannot be seen before a form is closed. The corners of a form now go together (`corners`, `together`): each is still checked, allowed and written down by itself. In the real Paint 68 to 85 ms for a corner instead of 171.
- [x] The check after painting repainted everything from the first faulty form on, nearly the whole picture twice. Now only the faulty forms and what lies on them (`mend`): 63 of 317. The same forms come out the same way each time, so nothing is repaired twice (this last step has tests, but was not repeated live).
- [x] **Portrait from the camera, finished and saved by Jarvis alone:** 317 forms, then 8 strokes of its own for the eyes, 13:47 minutes for the whole order. The first pass took 9 minutes on a large sheet, 7:20 on a smaller one.
- [x] Slow in Paint: 0.07 s for each corner was mostly our own check of the place. Since 30 Dec one question to the helper covers a whole form, and several forms of one colour go together
- [ ] The Excel sort by price was not repeated live after the repair.
- [x] **Several agents at the same time (owner's order of 29 Dec):** the best model (Astra) builds in Blender, paints and writes code; three testers, one of each model (Luna, Sol, Astra), look at the result together and the majority decides (`server/brain/jury.ts`). Up to eight agents at once (was four). The use of the plan is no concern to the owner.
- [x] **Blender with several builders** (`build_scene_together`, `server/blender/together.ts`): the lead only plans, two to eight builders write their parts at the same time, one question with every word of the code, and it grows in the one open Blender. A broken step no longer stops the others: it is taken away and repaired by its own builder, with a new question.
- [x] Seen live, only from the order: a mountain village by seven builders, whole order 9:38 minutes. Writing took 300 s; the same work one after the other would have been 995 s. The slowest builder held up everybody, so building now begins when two thirds are ready, and the late ones come in a second round.
- [x] Seen live with one order: a bakery website (four coding agents) and a space station in Blender (six builders) at the same time. Blender part ready after 5:14 minutes (writing 71 s instead of 365 s), website with its three testers after 6:20.
- [x] Whole suite over the joined version, 29 Dec, 20:26 to 20:37: 225 of 230 files right at once. Four of the other five failed only because the computer was full (alone they pass: `notepad-real`, `own-paper`, `net/update`, `video/module`). The fifth was real: a drawing in a video page that asks for the camera was refused only after the browser had looked for real cameras. Now it has no way to ask, and a picture that a busy computer does not give is taken once more.
- [x] Complex live tasks on the joined version, 29 Dec evening, only the order given: IIT KGP main gate in Blender 408 s (8 + 2 builders, two real photos looked up by itself); IIT KGP main building in Paint 476 s (four rounds, 158 strokes, reference photo found by itself); coffee shop with Excel, Word and eight slides 231 s + 86 s after "Go on"; YouTube with ten orders 15 s of work, all right, without ChatGPT.
- [x] Too simple, said the owner on 29 Dec, and the numbers agreed: the gate had 13 of 77 surfaces with a texture, the village 1 of 259, the bakery website moved nothing while scrolling. Now: `server/blender/looks.py` gives builders `pbr` (28 surfaces with colour, roughness and bump), `daylight` (real sky, one sun), `tree`, `meadow`; what a builder still leaves as one flat colour gets a fitting surface after each step. Websites must have a world, a signature, scenes and motion; `tryPage` counts what moves while scrolling and gives the testers the middle and the end too; two rounds of polishing instead of one. Testers refuse flat and too simple work. Slides and Paint got the same bar in their descriptions. Checked in the real Blender and browser without ChatGPT (its plan was used up).
- [ ] The same live with ChatGPT when its plan is back: gate or village again, a website, slides, a Paint picture, and compare with the ones of 29 Dec. The time per website grows with the second polishing round: measure it.
- [ ] Real photo textures and models for Blender (Poly Haven, CC0): the owner was asked on 29 Dec and said no to a download. Do not load any; ask again only when the owner brings it up.
- [ ] HALF DONE, 29 Dec 21:55, stopped by the owner, who will give an own skill for 3D and websites: wait for it and work by it. What is there: three.js as one ordinary script for pages of the workshop (`server/workshop/three.ts`, `kit/real.js`: `stage`, `surface`, `scrolled`); in Blender fuller trees, `scatter`, clouds, dirt and worn edges, and `photo_of_blender_scene` (Cycles, 27 s on the laptop, 161 s the first time). Open: a 3D page can take up to 18 s to open in a cold browser (measure the phases: graphics start, light of the room, first drawing); `photo_of_blender_scene` has no test and never ran through Jarvis; shapes are still too simple; nothing of this was tried with ChatGPT.
- [x] Word had no tool of its own: Jarvis typed by hand, hung in "Save as" and fell back to an .rtf. New tool `make_document` (headings, lists, tables, new pages, page count, .docx). Checked on the real Word through the helper, NOT yet live with ChatGPT.
- [x] A title with a line break left the cover slide empty, and then Jarvis took the empty slide for one of the owner's. Both repaired and checked on the real PowerPoint.
- [ ] Chess game (`Documents/Jarvis Projects/Walnut Chess`): five agents wrote it in 221 s, but it does not take a move yet (script error). The ChatGPT plan reached its limit at 21:11 while the repairer began. Press Continue on the mission when the plan has room again, then check a whole game.
- [ ] When the plan has room again: the order with Word and slides once more live, to see `make_document` used by the model.
- Note for testers: never end Office by its process. It restores the unsaved files at every later start, and that looks as if Jarvis opened it three or four times. Close it with `Quit`.
- [x] `tests/windows/office-live.ts`: 50 of 50 with the real Office (it had never run to the end before).

### More agents on one task, 30 Dec 2026 (owner: 3D, painting and coding are too slow)
Times to beat, laptop, 29 Dec: IIT gate in Blender 407 s, IIT main building in Paint 476 s, bakery website 381 s.
- [x] Up to 16 agents at the same time instead of 8 (`limits.agentsAtOnce`). More agents use more words, so the limits went up too: 600,000 tokens for one task (was 300,000) and 3,000,000 for one day (was 900,000). Research keeps 8 scouts
- [x] 3D: 10 to 14 small parts for a scene, up to 16 builders, half as much code for each; the growing show takes at most about 25 s for a big order
- [x] Painting: new tool `paint_together` (`server/poster/team.ts`). The lead only plans; up to 12 painters write their strokes at the same time while Paint opens and the colours are mixed; three testers look; up to 8 agents write the repairs at the same time, painted in the same go with the same pots
- [x] Painting: strokes are sorted by colour where they do not touch (`order.ts`), so the brush is dipped far less often; the picture stays the same (test compares every place)
- [x] Coding: up to 12 writers with small files of equal length instead of 6, a shorter plan, and up to 4 repairers at the same time instead of one
- [x] **Live with the real Jarvis, 30 Dec, only the order given:** "create a Monster energy drink with a crazy animation" in Blender: 209 s for the whole order, 10 builders, writing 38 s (was 78 s), the file saved, animation of 6 s
- [x] **IIT KGP building in Paint, live, four rounds:** 486 s (298 strokes), 357 s (300), 315 s (285), 239 s (292). On 29 Dec it was 476 s with 158 strokes
- [x] Why the hand was slow: Windows wakes a program only every 15.6 ms, so each pause of 12 ms took 31 to 50 ms. The helper now asks for the fine clock while it works (`Fine` in `hands.rs`); the pause is 6 ms, tried in the real Paint with 0, 3, 6 and 12
- [x] The spot beside the sheet that closes a form is asked for once in each list, not for each form; pot, colour and tool are pressed in one go. Real Paint: 0.21 s for a form instead of 0.8 s, 72 of 72 forms right
- [x] Repainting forms that are "not as planned" cost 48 s and 57 s in two rounds and changed nothing (same numbers before and after): with a team only few and large ones are repainted (up to 15 forms), the testers judge the rest
- [x] A photo that was not found no longer makes a finished painting "not finished" (`finish.ts`)
- [ ] Why a few forms differ from the plan is not found: eight test forms that touch the corners were all right. The log now names the corners of the first such form
- [ ] Brakes left in Paint, in the last round: mixing 23 colours 39 s, painting 206 strokes about 100 s, looking and thinking about repairs 24 s, repairs about 30 s
- [ ] The coding team (12 writers, 4 repairers) is not timed live yet: the owner wanted 3D and painting first

### Jarvis edits a film by itself, 30 Dec 2026 (laptop)
- [x] Order only: "Edit my two recordings ... together into one 60 second behind the scenes video." Painting + Monster can: 116 s, exactly 60 s long, but hard cuts, shots that stood still, no opening. Portrait + IIT gate of 29 Dec, after the review below: 375 s, with opening, title card, camera moves and ending
- [x] A draft of four clips or more now tells its weak points (`dull` in `server/video/plan.ts`): still or long shots, hard cuts, no opening or ending, cuts off the beat, whole screens in which messages pop up
- [x] With the memory full Windows needed more than 30 s to start ffmpeg, and Jarvis asked to download what was there. Now it waits longer and then says that the computer is busy (`Busy` in `ffmpeg.ts`, `tests/video/busy.test.ts`)
- [x] Third run 197 s: without toolbars, but the edge of a chat message flashed up three times. The lower right corner is now worked out for every view
- [ ] That last change (corner, result before the opening card) is tested, but not seen live: the owner stopped the run for another task
- [ ] AgFE logo (30 Dec): Paint part drawn in 157 s by six painters, stopped by the owner before Canva. Small letters drawn as shapes look torn ("IIT KHARAGPUR"): lettering has to use Paint's text tool. Canva: see the next points
- [x] Why Jarvis stopped in Canva: a press had 80 ms to show something, Canva is slower, and one such "cannot see whether it worked" shut the screen for the rest of the job. A browser now gets up to 900 ms (it ends with the first change), a press into a field that has the cursor counts as done, and after an ordinary press with nothing to see a fresh look opens the screen again. The same press is not repeated on an unchanged screen; sends, keys and half-typed text stay shut as before
- [x] Live in Canva, 14:04: the repair works. Jarvis named the design, added a hexagon, placed it and coloured it, all from the order
- [ ] Canva logo not finished, stopped by the owner for Paint: with nothing in its way Jarvis ends the turn with "Not finished" after 3 to 5 presses. A whole job needs a loop that goes on while the last steps worked and nobody said no (`server/brain/chat.ts`, `loop.ts`). Also: after "Add a text box" the new box is chosen but has no cursor, so typing is refused. The open design holds the hexagon and two empty text boxes
- [x] **AgFE department logo in Paint, live, 30 Dec 14:08, only the order given:** gear, wheat, leaves, "AgFE", "IIT KHARAGPUR". First picture after 108 s (six painters, 107 strokes), three rounds of repairing the small letters, 206 s in all with one "Go on"
- [ ] Small letters as shapes needed three repairs (K and A came out torn): use Paint's text tool for them (`line` in `server/poster/paint.ts` can write text already, for posters)
- [ ] The last render took 160 s: 16x time-lapse of a 14 minute recording is decoded at full size while the screen is recorded too

### Logos and other flat pictures in Paint, 30 Dec 2026 (laptop)
- [x] `paint_from_file`: "build my logo 1b" finds a picture of the owner by words of its name or folder (Pictures three folders deep, Downloads, Desktop) and paints it again in Paint. A flat picture is copied by its exact outlines (`server/poster/outline.ts`: colours, patches, corners, curves, true circles and boxes) and also saved as an SVG; a photo goes to the many painters as before. Nothing is read before the gate, the original stays
- [x] Corners closer than 14 points: two clicks so near are a double click for Paint and end the form, which tore every small letter. Such a corner is now pulled there from far away: button down elsewhere, up exactly on the corner. The practice Paint in the tests knows double clicks now
- [x] A seal that was drawn 2.5% too tall is made round, rings share one middle, slivers of the soft edges are given to their neighbours
- [x] Paint also ends a form when a click comes within 14 points of the sheet from the form's FIRST corner, at any zoom: that made the tails and torn letters, not the speed. Jarvis begins a form where nothing is near, or beside it
- [x] More than 50 steps go in portions: the helper keeps 200 permits, and a form with hundreds of corners used up more ("That yes was used already")
- [x] A logo is painted from near (100%), so its corners are exact to one point; forms too high for the screen are cut in pieces. The place of the sheet is read from the mouse place in Paint's status bar; by the picture alone half a logo was left out once. What cannot be done from near is painted from far and said
- [x] After painting, Jarvis measures how much of the sheet is like the original and says it; before, it doubted a perfect copy and wanted to copy the file instead
- [x] Live on the laptop: logo 4a, 100 forms, 3 minutes, complete and clean; logo 1b, 123 forms, 3 1/4 minutes (before the exact place of the sheet)
- [ ] Live on the laptop: logo 5b, and 1b once more with the exact place

## Switching between laptop and cloud
1. **Only one side works on a branch at a time.**
2. **Before you start:** `git switch <branch>`, `git pull`, `npm install`, read this file.
3. **Before you stop, also in the middle:** update this file, then commit and push. Half-finished work is fine on its own branch, never on `main`. The cloud computer is thrown away: what is not pushed is lost.
4. `main` must always start. Join a branch into `main` only when `npm run typecheck`, `npm test` and the Windows checks on GitHub are green.
5. Before joining, bring the branch up to date: `git merge origin/main`.
6. If `native/` changed on both sides, do not merge the `.exe` files by hand: `node native/build.mjs` makes them and `SHA256SUMS` again.

To continue, start Claude Code in this folder and say: **"Read docs/PLAN.md and continue with <name of the part>."**

## Who works on what now (27 Dec 2026)
- **Everything of 27 Dec is in `main`** (joined in `work/fix-all`): one tab, forms, downloads by voice, incognito, split screen, word matching, desktop programs, the speed changes. The branches `work/w-apps` and `work/w-tasks` are joined and finished. New work starts from `main`.
- **Laptop:** the owner tries it, first the ten minutes under "Start here" in `docs/TESTED.md`, then the longer list after it; Jev and the local model only later. Write what goes wrong under "Found on the laptop" at the end of this file, or tell Claude in the chat.
- GitHub starts no Windows machines (billing) since 25 Dec, 13:33 UTC. What was added since is built and tested on Linux only.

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

## 🟡 Built and joined in `work/join`, not proven on the laptop
All of these are joined in `work/join` and pass the type check and the unit tests on Linux. The open points need real Windows, the laptop or real accounts.

### 1. Named routines: one sentence starts many things. Branch `work/routines`
"When I say work mode, open Chrome, VS Code and Spotify ..." **Built from `work/protocols`, ready to try on the laptop.** An older build started five tasks at once on GitHub's Windows for a film. On Linux the tests (`tests/protocols`) passed on a pretend desktop, and the Routines page was opened.
- [x] Registered (`server/protocols/module.ts`). `server/brain/chat.ts` asks it before the fast lane, only with the owner's own words
- [x] Make by saying it (English, Hinglish), see the steps, "yes" or "no". Steps the rules do not know go to the model once (`draft.ts`); what it writes is read by the same rules
- [x] By voice or text: run, "try work mode", "what does work mode do", "add paint to work mode", "remove ...", "start work mode every weekday at 9", "never start work mode by itself", "turn on the good night routine", "delete work mode" (asks)
- [x] Several tasks in one sentence without saving: up to 30, programs start together, also without commas when every name is known
- [x] Page "Routines": make, change as lines, try without effect, run, on and off, delete, earlier runs. The steps of what runs now stand over the input on every page, with Stop and Undo
- [x] Starts by itself: time, laptop start, wake, program opens or closes, battery, charger, download, network. A start by itself never takes the mouse, and never sends, pays, deletes, closes or sorts. Volume, brightness, music, speaking and the briefing still run
- [x] Tools for the chat model: `do_together`, `protocol_list`, `protocol_run`, `protocol_draft`. They refuse once the chat has seen outside text. Outside text cannot create or approve a routine
- [x] Ported from `work/protocols` and tightened: a start by itself used to wait for the mouse and then take the screen
- [ ] On the laptop: windows really land left and right; start with Windows "fast startup" (read from the Windows log); wake after sleep; network names; brightness and lock
- [ ] A timer or reminder as a step; choosing between two programs of the same name by voice; a "say it again differently" for a draft (today: change it on the page)

### 2. Workshop and council. Branch `work/workshop-join` (from `work/workshop`)
"Build me a website for my shop." "Ask the council whether I should ..."
- [x] Safe files and versions of a project (`server/workshop/files.ts`)
- [x] A box for programs that Jarvis wrote (`native/windows-box`, `server/workshop/box.ts`), with tests. `jarvis-box.exe` is rebuilt from source, not copied
- [x] Council: first version in `server/swarm`, with tests on a practice AI
- [x] `server/workshop/module.ts` and `flow.ts`: plan, several agents write, run, check, repair (3 rounds at most), show, "make it blue", undo. `shop.ts` keeps the projects, `check.ts` tries them
- [x] The page for projects (`web/src/views/workshop`); council in the agents view, with its own box to ask
- [x] A folder the owner already has: read, explained, changed only after a yes to every line. Undo of that folder also asks
- [x] Generated programs run in the closed box, also when the owner starts them for real after a yes
- [x] Reached plan limit and Stop in the middle: what is there stays, "Go on" continues (tested with a practice AI)
- [x] Second reading: files the owner changes during the work are kept, a locked Jarvis builds nothing, a held file is tried again (virus scanner, OneDrive), Hindi names, damaged records, and the box proves itself first, so a box that Windows does not start is said plainly and not "repaired"
- [ ] One whole project on real Windows with a real AI: a page, a program with photos, a folder. **Nobody has done that yet**
- [ ] Only plain pages and single Node programs without packages. No React, no Python, no programs with a window

### 3. Command bar and glass display in Rust. Branch `work/overlay-bar` (ported from `work/overlay`)
Ctrl+Alt+Space opens a small bar over any program; a thin layer shows what Jarvis does.
- [x] A process of its own (`jarvis.exe --top`, `top.rs`), started and restarted by `side.rs`. When it ends, the window, the icon and the server keeper go on. Its log is `logs/bar.log` in the data folder
- [x] Command bar: type, paste, history, answer in the bar, Stop, Open in Jarvis, microphone key, focus back to the program that was in front. A taken shortcut falls back to the one with Shift and is said plainly
- [x] Glass display: steps, the next target, light at the screen edges, questions. Only real input answers (`real.rs`); a long question must be read to its end first
- [x] Server part `server/overlay`, page Settings > On top, sentences ("open the command bar", "turn off the glass display", "change the command bar shortcut to Ctrl Alt K")
- [x] Native programs rebuilt here (`jarvis.exe`, `jarvis-hands.exe`). Typecheck, overlay tests, and Settings > On top on this Linux machine
- [x] Screen control waits while the owner types in the bar. The helper skips `JarvisGlass`, `JarvisTop` and `JarvisOverlay`: they are left out of the window list, a point on them is the window under them, and if the bar is in front the helper names the real window behind it. Node `isOwnPage` treats those classes as our own
- [x] Started under Wine: Ctrl+Alt+Space opened the bar and it took typed words. Wine cannot prove that the Linux server owns the port, so the bar said "Jarvis is starting" and did not connect. Wine has no see-through windows, and screen pictures there still show the glass
- [x] Started once under Wine with a practice AI: opened, typed, answered, a question allowed and refused, ended with its parent. Wine has no see-through windows and no caret positions
- [x] Read through a second time and repaired: a held Ctrl+Alt that Windows forgot (after Ctrl+Alt+Del or a locked screen) can no longer turn a typed Y into a yes; the bar does not close when it is opened during screen work, and always has Stop then; a bar that hangs is ended after about 30 seconds and started again; a crash in any part of it starts it again; the bar shows the words while the owner speaks, and why the microphone did not start; long texts end at their last line; the glass stays away from our own window and from the bar on narrow screens
- [x] An older build ran on GitHub's Windows for films (`work/film`, `work/film2`, 25 Dec). What went wrong there is repaired: typing right after the command bar, saving right after it, "minimise everything" from the own window. A film shows, it does not check
- [ ] **The joined programs never ran on real Windows.** To look at there: transparency, focus in programs run as administrator (keys and clicks there do not reach us), several screens and scales, the microphone key, screen control with the glass on, CPU while it moves, pictures and times
- [ ] The touch keyboard, Win+H dictation and input methods (Chinese, Japanese) cannot type into the bar: only real keys count

### 4. Doctor and Status: voice and start health. Branch `work/doctor-voice`
- [x] Doctor reports voice files and checksums, speech engines, WebView2 on Windows, a Node 24 note, a microphone privacy hint on Windows, and the last provider Test. It does not open the microphone and does not download voice files
- [x] Status shows start health, voice files, and the last provider Test
- [ ] Laptop: `npm run doctor` on the real Windows laptop, including WebView2 and the microphone privacy hint

### 5. More apps. Branch `work/more-apps` (tested on Linux only)
- [x] Linux: Jarvis UI, Settings Screen, practice WhatsApp, Telegram and YouTube in a real Chromium
- [x] Calculator sums also press buttons named `0`/`+`/`=`; unnamed buttons stop with plain words
- [x] On Linux, "open youtube" and the like say "Screen control works on Windows only."
- [x] Everyday names: ms paint, charmap, word pad, stickies, one note, windows media player
- [ ] Owner's Windows laptop: real programs and real sites in the list below

### 6. Integration. Branch `work/join`
- [x] `work/swarm-ui`, `work/doctor-voice`, `work/more-apps`, `work/honest-done`, `work/routines`, `work/mail-tools`, `work/uia-wake`, `work/notepad-typing`, `work/workshop-join`, `work/camera-still`, `work/approval-key`, `work/overlay-bar` and `work/contacts` joined on `grok-research`. Native helper binaries were rebuilt from the joined source. Every feature from those branches is kept. Not joined into `main`.
- [x] `work/batch-steps`, `work/automation-id`, `work/chat-maps` and `work/file-find` joined on `grok-research`. Native helper binaries were rebuilt from the joined source. A look carries AutomationId as both `automationId` and `aid`, so find-by-id and the chat maps both work. Not joined into `main`.
- [x] `work/window-picture`, `work/notify-read`, `work/office-ids` and `work/finish-memory` joined on `grok-research`. No native change. A pixel click still asks, Office macros stay refused, and a screen look stays private. This set of feature branches is joined. Not joined into `main`.
- [x] This set of feature branches is joined on `grok-research`. `main` stays as it is until typecheck, tests and Windows checks are green.
- [x] `work/join`: `grok-research` and `work/next` in one. Both sides kept; where two repairs did the same, the newer or the one seen on Windows stayed. Windows programs rebuilt from the joined source
- [x] Repaired while joining: a name such as "Telegram Desktop" finds its window again (that line had become part of a comment), and any other new window is still no tick; a long text is not called "Not finished" because a look shows only 200 letters; a message to a second person on WhatsApp or Telegram Web goes again (see the faults)
- [x] The skill packs of `work/skills` are in too. `find_files` reads the new file types (`server/tools/find.ts`). On Linux: type check, page build and all unit tests; the one failure of that time ("type 500 into cell B2") is repaired
- [x] Two reviews of the join, repaired with a failing test first (Linux, pretend desktop): loose typing and keys are only ever the first step of a batch, so they are judged by the field that has the cursor then; the limit on repeating the owner's own words counts inside a batch; only the last typed field of a batch is compared with the screen; the activity log says "done" only of steps that ran; when the address from before is unknown and the browser shows another one, Jarvis says so and presses nothing there; typing in Word and Excel goes on when the owner's Enter comes late; a failure that was put right keeps "Done", and a mail or page can no longer write the "Not finished" sentence; a failed screen step of a protocol marks its answer as outside text
- [x] Joined after that: `work/grok-fix-a`, `work/grok-fix-b`, `work/journal`, `work/media`, `work/poster`. Where two sides had repaired the same thing there is now one design, and the tests of both sides pass:
  - Done (`server/brain/finish.ts`): the verdict of a screen tool is its first line; a failed send is put right only by the very same send, a half-done step never; a plan is no proof of itself
  - Batches (`server/screen/control.ts`): loose typing and keys only as the first step; only the last typed field is compared with the screen; a long field is read whole
  - Word and Excel (`server/fastlane/office.ts`): Word adds at the end and never replaces; cells are Excel jobs only with Excel
- [x] The journal sees the newer ways too: Word and Excel, desktop chats, posters, downloads, contacts. What was wanted and how it went stays; the text for Word or a cell, the message, the words on a poster, addresses and the names of macros do not (`tests/journal/joined.test.ts`). "Stopped" and "not allowed" are no longer counted as "failed" there, and a poster or a download is not called slow for the minutes it needs
- [x] All four Windows programs rebuilt from the joined source, without the practice feature, and compared with a second build: only the time stamp differs. Linux: type check, page build, all unit test folders
- [x] Last reviews before `main`, repaired with a failing test first (Linux, pretend desktop and practice pages):
  - Word and Excel ask before they replace, delete or add to what is there, before a formula the owner did not say, and when a cell cannot be read
  - A yes in the Jarvis browser that only puts the cursor in a field lets no form out any more; the next step ends what a yes allowed
  - "~Rahul" in WhatsApp Desktop (somebody who only calls himself that) is never the owner's Rahul
  - Sorting downloads asks; agents cannot do it. "Open it" after a list of downloads counts only for the next sentence
  - A poster reads no picture before the gate said yes. Words of a page in an error sentence count as outside text
  - The journal leaves out the text in many more ways to say it (Hinglish cells, "teams Alex ...", "append ... to the document")
  - When the screen cannot be used, only real screen orders are refused; reminders, jokes and sums reach the chat, which is told why the screen is off
  - "google chrome kholo", "excel me B4 me 500 likho", "close chrome" with two windows (the front one, and it says so), "open my resume"
  - The database is copied before a new version changes it (`backups/before-update-...`, the newest 3). `npm run update` first puts back `package-lock.json`, which an older `npm install` can have changed
- [ ] `package-lock.json` in the repository does not fit `package.json` fully, so `npm install` rewrites it. Commit a right one only after the owner has updated once with the new `npm run update`
- [ ] **Nothing of the joined version ran on Windows**: GitHub's machines are blocked by billing since 25 Dec, about 12:45 UTC. Before that these ran, each branch alone: contacts, overlay-bar, workshop-join, uia-wake, routines, approval-key, honest-done, camera-still, mail-tools, doctor-voice, more-apps, and pictures of the downloads. Never on any Windows: notepad-typing with its check, batch-steps, automation-id, chat-maps, file-find, window-picture, notify-read, office-ids, finish-memory, the journal, a finished poster, the new approval keys

### 7. Mail search and finding mail tools. Branch `work/mail-tools`
- [x] `mail_search` looks in the owner's own folders when the usual places found fewer than the limit, not only when they found nothing. At most 25 own folders; the time cap stays
- [x] `find_tools` matches mail, email and inbox, and includes mail tools when an account is connected. At most eight tools. Sending still asks

### 8. Wake Chrome, Edge and Electron. Branch `work/uia-wake`
Those apps can show only a title bar, so a click by name fails. The helper now sends `WM_GETOBJECT` to the render widget, waits until a Document exists, then reads. No global screen-reader flag. Chrome is not started with a debug port.
- [x] The wake, the wait, and the read (`native/windows-hands/src/wake.rs`, `eyes.rs`)
- [x] Tests that run on Linux (`tests/screen/uia-wake.test.ts`): the order of wake, wait and read; Notepad is left alone; no screen-reader flag; no debug port
- [x] GitHub's Windows, 25 Dec, branch alone: `tests/windows/uia-wake-live.ts` green, the stock browser gave 24 controls with the page's button and heading
- [ ] Chrome and VS Code on the laptop, and a name-click on a real button

### 9. Camera still. Branch `work/camera-still`
The owner clicks, one photo is taken, the camera turns off. The picture is treated like a pasted picture. No live camera, no background camera.
- [x] Page: camera button, one still, tracks stopped, picture goes into the composer like a paste (`web/src/lib/camera.ts`, `web/src/parts/composer.tsx`)
- [x] Windows window: camera allowed only for the Jarvis page (`native/windows-app/src/web.rs`)
- [ ] Tried in `jarvis.exe` on real Windows, with the laptop camera

### 10. Approval key. Branch `work/approval-key`
Ctrl+Alt+Y allows the open question, Ctrl+Alt+N refuses. The Windows helper sees a real key. A simulated key does not count. Allow with the mouse still works. A spoken yes still never approves send, pay or delete.
- [x] Helper watches Ctrl+Alt+Y and Ctrl+Alt+N, and only a real key answers
- [x] Mouse Allow still works; the page cannot claim `via: key`
- [x] Spoken yes still never approves send, pay or delete
- [x] Faults found in a review, fixed: held Ctrl and Alt stayed "down" for ever, so a plain Y could allow; the watcher swallowed the key; the key answered the oldest question at that moment, not the one it was pressed for (`keys.rs`, `server/core/approval-keys.ts`). Now: left Alt only (never AltGr), 700 ms on show first, all keys pressed fresh for each question. Rules tested on Linux (`tests/core/approval-key.test.ts`, `tests/screen/approval-key.test.ts`)
- [x] One path for the key: the helper, or the glass display while no helper is armed. A long question on the glass display must be read to its end first; the server insists on it (`tests/core/approval-key.test.ts`, `tests/overlay/keys.test.ts`)
- [ ] Proven on Windows: glass display on, long question: the key scrolls first and allows only at the end, with and without the helper
- [ ] Proven on Windows: real key answers with the watcher running, simulated key does not, AltGr+Y types its letter, nothing left over after Ctrl+Alt+Del and Win+L, mouse Allow still works

### 11. Command bar and glass display. Branch `work/overlay-bar`
The same as part 3, brought in by its own branch. Points and what is open stand there.

### 12. Contacts: a list the owner edits. Branch `work/contacts`
"Save Priya, then message Priya."
- [x] Store, Contacts page, lookup only when exactly one person fits, sending still asks, outside text cannot save a contact, WhatsApp is not scraped
- [ ] Owner tries it on the laptop

### 13. Helper batch for steps that need no question. Branch `work/batch-steps`
`screen_do` used to send one helper step at a time. Steps that need no new question now go as one helper call, with a look at the end. The helper checks each press, and stops at the first pause, approval, changed target, or failed check. A half-done step is never tried again. One-use approvals, mouse pause and Esc twice stay as they were.
- [x] Node sends a group of harmless desktop steps as one helper batch with `observe` (`server/screen/module.ts`, `control.ts`, `desktop.ts`)
- [x] Helper keeps tickets for later steps of the same call, and fails a press that left the screen as it was (`hands.rs`, `tickets.rs`)
- [x] Linux tests on a pretend desktop (`tests/screen/batch-steps.test.ts`): calculator batch, Send stays out, mouse pause, Esc twice, unchanged press, changed target, half-done type, one-use yes
- [ ] Real Windows: a 6-step Calculator or Notepad task as one helper batch; pause mid-batch; a press that changes nothing; Send still asks once

### 14. AutomationId: find a control when its name changes. Branch `work/automation-id`
Office ribbon buttons and Teams meeting buttons keep a stable id. The visible name changes with language.
- [x] The helper caches AutomationId on each control (`native/windows-hands/src/eyes.rs`) and finds by that id. Two controls with the same id are never guessed between
- [x] A look carries the id. `screen_do` can press or type by `automationId`. English names such as Save, Hang up and Mute find the Office and Teams ids when the ribbon or the meeting bar is in another language
- [x] Tests that run on Linux (`tests/screen/automation-id.test.ts`): German Office names, Teams meeting ids, no guess between two ids, hang-up and Send still ask
- [ ] Real Windows: Word or Excel ribbon in English and one other UI language; Teams meeting Mute and Hang up by id. Approvals stay

### 15. Chat maps: WhatsApp Desktop, Telegram Desktop, Teams. Branch `work/chat-maps`
WhatsApp Desktop is WinUI and WebView2. Telegram Desktop is Qt. Teams is WebView2. Sending still asks. Chat history is not scraped into the model. WhatsApp Web and Telegram Web stay the fast lane when that is the path.
- [x] Maps find search, a chat by its exact name, the composer and Send. Clicks go by name or AutomationId, never by a point (`server/fastlane/maps.ts`, `desk.ts`)
- [x] Helper caches AutomationId; WebView2 hosts are woken like Chromium. Telegram Qt is read as it is (`eyes.rs`, `wake.rs`)
- [x] A look the model sees drops the messages of the open chat. A point click in these apps asks
- [x] Linux tests of the maps and of writing on a pretend desktop. The web chat tests still pass
- [ ] Owner's Windows laptop, signed-in WhatsApp Desktop, Telegram Desktop and Teams: tree after wake, open a chat by name, Send asks, a point click is not used

### 16. Faster file find. Branch `work/file-find`
Find a file by name in the usual folders. On Windows, Windows Search is tried first, then a name list, then a walk. A Downloads tidy moves files into type folders. It asks first, keeps Undo, never deletes, and outside text cannot start it.
- [x] Name search in Desktop, Documents, Downloads, Pictures, Music and Videos (`server/tools/find.ts`). Secrets stay closed. The Files page can search by name
- [x] Windows Search (`SystemIndex`) through the existing helper, then the name list, then the walk. Linux uses the name list and the walk
- [x] Downloads tidy: preview, always asks, Undo, no delete, programs and folders stay, outside text refused, agents cannot start it. "Sort my downloads" uses the same code and the same folders; a link is never used as a folder
- [ ] Owner tries a real Documents folder and Downloads on the laptop. Windows Search itself is unproven here

### 17. Window picture when the control list stays thin. Branch `work/window-picture`
After the accessibility wake, if the target window still has a thin control list, Jarvis takes one picture of that window only. The picture is cropped to the window. Live desktop video and a full-desktop screenshot are not the default look. A click chosen from the picture still asks, tied to that exact click. Page text and picture text cannot approve anything.
- [x] Thin list after the look (same rule as the helper: fewer than seven useful controls) takes one cropped window picture (`server/screen/window-picture.ts`, `desktop.ts`)
- [x] A rich list stays text. `screen_look` does not take a picture of a window whose controls can already be read
- [x] A click by pixel asks. A yes for one point does not cover another point. Outside text cannot answer the question
- [x] Linux tests on a pretend desktop (`tests/screen/window-picture.test.ts`), including a window at a negative left as on a second monitor
- [ ] Real Windows: thin Chrome or canvas after the wake; crop on two monitors and 100/125/150% scaling. This Linux machine cannot prove real multi-monitor capture

### 18. Windows notification read. Branch `work/notify-read`
"What arrived?" Jarvis reads recent Windows toasts through the official notification listener and says which app and what they said. The text is untrusted. It cannot approve an action, save a memory, or start a send. Nothing is dismissed or clicked. Phone Link and Windows Recall are not scraped.
- [x] `read_notifications` lists recent toasts (`server/tools/notify-read.ts`, `host.ps1` `notes.read`). Codes stay hidden unless the owner asked. `find_tools` matches notifications, toasts and missed
- [x] Linux tests (`tests/tools/notify-read.test.ts`): list, hide codes, untrusted labels, a quote from a toast cannot become a memory, a send still asks, no Phone Link or Recall stores
- [ ] Real Windows: allow notification access, a toast from another app is read, a code stays hidden, nothing is dismissed. This Linux computer cannot prove real Windows notifications

### 19. Word and Excel by AutomationId. Branch `work/office-ids`
Find ribbon and document controls by cached AutomationId. After a change, read the value back. If it does not match, do not say Done. No Office COM. Do not quit other workbooks. Do not run macros. Send, delete and overwrite still ask, tied to that exact action.
- [x] Maps find Word document, ribbon, Excel Name Box, formula bar and cells by AutomationId (`server/screen/office.ts`)
- [x] Type in Word, put a value in an Excel cell, set font size; read back after the change (`server/fastlane/office.ts`)
- [x] Overwrite, send, delete and Save still ask. Macros are refused. COM is refused. Other workbooks are not closed
- [x] Tests that run on Linux (`tests/screen/office-ids.test.ts`)
- [ ] Real Windows: Word and Excel ribbon and document ids, read-back after a change. Nobody has run Office here

### 20. Brain finish check and timed memory. Branch `work/finish-memory`
Keep a short plan with a finish test. Done only when that test passed on what the tool or screen showed. Recall memory with time; if nothing was remembered, say so. Never retry a send or a half-done screen step. Screen reads are private. Spoken turns use the lowest reasoning effort the live model accepts. Background ChatGPT use stays off until the owner turns it on. The plan route stays on `api.openai.com`.
- [x] Short plan with a finish test (`server/brain/finish.ts`, `keep_plan`). Chat says Done only when the test passed on tool or screen results
- [x] Memory recall includes the saved time. Empty recall says nothing was remembered (`server/brain/persona.ts`, `memory_search`)
- [x] A send and a half-done screen step are refused if the model tries them again in the same turn
- [x] `screen_look`, `screen_do` and `screen_task` are marked private
- [x] Spoken turns use the lowest effort the live model list accepts (`none` or `low`)
- [x] Background ChatGPT use stays off until the owner turns it on. No call to `chatgpt.com/backend-api`
- [ ] Owner tries a spoken turn and a memory question on the laptop with a real ChatGPT sign-in

### 21. Journal: what was asked, how it went, why not, how long. Branch `work/journal`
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
- [ ] A title that simply follows without any sign ("paint a poster Marzipan") is not known as a title and stays readable. After "called", "saying", a colon or in quotes it is cut out
- [ ] A chat answer that was wrong counts as "done" unless the owner says it again or corrects it. Speech that Jarvis did not take as meant for it is not written down
- [ ] Deleted lines stay up to 7 days in the daily copies of the database (`<data>/backups`)

### 22. Downloads of pictures and videos. Branch `work/media`
"Download 3 doomsday pictures and a video." Free sources without a key: Wikimedia Commons, NASA, Openverse (`server/media`).
- [x] Sentences in English and Hinglish, "2 more", "open them", "download this: <address>", and the tool `download_media` for the chat model
- [x] Saved in Pictures/Jarvis and Videos/Jarvis with `Sources.txt` (title, author, licence, address). Only http(s), nothing from the home network, type checked by the first bytes, limits, never over another file, Stop leaves no half files
- [x] Pictures proven on Windows 11; the choice for "doomsday" (own scenes such as burning sky, volcano, ruins) was looked at by eye
- [x] Second look (Linux, the whole app and page, real internet): the owner's own long sentence works without an AI; "do not download https://..." and "... and email it" no longer download; the chat stays at the newest answer when pictures come late; "volcano" no longer brings Mars or leaves
- [ ] **A video on real Windows**: run the job "media" (`node --import tsx tests/windows/media-live.ts`) once GitHub starts machines again, or say it on the laptop
- [ ] A library that is busy is left alone for ten minutes; for videos then only NASA is left (space, sun, hurricanes)

### 23. Posters in the real Paint. Branch `work/poster`
"Make a poster in Paint: THE LAST SUNRISE", "make 3 doomsday posters in paint", "make a poster in paint from my picture burning sky with the title NO TOMORROW". Tool for the chat model: `paint_poster`.
- [x] `scene.ts`: four layouts (sunrise, meteor, storm, black sun) in five moods as plain filled shapes. `words.ts`: the sentences. `paint.ts`: mouse and keyboard in both Paints. `picture.ts`: reads the saved PNG, so a lost shape or a line in the wrong place is seen and painted again. `review.ts`: the painter may touch only tools and its own two files, only in the window it opened
- [x] How: Paint opens a sheet that has a strip with a pot for every colour under it; the brush is dipped there with Paint's own colour picker, and the strip is cut off at the end. Nothing of the scene is prepared
- [x] On Linux on a pretend Paint of both kinds: whole posters without a question, owner's mouse in between, a lost shape, Esc twice, two in a row, the tool
- [x] Read once more and repaired, seen on the pretend Paint only: small screens and screens at 125% and 150% (the size of the sheet is measured, not assumed); a title keeps its place when Paint takes only small letters; a file name with a number like "(2)" or a long one no longer asks; several posters of one scene get different titles; "open paint and make a doomsday poster", "one meteor and one storm"; after a stop it says which unfinished file is there
- [ ] **On real Windows no poster was finished yet.** GitHub starts no machine since 25 Dec, 13:33 UTC (billing). Run the jobs `poster` (older Paint) and `poster11` (new Paint) by hand, or on the laptop: `node --import tsx tests/windows/poster-live.ts`. Look at the folder `pictures`. Not sure there: the size of letters in the new Paint, corners at the edge, speed
- [ ] The copy of the owner's picture (Windows' own drawing part cuts it) was never run

### 24. A stage for spoken chains. Branch `work/chain-stage`
The real Jarvis (server, page, voice, rules, gate) is spoken to, one instruction after the other, on a virtual Linux screen with a visible Chromium on the real internet (`tests/stage`). A stand-in replaces the Windows helper; it clicks and types through X11 and asks for the same tickets. Notepad is a small stand-in too, and the owner's voice is a made one. Right or wrong is read from the real page, never from what Jarvis says.
- [x] Chains `short`, `owner`, `youtube`, `websites`, `editor`, `windows`, `hinglish`, `together`, each with a film with sound, a log and pictures. New ones are a list of steps in `tests/stage/chain.ts`
- [x] The limits of the stand-in are tested against a real window: nothing is pressed or typed without a ticket, one use, a changed form is refused, pause and stop (`npm test stage.test`)
- [x] 26 Dec: the owner's own chain (open YouTube, search, scroll, top, first video, back, second video, back, search for something else, close the tab), Wikipedia and GitHub with tabs, the editor, and two tasks in one sentence, all by voice; Hinglish typed. The times are in `docs/TESTED.md`
- [ ] It says nothing about speed or the owner's mouse on Windows. A look at a very long page takes about a second here

Found with it and repaired, each with a test that failed before (`tests/fastlane/chain.test.ts`, `tests/brain/chat.test.ts`):
- [x] "Play the first video" left out the first real video, or all of them, when an advertisement with a "Buy now" button stood right above or below. What belongs to another tile no longer counts against a video; everything that marks the video itself still does (`videos` in `server/fastlane/web.ts`)
- [x] After a step that failed, or that no rule knew, "search for ..." was no longer understood as a search on YouTube, although YouTube was still in front
- [x] "Search for ..." right after opening Wikipedia, GitHub, Amazon and other services with a search page is now a search there, without a model. Only for 90 seconds, and only while that site is in front
- [x] Without a connected model a spoken sentence that the rules do not know ended with "Cannot read properties of undefined (reading 'efforts')". Now it says that no model is connected
- [x] The sign-in wall of YouTube in British English ("confirm that you're not a bot") was not recognised, and Jarvis said "Press Play there" instead
- [x] "Play storm sounds on YouTube and open Notepad": when a wall in front of the video was recognised, Notepad was not opened at all (seen in the practice test). Now it is, and both are told. And "and open", often heard as "an open", is understood
- [x] "Close the tab" on a new, empty tab went to the model. It now closes that tab, never the last one of a window. A tab a page opened for itself (`about:blank`) is not an empty one
- [x] "Open the second one" played nothing when only the first video fitted on the screen. Jarvis now goes down the page, at most twice, and counts on. If the page jumps by more than a screen, it says that it lost count and plays nothing
- [x] The menu button of an advertisement at the lower edge of the screen, with its title cut off, took the video above it out of the count
- [x] A video that stands in the list and in the big box at the right was taken for one, and the one in the list was not counted. Each place now counts for itself
- [x] YouTube leaves the sign-in wall of the video before on the page for a moment. Jarvis then said "sign in" although the next video played. The wall now has to stay for a second before Jarvis tells of it
- [x] "Save it as chain test" stopped with "The screen did not change" when the window for saving had the cursor in the name already. And without a Documents folder it left that window open
- [x] "Wapas jao" and "... search karo" (Hinglish) are understood; "go to the top here", "close the tabby", "open a new tabby", as the speech engine writes them, too
- [x] The length of a video is no longer read aloud as part of its title, and a single job is answered without "1."
- [ ] **Hinglish cannot be spoken yet.** Both speech engines here (`moonshine-base`, `parakeet-v3`) write English only: "youtube kholo" becomes "YouTube colo", "wapas jao" becomes "Whopper's Joe". Eight made voices, not one sentence right. It needs an engine that knows Hindi. Typed it works
- [ ] "Open the editor" (the word, not "Notepad") and "close the tab" on a page Jarvis does not know need the model
- [ ] Seen once in more than thirty videos: YouTube opened the page of the video and then took its own player away (no picture, no wall, only the comments). Jarvis said truthfully that it cannot see it play. A person would load the page again; Jarvis does not yet
- [ ] The empty tab was closed in Chromium. The start page of Edge has an address of its own as far as I know; "close the tab" there still has to be tried on Windows
- [ ] From some made voices short words get one more syllable or a wrong end: "GitHub" as "git harbour", "switch to" as "switched to". Those two still go to the model. The voice in the film (Kokoro `bm_fable`) was chosen because the speech engine hears it well: only "and open" came once as "an open". Never tried with a real person
- [ ] The judge of the stage counts only videos of which at least 40 pixels are on the screen. With two advertisements on top the second real video shows 34, and then "open the second one" is marked wrong although the right video opened (three times, proven with the pictures). The judge was left as it is; it should know the whole list of the page

### 25. Excel, Word and PowerPoint without keys. Branch `work/w-direct`
A closed list of named operations in `server/tools/os/host.ps1`, used by `server/office/`. The keys stay as the fallback. **Never run with a real Microsoft Office**: proven with a pretend Excel in PowerShell 7 and with LibreOffice behind a stand-in (`tests/stage/office-uno.py`).

- [x] Sort, total and chart in one request, read back, taken back one after the other (`tests/office/host.test.ts`, `tests/office/libre.test.ts`)
- [x] Words at the end of a letter, the total into the sentence that waits for it, both files saved in a new folder, "undo that"
- [x] The other operations: table, column, looks, filter, freeze, colours by rule, new sheet, questions; Word: words that change their looks, replace, list, table; PowerPoint
- [x] Slides seen by eye on the stage and put right: the show begins at the first slide, points with their dots, a table with a dark line of names and the numbers at the right, "make it look good", the newest picture; the judge of the stage reads the deck itself (`tests/stage/deck-look.py`)
- [ ] On the laptop: `tests/windows/office-live.ts` with the real Office, every operation with its time

### 26. The ladder: real programs, harder every level, and speed under it. Branch `work/w-ladder`
`tests/stage/ladder.ts`: twelve levels of spoken orders in real programs on the Linux stage, judged by the files and windows only. Each has a second wording (`--held`) that nothing is repaired against. LibreOffice stands in for Excel and Word there; **nothing of this ran on the laptop**.

- [x] Levels 1 to 6, before and after, 27 Dec, clock from the last word: 13 of 26 orders right before, 25 of 26 after. Of the 13 that were right both times the middle one took 2.3 s before and 0.9 s after; that is the direct way to Office (`work/w-direct`), a faster and truer reader of the stage, and the points below together, not this branch alone. Passed: 1 and 4. Right, too slow: 2, 5, 6. The same again with everything joined (`4a3de3e`): 25 of 26, the same one wrong. Level 3 falls: "arrival" is heard as "a rival"
- [x] A file counts as open when its name is on the window; "undo that" only when something changed; "put the total in B3" writes the total and not the words; "no, I meant 1300", and never for an older order when another one came in between
- [x] Several orders joined by a comma, "the trip plan, not the old one", "add ... at the end", a file that is open already comes to the front
- [x] An order that only brings something to the front begins at the first short quiet; another complete one after a second; closing, deleting, sending and Enter wait for the normal end (`tests/voice/pauses.test.ts`, `tests/screen/cursor.test.ts`)
- [x] The clock of the stage counted the breath after the last word as speech: spoken times measured before 27 Dec are 0.1 to 0.7 s too good
- [ ] **The second wording shows how far the rules reach: 11 of 26 as counted, 13 without two faults of the judge (a full stop after the total).** Not known: "take that back", "show me my prices table", "last year's trip prices", "save that file", "write down ...". They need the model
- [ ] Hearing is the largest part now, about 0.6 s of an order that takes 0.8 s. "Save it" waits a full second, because "save it as ..." begins the same way
- [ ] Saving under a name in Notepad takes 2.3 s on the stage, mostly reading the window for saving
- [ ] A total into a named cell works the direct way only; without it Jarvis says so
- [ ] Levels 7 to 12 are written and have never been run

### 27. Videos: edit and create. Branch `work/w-video`
"Cut the first 5 seconds of my latest video", "make a 25 second reel from this recording", "make a 15 second intro with my name". Tools: `look_at_video`, `make_video`. The format with examples: `docs/VIDEO.md`.

- [x] One checked plan; the model writes no ffmpeg arguments. Cuts, crop and camera, speed, titles, steps, music that goes down under speech, own tunes and sounds, pauses out, largest size, draft with a contact sheet, stop, undo
- [x] New videos: ready scenes and drawings in HTML, drawn picture by picture in a locked throw-away browser
- [x] Simple orders without a model; an order for a video waits for the normal end of the sentence
- [x] ffmpeg is looked for; when it is missing, one question, then one exact file from its publisher
- [x] On Linux with real files, checked to the picture (`tests/video`); the same rendering tests with the Windows ffmpeg 9.1 under Wine
- [ ] **Nothing of this ran on the laptop.** Only there: getting ffmpeg and starting it under Smart App Control, the encoders of the graphics chip, Edge or Chrome for the drawings, names with Hindi letters
- [ ] No real model has chosen cuts yet; the reel shown was made from a plan written by hand
- [ ] Captions word by word

## ⬜ Faults that are known
- [ ] Two practice tests fail now and then, also without the small Jarvis (30 Dec, cloud): "its own ctrl+t first" in `tests/fastlane/own-paper.test.ts`, "another display language" in `tests/fastlane/notepad-real.test.ts`. The cause is not found
The open points are changed in the code; a point is done when it works on the laptop. Error pages of a site were seen and repaired on GitHub's Windows (`work/film2`), the rest was not seen there.
- [x] Agent name plates on Swarm overlapped at 1366×768. Names now pack on both axes, or hide, and never touch. Branch `work/swarm-ui`
- [x] Swarm core stayed idle while agents were working. It shows working as soon as agents are live. Branch `work/swarm-ui`
- [ ] **First: the new Notepad of Windows 11 lost words while Jarvis typed.** In the logs always the end of one group of up to 8 keys was gone, and later groups arrived. Most likely, not proven: Notepad drops waiting keys while something reads its text. Now nothing reads while keys are on their way, every piece is checked before the next one, only what is missing is added, and the clipboard is the last way (what was in it is given back). Typing begins only when the cursor rests, and nothing is typed again across an Enter in a program where Enter can send. Where the text box takes text directly, no keys are used. Code: `native/windows-hands/src/sure.rs`, `typed.rs` (rules, with tests), `clip.rs`. Other programs keep the fast way. The laptop still has to show "Milk and bread", a second line, and Hindi
- [ ] The Windows 11 check (`programs11`) without that repair: 1 to 3 checks red in most runs of 25 Dec, almost always Notepad, all green once (`work/approval-key`). With the repair it never ran
- [ ] Closing Task Manager: cannot be done, because it runs with higher rights. Jarvis says so
- [ ] Old Calculator (`win32calc.exe`): gets keys of the number pad instead of buttons. Any other calculator whose buttons have no names is refused, and nothing is pressed. "work out 12 plus 30 and copy it" works in one sentence. Whether its answer can be read is not known; otherwise Jarvis tells its own count and says so
- [ ] "Save it as my house in pictures" is understood without the AI. "as a pdf", "as my template", "as the same file" still go to the AI
- [ ] A page that does not load, or a field that does not show the typed words, is no longer "Done": Jarvis says "Not finished" and why (`server/fastlane/pages.ts`). When the address is right but nothing on the page can be seen, it says that. A half-done step is never tried again
- [ ] The check above broke messages by name on real Windows (`work/honest-done`, 25 Dec): emptying the search box of the name before read as "something else". Emptying a field may now be tried again, words never. Tested on the pretend desktop only
- [ ] Own names: "call music.example.in my music app", "open my music app and play the top song", "show my names", "forget my music app", and the list in Settings. "Open <address> and play a song" presses a plain Play button (`server/fastlane/names.ts`)
- [ ] Black spot in the middle of the core of light: could not be made to appear on Linux, neither before nor after. The places in the drawing that can give an impossible number are closed; look at it on a computer without a graphics chip
- [ ] Drawing without a graphics chip is measured and gets at most about a quarter of the time, otherwise a still picture, also when the quality was chosen by hand; the owner is told. `jarvis.exe` gives a busy but living server 3 to 7 minutes instead of 30 seconds, and a little more priority
- [ ] Measuring in `server/improve` takes 9 pairs in changing order (`compare.ts`), so the same code should no longer count as faster. It failed on Windows twice on 25 Dec with the old measuring; the new one passed once on Linux and has not run there

**Skill packs** (branch `work/skills`, joined in `work/join`; how to write one: `skills/packs/README.md`)
- [x] 37 ready-made guides in four groups, as files of the code, loaded only when needed, on and off by sentence and on the Skills page; missions, council and workshop get one fitting guide as text
  - Developer (11): `code-review`, `find-the-cause`, `plan-a-feature`, `tests-that-catch`, `check-a-page`, `ship-and-watch`, `speed-check`, `data-and-api-design`, `cloudflare-choice`, `cloudflare-state`, `cloudflare-deploy`
  - Designer (6): `design-craft` (the owner's own, whole, 12 parts), `design-review`, `accessibility-check`, `posters-and-pictures`, `blender-scenes`, `small-design-system`, `interface-texts`
  - Security (11): `secure-code-review`, `threat-model`, `dependency-check`, `leaked-secrets`, `web-app-check`, `static-analysis`, `security-report`, `phishing-check`, `incident-first-hour`, `harden-laptop`, `insecure-defaults`
  - Founder (9): `idea-check`, `plan-review`, `customer-talks`, `pricing-check`, `pitch-and-investors`, `launch-planner`, `weekly-review`, `first-hires`, `competitor-research`
- [x] All of them read again line by line by a second agent, licences and `design-craft` compared with the sources, tools checked against the code. Repaired: a password is never shown, also not its first letters; two design rules that gstack has from another author are out; searches in code say what they leave out, and `find_files` now also reads Vue, Svelte, Terraform, Docker and similar files; many more sayings, words such as website/site and laptop/computer count as one, web addresses in a sentence no longer disturb
- [x] Finding, on Linux without a model: every sentence in `tests/skills/packs.test.ts` finds its guide, small talk and simple orders find none, "open notepad" stays instant. With the practice AI loaded from the chat: all of Developer, two of Designer, three of Security, two of Founder. Skills page looked at in the browser, wide and at phone width
- [ ] Finding goes by sayings: of 20 new sentences nobody had prepared for, 13 found their guide. For the others the model must look into the group by itself, or the owner names the skill
- [ ] With the real model: does it load the fitting guide by itself, and are the answers better with it?
- [ ] On the laptop: PowerShell lines of `harden-laptop`, `static-analysis`, `small-design-system`; the `curl.exe` line of `speed-check`; zoom and Tab keys of `design-review` and `accessibility-check`; Windows fonts in a poster; the browser walk of `check-a-page`; a real deploy with `cloudflare-deploy`. Semgrep, CodeQL and Gitleaks were not run

## ⬜ Not started
Phone access · Outlook sign-in · world map · a race against Skydive (never claim "faster" before)

## Laptop: only the owner's laptop can prove these
- [ ] `npm run app`: own window, icon next to the clock, still there after a restart of Windows
- [ ] `npm run doctor`: everything fine, and it sees the real mouse
- [ ] "open youtube and play jadugarni song": a song really plays (GitHub's machine is asked to sign in)
- [ ] "open notepad and type hello", "open calculator and work out 12 plus 30"
- [ ] A 6-step Calculator task as one helper batch: pause mid-batch stops, a press that changes nothing stops, later steps do not run
- [ ] Move the mouse while Jarvis works: it pauses. Esc twice: it stops
- [ ] Sleep and wake; a whole day without a stop
- [ ] Voice with the real microphone
- [ ] Camera still in the Jarvis window: click, one photo, camera light off, picture in the chat
- [ ] A thin window after the wake: one picture of that window, crop matches the window on each monitor, a click from the picture asks
- The rest of the list is in `docs/TESTED.md`

### Apps that still need the owner's Windows laptop
Linux cannot open these. Practice pages and a pretend desktop are not the real thing.

**Programs:** Notepad, File Explorer, Settings, Paint, Calculator (Store and old), Control Panel, WordPad, Character Map, Clock, Calendar, Mail, Photos, Snipping Tool, Sticky Notes, OneNote, Media Player, Word, Excel, PowerPoint, Outlook, VLC, Spotify, WhatsApp, Teams, Zoom, Chrome, Edge, Firefox, VS Code.

**Real sites, signed in as the owner:** WhatsApp Web, Telegram Web, YouTube (a song that really plays), Instagram, Messenger, Discord, Slack, Teams, Google Chat, Google Messages, Snapchat, YouTube Music, Spotify, Netflix, Prime Video, JioHotstar, JioSaavn, Gaana, SonyLIV, ZEE5, Gmail, Drive, Docs, Sheets, Slides, Forms, Calendar, Meet, Photos, Maps, Translate, Keep, Classroom, Contacts, News, Google, Outlook, Microsoft 365, OneDrive, Zoom, Notion, Canva, Figma, GitHub, Stack Overflow, ChatGPT, Claude, Gemini, Perplexity, Copilot, LinkedIn, X, Facebook, Threads, Reddit, Pinterest, Quora, Amazon, Flipkart, Myntra, Meesho, AJIO, Swiggy, Zomato, Zepto, Blinkit, BigBasket, IRCTC, MakeMyTrip, BookMyShow, Wikipedia, Cricbuzz, ESPNcricinfo, Naukri, Trello, Dropbox, Twitch, Udemy, Bing, DuckDuckGo.

## Tools on the laptop
Node 24 and Git are enough for everything except `native/`. For Rust parts also: Rust (https://rustup.rs) and "Desktop development with C++" from the Visual Studio Build Tools. Without them, push the branch: the cloud can build `native/`.

## Found on the laptop
26 Dec 2026, Windows 11 Home 10.0.26300, Node 24.15, one screen at 125%. Code: `origin/main` (`baed03d`) plus the laptop's own commit "Starting Jarvis twice ...", which was put on top (one conflict in `tests/core/db.test.ts`, both tests kept).

**Ran and what came out**
- `npm run typecheck`: clean. `npm run doctor`: everything that was tested works (nobody moved the mouse, so that line was not tested).
- `npm test`: stopped by the owner after a few minutes, so there is **no result**.
- `tests/windows/hands-selftest.ts`: 45 ok, 3 failed, 1 skipped. `tests/windows/hands-attack.ts`: 34 held, 2 marked "got through". `tests/windows/screen-live.ts`: 18 ok, 4 failed, then a crash. `tests/windows/programs-live.ts`: 14 failed, but the run does not count (see the first two points).

**Faults**
- [ ] **Jarvis works in the owner's own Notepad tabs.** The new Notepad opens with the tabs of last time. "open notepad and type ..." then has a file of the owner in front (here a `.env` with keys), and the failure print of `programs-live.ts` wrote its whole text to the terminal. The file on disk was not changed (date still 4 Dec), but later sentences may have typed into that tab. Jarvis needs a new, empty tab before it types, and the test must never print a document it did not make
- [ ] `programs-live.ts` hides a Windows Terminal that is in front (`calm()`, made for GitHub's machines) and never shows it again. On the laptop that is the owner's own terminal
- [ ] `programs-live.ts`, first check: "You used the mouse or keyboard, so I look again first." Most later failures follow from that and from the foreign tab. Seen there and to try again on a clean run: "type twice": "the field shows something else than I typed"; "open calculator and work out 12 plus 30": "The screen did not change" (the same sentence worked in `screen-live.ts`, 891 ms, = 42); Task Manager: `screen_do` says "Step 1 (keys) was not ..." and not "off limits"
- [ ] `npm test` writes into the owner's real Pictures: `Pictures\Jarvis` ("Burning sky.jpg", "Burning sky (2).jpg", `Sources.txt`) and `Pictures\Jarvis Posters` (five PNG files) appeared during the run and are still there
- [ ] `screen-live.ts`: Telegram message by name: "I cannot read this window yet." "play kesariya on youtube" and "open youtube": "no browser window came to the front" (after 16 s and 28 s). "signed out is said": `Cannot read properties of undefined (reading 'tell')`. The WhatsApp message check passed but took 58.7 s (2.4 s inside Jarvis)
- [ ] `screen-live.ts` ends with a crash: `The database connection is not open` in `Gate.open` (`server/core/gate.ts:163`), called from `approval-keys.ts:28` when the helper ends after the database was closed
- [ ] `hands-selftest.ts`: "server: a step allowed by a rule, and one after a yes": "The screen did not change."
- [ ] Tests that still expect Office COM to work, while the helper now refuses it (`office_com`): `hands-selftest.ts` "password field, Enter, risky targets refused" and "COM call after approval"; `hands-attack.ts` "Office door: a yes works at all" and "a yes for a new program ..." are printed as HOLE although the helper refused. The tests are old, nothing got through

**Repaired since, on Linux only (26 and 27 Dec). Nothing of it has run on Windows: each line needs one try on the laptop**
- [ ] Notepad: Jarvis writes only in a new, empty document of its own. A program it started or brought forward owes a new document before the first letter (new by its title and empty by its text, read at the last moment). The Notepad of Windows 11 gets a new tab. Not sure: nothing is typed, and one sentence says why. A document Jarvis did not begin is the owner's: replacing, marking all, saving over, "Don't save" and words of the model ask first, and the question does not repeat its text. The owner's plain "type ..." still goes to the cursor. Try: Notepad with an old tab open, then "open notepad and type hello" (`server/screen/control.ts` `blank`, `tests/fastlane/own-paper.test.ts`)
- [ ] "open youtube" with the browser already open behind another window: Jarvis now fetches the browser window that got the tab (the title that changed says which; only the real address proves it), also a minimised one, and a browser whose name is not in the list counts when it shows an address field of its own. When Windows keeps another window in front, the sentence says so at once instead of after 16 s. Try: terminal in front, browser open behind it, "open youtube" (`arrived` and `shown` in `server/screen/control.ts`, `tests/fastlane/browser-front.test.ts`)
- [ ] The Telegram program that gives no readable controls: Jarvis uses the web version and says so, unless the owner asked for the program itself (`tests/fastlane/unreadable-program.test.ts`)
- [ ] Tests keep out of the real home: every test file gets a home of its own (`tests/home.mjs`), and a write into the real Pictures or Documents turns the run red. Files a run before 27 Dec may have left: `Pictures\Jarvis` and `Pictures\Jarvis Posters`. The owner looks at them and deletes them by hand
- [ ] Nothing touches the database after the close (the crash at the end of `screen-live.ts`); the `'tell'` error was a fault of that check itself
- [ ] `npm test` names each file as it ends and what runs now; Ctrl+C still says what passed and failed. `npm run test:quick` is a two minute look
- [ ] Calculator: a key that landed is not taken for a failure when its figure comes late ("The screen did not change", `tests/fastlane/sum-late.test.ts`)
- [ ] The Windows scripts on the owner's laptop (`tests/windows`): see `docs/TESTED.md`. They hide and close only their own windows, wait for resting hands, print of foreign windows only a length and a hash, count a refused Office call as right, and end with lines for this file
- [ ] Notepad, which key: a new tab is made with Ctrl+T, and with Ctrl+N ("New tab" in the File menu) when Ctrl+T brought none and the window shows tabs of its own. An older Notepad and WordPad never get Ctrl+N. In a Windows that is not English Jarvis types nothing and says that the title does not tell it the document is new. Try: both keys by hand, then "open notepad and type hello" with an old tab open (`tests/fastlane/notepad-real.test.ts`)
- [ ] "type twice": words typed at the cursor are found where the cursor stood, not only at the end of the text; two texts typed one after the other are checked as one (`tests/fastlane/at-cursor.test.ts`, `tests/fastlane/own-paper.test.ts`). Still open: the same rule for steps the chat model sends itself (`screen_do`), and fields with more than 200 letters when the cursor is not at the end
- [ ] The browser's own new tab is known in Chrome, Edge, Brave and Firefox. Try: a new tab in each browser you have, then "close the tab" (`EMPTY` in `server/screen/desktop.ts`)
- [ ] A minimised browser window is fetched to look for a tab only when its title names the site. Before, every "open ..." put minimised browser windows back on the screen. Try: two browser windows, one minimised, "open youtube" (`tests/fastlane/browser-real.test.ts`)
- [ ] Task Manager is "off limits" for a step as well as for a look, and a look at any window that runs as administrator says so. Try: `programs-live.ts`, and Notepad started as administrator (`tests/screen/high-rights.test.ts`)
- [ ] The 58.7 s of the WhatsApp check: the 2.4 s was only the second of its three sentences. `screen-live.ts` now prints the time of each part and how long Jarvis held still for the owner's hands
- [ ] One tab per site (the owner, 27 Dec): a search on the site in front goes on in its tab, and an empty new tab is used. Only when the real address says it is that site and nothing written on the page would be lost; otherwise a new tab, as before. Jarvis uses Ctrl+L, reads the address field before Enter and takes away what the browser added (`over` in `server/screen/desktop.ts`, `tests/fastlane/same-tab.test.ts`). Tried in a real Chromium on Linux, nine sentences, one tab. Try in Chrome and Edge: "open youtube", "search for doomsday trailer". Open: a YouTube tab that is not in front is not reused for a search
- [ ] Jarvis does not say "One moment" any more: it is quiet until there is an answer (`tests/voice/session.test.ts`)
- [ ] The player and the tabs by voice (pause, skip ahead, louder, full screen, next tab, reopen the closed tab, zoom, new line, several orders in one sentence): 49 of 49 steps on the stage, no AI. YouTube is the only player Jarvis knows; "reopen the closed tab" says nothing when there was none
- [ ] Whose document it is (safety review of 27 Dec, 13 holes, each with a test that failed first): another tab with the same words, an empty file of the owner, or a tab that comes forward after typing is not Jarvis's own; "select all, copy, type" asks; F5, Shift+Tab, Enter, Tab, Space, Ctrl+V/X, Backspace, Delete and a drag there ask; another program in front is not taken for Notepad; an editor that comes late still gets a new tab; a text that begins with a web address is a document (`paper-holes.test.ts` in `tests/fastlane`, `tests/screen`, `tests/protocols`)
- [ ] A step whose second look ends after the close does not run; `JARVIS_PLAIN_FOLDERS` counts only while the home lies in the temporary folder (`tests/core/closed-holes.test.ts`, `tests/core/guard-holes.test.ts`)
- [ ] Journal: words of a page in quotes are never kept, also when long, cut off, or with quotes of their own (`tests/journal/page-words.test.ts`)
- [ ] Open from that review: "In: title" of a kept question can hold the first line of an unsaved note (repair it if the laptop shows it); WordPad: Ctrl+T of the model changes the paragraph without a question; two conversations share one memory of "an editor was asked for"; a Notepad text that begins with an address refuses the owner's own "type"

**Built on 27 Dec for the owner's wishes, right on the Linux stage with real pages, not tried on Windows**
- [ ] Videos on every site, not only YouTube (`server/fastlane/any-player.ts`): "play the first video", pause, play, sound, full screen by the buttons of the page, never a letter. Open: skipping ahead there.
- [ ] Clean films for showing: the stage has a desktop with a taskbar (`tests/stage/look.ts`), and `--silent` keeps Jarvis from speaking.
- [ ] Incognito: "open incognito", "open YouTube in incognito", "incognito kholo". What is opened from the private window stays in it; if that fails Jarvis says so and does not use the ordinary window (`ScreenControl.mask`, `hidden`; `tests/fastlane/incognito.test.ts`). Try it in Chrome, Edge and Firefox
- [ ] Split screen: "open Wikipedia on the left and GitHub on the right", four corners, "swap the sides", "make the left one full screen", "show both again" (`split.ts` knows the words, `sides.ts` runs them). Try: is there a second browser window with no empty tab left; Calculator in a quarter; a video in full screen, then "open Wikipedia on the right"; two monitors
- [ ] Forms on a page by voice: "write Sam in the name", "fill the form, name ..., email ..., message ...", "click send it" asks first (`page-hand.ts`, `page-words.ts`)
- [ ] Quicker: an opened page is proven by the title of its window, and a page that still loads is not read again and again (`pages.ts`: `named`, `loaded`, `stood`). A YouTube search went from 4.7 to 2.5 s and "play the first video" from 3.8 to 1.1 s on the stage
- [ ] Next in the cloud: `bosscorners` steps 2 and 3 (play and pause in a corner), then `boss` in one take; `office` from sentence 4 on, and faster; the website chains not begun; Rust: whose menu entry it is, sliders set directly, whether a box stands in a form.
- [ ] On the laptop, with made-up files: sort + total + chart in Excel, a figure from Excel into Word (it may stand there without being bold, Jarvis says so), a house in Paint. Most likely faults and what Jarvis says then: no button for sorting, no Name Box, "I see no chart" although there is one, "I cannot find the paint pot", "The window for saving did not open".
- [ ] Open: a table by one paste of plain cells (`sheets.ts` `grid`, `stats`). On the stage LibreOffice opens its own "Text Import" window for such a paste, so chain `budget` stops at step 2 and the later steps prove nothing. Excel should take the cells at once, but this was never tried on Windows; the direct route (`server/office`) does not paste. The clipboard part (`clip.rich`, `clip.back` in `host.ps1`) never ran on Windows either.
- [ ] Names that were heard (`server/fastlane/sounds.ts`): a folder or file that exists, or for saving a name the owner said before or the document in front, wins when exactly one sounds the same. Unit tests only; not yet heard with a real voice.

### Found by running every test on the laptop, 28 Dec 2026
The first full run on a real Windows since the cloud built the new parts: 209 test files.
- [x] Fixed: "npm run doctor" and the updates said "no internet" although it was there. The small program that asks was ended while its connection still closed; Node 24 on Windows breaks off then (`scripts/way.mjs`)
- [x] Fixed: "open Notepad and type hello" while Notepad does not come: the direct way into Office used up the wait and said nothing, so the words went on to the letter in Word that was in front; only the question before overwriting stopped it. Now nothing is typed and Jarvis says so (`server/office/hand.ts`, `tests/office/not-there.test.ts`)
- [x] The test runner starts as many files at a time as there is free memory for. 11 at a time on 12 GB with 1 GB free stood still for seconds, and tests failed for no reason of their own
- [x] Tests that could never pass on Windows: paths (`net/proxy`), ending a program with its children (`net/update`), Ctrl+C (`windows/lib/laptop`), the real Impact font (`poster`), a file still open (`journal`)
- [x] Fixed: Jarvis stood still for 2 to 5 seconds while it copied its own code for an improvement. It copies in small steps now, and Stop works in between (`copyCalmly`, `tests/improve/calm.test.ts`)
- [ ] The tests of "improves its own code" need a real `node_modules`; with a link to another folder they wait for ten minutes each. They should say so at once

### Whole jobs given to Jarvis on the laptop, 28 Dec 2026
One sentence each, no help, screen recorded, the owner's mouse held, questions answered by a tester. Results opened and checked.
- [x] YouTube: "play Jadugarni" finds and plays it
- [x] PowerPoint "Attention Is All You Need": passed, then once more with ChatGPT designing every slide alone (`draw_slides`: our tool is only a pen). An order for a whole work ("make a presentation ...") goes to the strong model at once, never to a learned short way (`wholeWork` in `server/brain/which.ts`)
- [x] Blender: a harbour town with camera flight, four times (`build_in_blender`). The scene grows on the screen piece by piece. With the new guide "3D scenes in Blender" (`skills/packs/designer/blender-scenes.md`) it is clearly better; the last run took 170 s with 3 questions and ended by itself
- [x] Blender stuck: its view with real materials takes 1.8 GB more, even for one cube, and with 0.5 GB free Blender did not answer for 14 s (Windows closed it once on 27 Dec as "not answering"). Building is now shown in the light view in the same colours (1.3 GB instead of 3), the real light comes at the end, when memory is free. The first start of Blender takes 25 s and more when memory is short (4 s after that): Jarvis waits up to 3 minutes and says so
- [x] Jarvis looked at a finished scene 25 times, each time with a question, until its steps ran out: only the last 3 pictures were kept, so it forgot what it had seen. Now 8 are kept, and `look_in_blender` looks without a question because it changes nothing
- [x] Paint: "Open Paint and draw a painting of the Mona Lisa": 39 strokes on an empty sheet, looked at and painted over, 286 s, no question
- [x] The screen helper crashed once in the middle of that painting (0xC0000409), reading a button that was just vanishing. Not seen again in 300 tries, so the cause is not proven. The painter presses Enter there now, and when the helper ends it waits for the new one and draws only that form again (tried by ending it on purpose)
- [x] A refusal of the small model ("say I can't ...") is never learned as a short way, and is passed to the strong model instead
- [x] When the connection breaks after a sentence was already shown, the work goes on instead of ending (`mended` in `server/brain/loop.ts`)
- [x] Paint, any picture: new tool `paint_picture`. ChatGPT gives the strokes, looks at the result and paints over it. On an empty sheet of Paint, **nothing is loaded into it**; size and colours are set in Paint's own windows as a person does
- [x] What the newest Paint (11.2609, British English) does differently, all found by watching: its windows for size and colour tell nobody what is in them, and reading while the colour window is open makes Paint stand still up to 40 s (so the eyes rest then); a pull that begins beside the sheet draws nothing or makes the sheet smaller; a form is filled with the colour that is **not** switched on (tried out once in a strip that is cut off); a menu that closes leaves a cover named "Close"
- [x] An independent reader checked all of it before `main` and found eight real faults, all fixed and tried:
  - Paint: when the owner opened a photo in the window Jarvis had painted in, "go on" painted over it and saved it. The painter now compares the name of the picture in the window before every step, and Ctrl+S needs a question for any other picture (`pictureIn`)
  - Paint: when the owner clicked into another window while a colour was mixed, the code could be typed there. It stops at once and begins that form again
  - Blender: another file opened there by the owner is never touched; changes made by hand are kept in "... with your changes.blend" before a new scene (tried in the real Blender)
  - Blender: a slow or stopped start left it behind and the next order opened a second one. The same one is waited for now
  - Blender: `match` and two ways of writing files got past the word check; a look writes no files, also with a File Output node in the scene
  - PowerPoint: a slide the owner changed by hand, also only its colour, is not drawn again (tried in the real PowerPoint)
  - "I told Mom you can't come" at the end of a done order counted as "I can't", and the strong model got the whole order again. Only when nothing was done now. The practice test for this had never reached the small model; it does now
- [x] Every spoken or typed sentence looked through all guides three times and built hundreds of search patterns each time, about 5 ms on the laptop. They are built once now (`server/skills/packs.ts`)
- [x] When Jarvis was closed during a mission, the mission wrote into the closed database. Closing waits up to one second for it now (`server/swarm/engine.ts`)
- [x] `tests/workshop/build.test.ts` never ended on Windows, because it left Jarvis's Windows helper running
- [ ] `tests/skills/packs.test.ts` asks for a time under 5 ms: green alone, sometimes red while 11 test files run at once
- [ ] Blender's window was gone once in the middle of work on 28 Dec; no crash record. Its end is now written down with its code (`[blender] Blender ended, code N`)
- [x] A click on "Blank Presentation", "Blank workbook" or "Blank document" had no effect: such a tile was only marked, never clicked (`hands.rs`)
- [ ] **Half done, branch `work/laptop-fixes`, NOT on `main`: nine office orders in one chat** (Excel, Word, Paint, PowerPoint, delete; `film3.mts` on the laptop). Try 1 took 240 s and failed at Excel and Word; try 4 took 132 s. Fixed on the way, each seen in the real programs:
  - No table order ever went the direct way in the real Excel: `host.ps1` cut its answer off at depth 6, so columns came as "System.Collections.Generic.Dictionary". Now 12, with a test
  - New tool `make_table`: ChatGPT makes an Excel file directly (51 s instead of 170, 1 question instead of 11)
  - The first page of Word, Excel and PowerPoint is left by itself before writing (`takePaper`); an empty letter needs no question (`empty` from the helper); the Name Box of the newest Excel is found (`name_box` in `eyes.rs`, not yet tried live)
  - Undo in Paint is seen in the picture; `screen_task` says "Not finished" when it could not; `trash_files` is always at hand; Enter in "Save as type" asks as saving, not sending
  - "Sort it by price" finds the one column called "cost"; "save both" took an empty workbook behind the real one, now the one in front. Both not yet tried live
- [ ] Next: run `tests/windows/office-live.ts` with Office closed. It could not open Office from its pretend home; the helper now gets the owner's surroundings (`ownerEnv`). It was stopped in the middle on 28 Dec
- [ ] Word: "I typed it at the end, but I cannot read the Word document back" in try 4, and 15 s from the empty page to the first letter (`typeWord` in `server/fastlane/office.ts`)
- [ ] Then the whole `npm test`, the nine orders once more, and only then `main`
- [x] Fixed: Excel looked one time too many on the laptop, because what was just seen could be used again for 0.4 s only and a step takes 0.5 s there

### Whole jobs given to Jarvis on the laptop, 27 Dec 2026. On `main` since 28 Dec
One order each, screen recorded, questions answered by a tester. Results opened and checked, not taken from what Jarvis said.
- [x] Blender 5.2.2: Jarvis wrote its own script and started Blender with it: castle on an island, 310 things, 21 materials, camera flight, boat and flags move, `castle.blend` and a picture. 142 s, about 20 s of it Blender. It took three stopped rounds before: the way (start Blender with `--python`) had to be told
- [x] PowerPoint: 8 slides with table, real chart, timeline, notes and transitions, then the show. 240 s
- [ ] PowerPoint: the numbers and words of the chart are dark on dark, and Jarvis said it had checked every slide: it checks for overlap, not for contrast
- [ ] **Paint: not finished** (orange sky and a sun, nothing saved). `screen_look` gives a picture only when asked for it or when the list of controls is thin; Paint has many buttons, so the model never saw the sheet. And a click on the sheet that worked ("cannot see whether it worked") ends the whole list of steps
- [ ] `screen_task` answered twice "I can't control the laptop's screen in this chat"; that must count as failed, not as done
- [ ] Blender: a click in its window cannot be confirmed (it shows Windows no controls), so Jarvis gives up; it should start Blender with its own script by itself
- [ ] Jarvis stops early and says a question is still open although it was answered
- [ ] The first picture after the helper starts is black (`cap.rs`, first frame of Desktop Duplication). The painter does not believe a black one and looks again
- [ ] "Open Blender" did not find the program on the `main` of 27 Dec, morning; the Blender code is on `main` since then: look once more
- [x] Fixed: pictures from Windows could not be read by `server/blender/jpeg.ts` (size comes before the tables), `tests/blender/jpeg.test.ts`
- [x] Fixed: a field whose text is empty is read by its value (Edge's address field); unreadable is now an error, not "empty". Helper rebuilt on the laptop
- [ ] Try again live: "open YouTube" in an incognito window (it failed because of that field)
- [x] `npm run update` hung when git asked a question; the new updater of `main` replaced that code, look at it once more on the laptop
- [x] Stricter: a button the model picked in a desktop program asks, except in the known Office, Paint and Notepad windows; "New email" is free
- [x] Each kind of work has its own ChatGPT model (`server/brain/which.ts`): everyday typed chat Terra, voice and small things Luna, making things Sol, Blender and 3D Astra; "go on" stays with the model that did the work; changeable in Settings, Accounts. Before, everything typed went to Sol

### Facts about the real Windows programs. Branch `work/w-facts`
Read from Microsoft, NVDA, PowerToys and drivers that were tested on real Windows 11; facts, sources and what only the laptop can show: `docs/research/windows-apps.md`. All of it on the pretend desk only.
- [x] Paint: the sheet is found by its id `image` at a point in the window (our list of controls leaves it out), the tools are clicked with the mouse (UI Automation says "done" there and does nothing), a lost first click is given once more, a small Paint is made large first
- [x] Saving: the name in the window for saving is read back before Save is pressed (Windows writes its own name into it a moment late); Paint opens that window with Ctrl+Shift+S
- [x] Renaming in a folder: the ending is not typed twice ("draft.txt.txt"), and a question of Windows about the name is not called done
- [ ] On the laptop: the names of the colours and of the paint pot in Paint; the ten most likely failures are listed in `docs/research/windows-apps.md`
- [ ] For the owner of the rules: a real click on a colour in Paint asks. If the laptop needs it for every colour, decide whether known colour names may be clicked freely (`painting()` in `server/screen/review.ts`)
- [ ] Rust: keep groups with an id in the list; look whether a switch really switched; close an open menu before bringing a window forward
- [ ] Alt+F1 (a chart of what is marked) goes without a question, only in Excel and only when the owner's own sentence says chart or graph; "Sort Ascending" asks.
- [ ] Several orders in one breath ("write ..., scroll down and play the first video"): done one after the other; a sentence an older rule knows as a whole stays whole, and work for the model is not cut. In Notepad all after "type" is text ("type meet me in Tokyo at 5").
- [ ] Word matching, on by default for harmless commands: a sentence no rule knows ("i need a fresh tab", "zara awaaz kam kar do") is taken by its words, in no time, and Jarvis says "I took this as: ...". 90 fresh sentences: 39 of 62 right (24 before), none wrong. Optional, off: a model like Jev or a small local model, and buttons (`server/pick/`, `docs/research/pick.md`). A model was no clear gain in speed
- [ ] "Download this picture and call it misty hill" saves at once when the owner says it about the page in front; every other download asks as before (`Said` in `server/core/runs.ts`, `tests/media/spoken.test.ts`)
- [ ] Desktop programs: rename, move, open and add up in folder windows, Word and Notepad (`server/fastlane/works.ts`). On the stage with the programs of Linux behind Windows names; Word itself was never there
- [ ] Of several maximised windows the front one makes room for a side; from a private window new sides are private too
- [ ] The buttons of a long question are no longer covered by the "Using your screen" panel in a narrow window (`web/src/hud.css`)

**Slow, unstable, absent or filtered internet (27 Dec, all tried on Linux with a bad line, `tests/net`)**
- [x] Update: everything arrives before anything changes, goes on where it stopped, one plain sentence; `npm run app` repairs what an older updater left half done; no package is fetched when the lock file fits
- [x] Orders for the laptop, reminders, sums and the time of day need no internet and wait for nothing
- [x] Voice files: on where they stopped, never replaced by a page of the network, the percentage is said; the big voice is not fetched over a slow line by itself
- [x] Chat and sign-in: never a false "signed out", what was said stays, one more try, a long silence is said; a mission waits for Continue instead of failing
- [x] Downloads go on where they stopped when the site proves it is the same file
- [x] Slow pages are waited for, and that is said; an empty page is never called a result
- [x] The proxy of Windows is used (not for mail, no proxy scripts); `npm run doctor` says what can be reached
- [ ] On the laptop: `npm run update` over a weak line, a real sign-in page of a network, a real proxy

**Needs a change in the Rust helper, so it needs a Windows machine to build on**
- [ ] `text` answers "empty" when a document cannot be read; it must be an error
- [ ] While a window with higher rights has the focus, the watcher probably hears no key, so Esc twice may not stop. Try it first with Task Manager in front of a longer job
- [ ] After a window change the helper shows the last known list for a moment, marked only by its age

**Not tried yet:** `npm run app` (own window, icon, start with Windows), a chain of sentences to the real Jarvis with the ChatGPT plan, voice, YouTube with a real song, posters and downloads by sentence, sleep and wake.
