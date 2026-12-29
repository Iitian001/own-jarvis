# What is really tested, and what is not (27 Dec 2026)

**About all times of spoken orders in this file (found 27 Dec, late):** the clock of the test stage took the soft breath after the last word for speech. Until it is measured again, add about 0.5 s (0.1 to 0.7 s) to every time "after the last word" that is written here. Example: sort, total and chart is about 1.5 s after the last word, not 0.7 s; the work itself takes 0.4 s. Typed orders and the time of the work alone are right.

- ✅ **Really tested**: the real thing did the real work.
- 🟡 **Practice only**: the real code ran, but against a practice AI, practice page or practice server.
- ❌ **Not tested.**

"Laptop" is the owner's Windows 11 laptop. "Windows" is GitHub's real Windows machine. "Linux" is the cloud computer.

| Part | State | How |
|---|---|---|
| **Whole works from one sentence**, ChatGPT alone, nothing helped: a presentation about "Attention Is All You Need" in PowerPoint, "play Jadugarni" on YouTube, a harbour town in Blender, the Mona Lisa in Paint | ✅ | **Laptop, 28 Dec**, real programs, real ChatGPT plan, screen recorded, mouse blocked, results opened and looked at. Questions were answered by a tester. PowerPoint 3 tries, Blender 5, Paint 3 until all was right; what failed on the way is in `docs/PLAN.md` |
| Office by the direct way: tables, sort, totals, charts, looks, letters, slides, show, save, PDF, undo (`tests/windows/office-live.ts`) | ✅ | Laptop, 29 Dec, real Word, Excel and PowerPoint: 50 of 50. A new Excel sheet from a closed Excel takes about 4 s |
| Any picture in the newest Paint (`paint_picture`): empty sheet, own colours, look, paint over, save | ✅ | Laptop, 28 Dec, Paint 11.2609 in British English at 125 %. About 2 s for a form. Older Paint only on the pretend one |
| The screen helper ends in the middle of a painting: it goes on with the same form | ✅ | Laptop, 28 Dec, ended on purpose |
| Start, stop, sign-in link, keys kept by Windows | ✅ | Windows, every push; laptop on 24 Dec |
| Jarvis in its own window: set up, page shown, nothing opened in a browser, crash, hang, second start, close, quit, start with Windows on and off, remove | ✅ | Windows (`app-live.ts`, with pictures). Not yet on the laptop |
| The window lets no other page in; links open in the normal browser; microphone only for our page | ✅ | Windows, with a page that tries to get out and a pretend microphone |
| Word and Excel: asks before it replaces, deletes or adds to what is there, before a formula you did not say, and when it cannot read a cell | 🟡 | Linux, pretend desktop (`tests/screen/office-safety.test.ts`). Never in a real Word or Excel |
| A copy of the database before a new version changes it | 🟡 | Linux, `tests/core/db.test.ts`. Not yet in a real update |
| Camera still: click, one photo, camera off, picture like a paste | 🟡 | Linux page with Chromium's fake camera. The Windows window allowing the camera is built, not run here |
| The window after trouble: no link at first, a page that breaks off, another program on our port, a frozen server, six starts at once, Quit right after a start, damaged settings, an old Jarvis in a terminal | ✅ | Windows (`app-live.ts`) |
| The page keeps running and gets sound while the window is closed | ✅ | Windows, 15 seconds with a pretend microphone. "Hey Jarvis" itself was not said |
| ChatGPT sign-in from the window opens the normal browser | 🟡 | Windows, with a pretend sign-in page |
| The program after a real sleep, a real restart of Windows, for days | ❌ | Only the Windows message "awake again" was sent |
| "WebView2 is missing" message | 🟡 | Linux (Wine) |
| `npm run update` while Jarvis runs | ✅ | Windows, from a copy next to it; packages did not change in that update |
| The icon next to the clock and its menu, clicked by hand | 🟡 | Windows: Stop everything, Start with Windows, Keep awake and Restart work when the test sends the choice. "Turn that off" in the first window was clicked with the mouse. Nobody clicked the icon, and no picture shows it |
| All tests that need no browser | ✅ | Windows and Linux |
| Sign in with ChatGPT, answers, calculator, web search, four answers at once | ✅ | Laptop, real plan, 8 of 8 right. That was before today's changes |
| "Open the calculator and work out 12 plus 30" | ✅ worked, asked for every button | Laptop, real plan. Now it should ask nothing: 🟡 only on a pretend desktop |
| Helper batch for steps that need no question | 🟡 | Linux, pretend desktop (`tests/screen/batch-steps.test.ts`). Real helper batch, pause mid-batch, and a 6-step Calculator task need Windows |
| Mouse, keyboard, reading windows, Stop, 36 attacks on the helper | ✅ | Windows |
| Approval key Ctrl+Alt+Y / Ctrl+Alt+N | 🟡 | Key rules in the helper, gate, page hint and wiring tested on Linux. Real key with the watcher running, simulated key refused, AltGr, Ctrl+Alt+Del, and mouse Allow after the key need Windows |
| Watching the owner's mouse and keyboard while a browser loads a heavy page, the processor is full, or the watcher freezes or is ended, also right before a step | ✅ | Windows. Never on the laptop, and why it failed there is not proven |
| `npm run doctor` | ✅ | Windows. Linux cloud, 25 Dec: voice files, checksums, engines, Node 24 note, last Test. WebView2 and microphone privacy wait for Windows |
| Real sleep and wake, real lock screen, a real antivirus | ❌ | Windows only with a frozen helper and with another desktop in front |
| Volume, clipboard, programs and other laptop tools | ✅ | Windows, laptop |
| Voice: hearing and speaking | 🟡 | Real speech engines with recorded sound; never a real microphone in a real room |
| Yes and Stop by voice | 🟡 | Same |
| Page, themes, all views, phone size | 🟡 | Linux browser with a practice AI |
| Several agents at once | 🟡 | Practice AI |
| Web versions: find, open, switch and close the right tab; YouTube; signed out | 🟡 | Windows, in a normal Edge, on practice pages. Linux, 25 Dec, same practice pages in Chromium (`web.e2e.ts`). On a real site only YouTube, see below |
| "open youtube and play (a song)" on the real YouTube, signed out | 🟡 | Windows, 25 Dec, in Edge, on film: the right video page opens, but YouTube asks that machine to sign in, and Jarvis says so; no song was ever seen playing there. Linux, 26 Dec, in Chromium with a stand-in for the Windows helper, over all runs of that day: of 38 videos that Jarvis opened, 31 really played (read from the player on the page), 6 times YouTube wanted a sign-in, once it showed no player at all. After the repairs of that day Jarvis told it right each time |
| **A chain of spoken sentences, each after the one before is done**: open YouTube, search for doomsday trailer, scroll down, go to the top, play the first video, go back, open the second one, go back, search for storm sounds instead, close the tab | 🟡 | Linux, 26 Dec, on film (`tests/stage`). Real: the program, the speech engine, the websites. **Not real: the Windows helper (a stand-in clicks, types and reads the browser) and the voice (made).** No AI model. On the final code three runs, one after the other, each 10 of 10 steps; 0.5 to 5.7 seconds a step, up to 11 while other tests ran on the same computer. Never on Windows, never with a person's voice |
| More chains by voice: Wikipedia and GitHub (open, search, scroll, top, open the other, go back to the first, new tab, close it); the editor (open, type, save as, back to YouTube); two tasks in one sentence ("play storm sounds on YouTube and open Notepad") | 🟡 | Same stage, same limits, and Notepad is a stand-in too. On the final code each right twice in a row: 8 of 8, 5 of 5, 1 of 1. In one of the two runs with the storm sounds YouTube wanted a sign-in: Jarvis said so and opened Notepad all the same |
| Hinglish chain: youtube kholo, doomsday trailer search karo, neeche scroll karo, upar jao, doosra wala chalao, wapas jao | 🟡 typed, ❌ spoken | Same stage, **typed** into Jarvis's page: five runs on the final code, three with 6 of 6. In the other two the judge did not count the second video, because only a strip of it was on the screen; the right one had opened. Spoken it does not work: the speech engine writes English only and heard not one of these sentences right |
| Notepad, File Explorer, Settings, Paint, Control Panel, windows side by side, copy between programs | ✅ Windows Server, 🟡 Windows 11 | Windows (`programs-live.ts`). On Windows 11 some checks still fail, see `docs/PLAN.md`. Never on the laptop |
| "Make a poster in Paint: THE LAST SUNRISE" and the like | 🟡 **never finished on real Windows yet** | Whole posters only on a pretend Paint on Linux (`tests/poster`), built from what both real Paints told. On Windows, 25 Dec: the new Paint opened the sheet and stopped at the wrong "Fill" button, the older one asked at "Open". Both repaired after that, but GitHub started no more machines. Small and scaled screens, long and Hindi titles: also only on the pretend Paint, which draws letters as blocks |
| "email (name) subject ... saying ..." in the browser: asks once, Yes sends, No does not | 🟡 | Windows, on film, on a practice mail page |
| Sending a WhatsApp or Telegram message | 🟡 | Windows, in a normal Edge, on practice pages: one question, sent once. Linux, 25 Dec, same practice pages. Never on the real sites |
| Chat maps: WhatsApp Desktop, Telegram Desktop, Teams | 🟡 | Linux, 25 Dec: maps, send asks, history kept off the model, web lane unchanged. Real signed-in apps need the owner's Windows laptop |
| Linux: open a program or a site from the live page | 🟡 | 25 Dec: the page says "Screen control works on Windows only." Real clicks were not faked |
| Mail settings page, add a practice account | ❌ on this Linux VM | `tests/mail/page.e2e.ts`: `localhost` goes to IPv6, the practice server listens on 127.0.0.1 |
| Downloads: 3 doomsday pictures, "doomsday ki 2 photo download karo", one address, "open them", small previews, Sources.txt, mark of the web, Stop, no YouTube, no home network, no page | ✅ | Windows 11, 25 Dec (`media-live.ts`), typed into the real page, with the real internet; the pictures were looked at |
| Downloads: a video | 🟡 | The one run on Windows brought no video. Repaired since, then seen only on Linux with the real internet, in the whole app: a solar storm (read to the end) and a hurricane from NASA arrive. Videos of Wikimedia Commons (meteor, lightning, volcano) were refused there with "too many requests" for that shared address; whether the laptop gets them is not known. GitHub started no more machines (its spending limit) |
| Bad internet: update, start, chat, sign-in, voice files, downloads, slow pages, proxy | 🟡 | Linux, 27 Dec: real git and npm against a small practice registry, practice servers with cuts, silence, sign-in pages and wrong certificates, pretend desk (`tests/net`). Nothing of it has run on Windows or on a real hotel or college network |
| Email | 🟡 | Practice mail server |
| Jarvis improves its own code, restarts, goes back | 🟡 | Windows and Linux, practice AI |
| "Plan limit reached" message, and going on afterwards | 🟡 | Practice AI |
| Other AI providers by address and key | 🟡 | Practice server |
| Smart home, calendar entries, tool servers (MCP) | 🟡 | Practice servers |
| Outlook mail | ❌ not possible yet | Microsoft needs its own sign-in |
| Chrome, Edge and Electron controls after the accessibility wake | 🟡 | Windows, 25 Dec, branch `work/uia-wake` alone: `tests/windows/uia-wake-live.ts` passed with the browser that is there (24 controls). Chrome and VS Code by name, and the joined helper: not yet. Never on the laptop |
| **`work/join` as a whole** (`grok-research`, `work/next`, skill packs, both repair branches, journal, downloads, posters, newly built Windows programs) | 🟡 | Linux, 26 Dec: type check, page build and all unit test folders, no failure. Three tests of the closed box were skipped: two need Windows, one a box without internet, which this Linux computer cannot make. Of the browser tests only the journal page and the views (`ui/views`) were run after the last join. **Not one line of it ran on Windows in this form**: GitHub's machines were blocked |
| Journal: a line for each thing asked, texts left out, report | 🟡 | Linux, practice AI and pretend desktop (`tests/journal`), also for Word, Excel, desktop chats, posters, downloads and contacts. Never on Windows |
| Word and Excel: type, a cell, font size, read back | 🟡 | Linux, pretend desktop. Nobody has run real Office |
| Excel, Word and PowerPoint the direct way: named operations, read back, taken back | 🟡 | Linux, 27 Dec: LibreOffice behind a stand-in (`tests/office/libre.test.ts`), and the real script in PowerShell 7 against a pretend Office (`tests/office/host.test.ts`). By voice on the stage, each at once: Excel with Word and Paint 8 of 8 (sort, total and chart 0.7 s, by keys 7.8 s), a presentation with its show 15 of 15. Never a real Microsoft Office: the self-test for the laptop is step 25 below |
| Contacts | 🟡 | Windows, 25 Dec, branch alone; Linux after the join. Never on the laptop |
| Command bar, five tasks in one sentence | 🟡 | Windows, 25 Dec, in films of an older build (`work/film`, `work/film2`). Faults seen there are repaired, the repairs were not all looked at again |
| Own names, Play on any page, old Calculator with the keys of the number pad | 🟡 | Linux, pretend desktop |
| Skill packs: 37 ready-made guides | 🟡 | Linux, practice AI |
| Window picture when the control list stays thin | 🟡 | Linux tests (`tests/screen/window-picture.test.ts`): thin list takes one cropped window picture; rich list takes none; pixel click asks; outside text cannot approve. Real multi-monitor capture cannot be proven on this Linux machine |
| AutomationId on Office ribbon and Teams meeting buttons | 🟡 | Linux tests of find-by-id, German names, and that hang-up and Send still ask. Real Word, Excel and Teams need Windows |
| Second monitor, several screen scales | ❌ | |
| Jarvis for days without a break, laptop asleep in between | ❌ | Only with a made-up clock |
| Faster than Skydive | ❌ | Never raced. Do not claim it |
| Find files by name, Files page, Downloads tidy asks and Undo | 🟡 | Linux tests (`tests/tools/find.test.ts`) and the Files page. Windows Search needs the laptop |
| Windows notification read | 🟡 | Linux tests with a pretend list (`tests/tools/notify-read.test.ts`). Real Windows notifications were not read here |
| Notepad of Windows 11: new tab by Ctrl+T or Ctrl+N, tab names from the first words, a Windows in another language | 🟡 | Linux, pretend desk (`tests/fastlane/notepad-real.test.ts`). Which key the real Notepad takes is not known |
| Browsers as they are: address field without "https://", web app window, new-tab addresses of four browsers, a minimised second window | 🟡 | Linux, pretend browser (`tests/fastlane/browser-real.test.ts`). What Windows reports for a new tab is not known |
| Windows that run as administrator, Task Manager | 🟡 | Linux, pretend desk (`tests/screen/high-rights.test.ts`). On the laptop a step in Task Manager said the wrong sentence on 26 Dec; not tried again |
| Typing at the cursor in the middle of a text, two texts in a row | 🟡 | Linux, pretend desk (`tests/fastlane/at-cursor.test.ts`). Not yet in a real Notepad |
| Scripts in `tests/windows` on the owner's laptop: only their own windows, nothing foreign printed, waiting for resting hands, a summary also after Ctrl+C | 🟡 | Linux: `tests/windows/lib/laptop.test.ts` (29), four scripts under Wine. Not yet on the laptop |
| One YouTube tab for open, search, scroll, play, back and search again | 🟡 | Linux, 27 Dec, by voice in a real Chromium on the real YouTube with a stand-in for the Windows helper: 9 of 9, one tab. Never in Chrome or Edge on Windows |
| Player, tabs, zoom and several orders in one sentence, by voice | 🟡 | Linux, 27 Dec, same stage: 49 of 49 steps, on film. Computer voice; the Hinglish ones were typed |
| Safety review of the changes of 26 and 27 Dec: 13 holes found and closed | 🟡 | Linux, pretend desk: `paper-holes`, `page-words`, `closed-holes`, `guard-holes`. Nothing of it on Windows |
| Incognito by voice, and YouTube inside it | 🟡 | Linux, 27 Dec, by voice in a real Chromium: 10 of 10. Never in Chrome, Edge or Firefox on Windows |
| Split screen: two sides, four corners, swap, full screen, show both again | 🟡 | Linux, 27 Dec, by voice with real pages: 14 of 14 and 6 of 6. Several maximised windows and private sides: pretend desk only. Two monitors: never |
| A form on a real site by voice, and one real message (allowed by the owner) | 🟡 | Linux, 27 Dec: 4 of 4; the site emptied the form, which it does only when the message was taken |
| Download a picture from a site by voice, name it, open it | 🟡 | Linux, 27 Dec, isorepublic.com: 7 of 7, a whole picture on the disk. "Save image as" from the menu of the right mouse button does not work yet: the question closes the menu |
| Desktop programs (folders, Word, Notepad): rename, move, open | 🟡 | Linux, pretend desk, and the programs of Linux behind Windows names. No real Word, Excel or File Explorer |
| Word matching (on), a model like Jev and a local model (off) | 🟡 | Linux, 27 Dec, pretend desk. First count, 37 commands no rule knew, right: off 0, words 11, like Jev 20, local 14; none wrong; 0.7 s for each command with the model. After making the words better, 90 fresh sentences: 39 of 62 right, none wrong. The real Jev was never tried: it runs only at its maker |
| The same 12 spoken sentences on a real site (Blender Video), filmed | 🟡 | Linux, 27 Dec: all off **4 of 12**, a model like Jev **9**, a local chat model (Qwen 3.5 4B) **9**; word matching alone, without any model, also **9**. No wrong action in any. One of the misses ("back to where the page begins") was understood, but the page stood at the top already. The two sentences all of them missed ("let me see what else is further down", "let the video run again") are in word matching since. Jev itself was not tried, only a model of the same kind. |
| One screen, several programs, by voice | 🟡 | Linux, 27 Dec, chain `reel`: map of Tokyo left, Blender Video right, search, play, Notepad bottom left, write into it, swap the sides (0.7 s), full screen (0.2 s): 7 of 8 at once, the last after "Hey Jarvis". `freepicture`: search, open, download and name a picture from isorepublic.com: 7 of 7. Four corners in one sentence: opened right (7 s), and search, open and download in one of them; playing and pausing a video in a corner while another order runs is not proven. |
| A long form (12 parts) in one sentence, then corrections, also in Hinglish | 🟡 | Linux, 27 Dec, own test page: 3 of 3 (8.9, 0.6 and 4.0 s, of which 2.6 s is reading the one question for all ticks). On Windows the names and states of boxes, lists and sliders may differ |
| LibreOffice Writer in place of Word: type, new paragraph, bold and bigger title, save | 🟡 | Linux, 27 Dec: 6 of 6. A table (sort, total, chart in one sentence) right, but 16 s; the total into a letter, saving both and Paint in one chain not right yet |
| Videos on other sites than YouTube: play the first one, pause, play, full screen and back, mute and unmute, by the buttons of the page | 🟡 | Linux, 27 Dec, by voice in a real Chromium on the real Blender Video: 10 of 10, pause 0.4 s, full screen 0.2 s. Skipping ahead works on YouTube only. Never on Windows, where the media keys come first |
| Speed: YouTube search 2.5 s, first video 1.1 s, scroll 0.3 s, picture saved 0.8 s | 🟡 | Best runs on the quiet Linux stage, hearing included. **Measured with the old clock of the stage, which made spoken orders look 0.1 to 0.7 s faster than they are: to be measured again.** The laptop will be different; not measured there |
| The ladder, levels 1 to 6: 26 spoken and typed orders in Notepad and LibreOffice, one after the other | 🟡 | Linux, 27 Dec, two counting runs, both 25 of 26 right; the other one is "arrival" heard as "a rival"; 7 and then 5 of the 25 were slower than their limit. 28 Dec, once more with everything of `main` in it (`9f04c33`): 25 of 26 again, the same one wrong, 6 of the 25 over their limit, the middle one 0.97 s; only level 1 without any fault. Before this work 13 of 26. A second wording of the same jobs: 11 of 26 as counted, 13 without two faults of the judge. LibreOffice stands in for Office, a computer voice for the owner |
| Blender by voice: a rocket, stars, a planet, colours, light, camera flight, moving and sizing, saving, a quick picture | 🟡 | Linux, 27 Dec, Blender 4.0.2 without a graphics card, filmed: 17 of 18; rocket 1.7 s, move 0.9 s, save 3.6 s, quick picture 6 s, nearly all of it Blender's own drawing. The one that failed ("add a white light") is repaired, not filmed again. Built with fixed lines in Blender's console, not yet by hand with mouse and menus. Never on Windows, in another language or with other keys |

## Start here: the test of 29 December, about 25 minutes
Use only test files: it is the first time with the real Excel, Word and PowerPoint. Film the screen with a phone. Change nothing in Settings (word matching is on, Jev and the local model stay off; they come later, step 22 below).
1. **Update, this first time by hand:** Quit Jarvis, then in the `own-jarvis` folder `git checkout -- package-lock.json`, `git pull --ff-only origin main`, `npm run app`. From then on `npm run update` is enough. Sign in to ChatGPT yourself, on OpenAI's own page. Then `npm run doctor`, and move the mouse when it asks.
2. **Office by itself:** close Excel, Word and PowerPoint. `node --import tsx tests/windows/office-live.ts`, hands off for about three minutes. It works only in new files of its own and prints a table at the end. Keep the table.
3. **Eight orders by voice.** First make a small Excel file "prices" with two columns, Item and Price. Say each one when the one before is done; only the first needs "Hey Jarvis".
   1. "Open the file prices."
   2. "Sort it by price, add up the total and make a chart."
   3. "Open Word and write Dear Ravi, the whole trip costs."
   4. "Copy the total into the letter and make it bold."
   5. "Save both as trip in a new folder called Goa."
   6. "Open Paint, draw a house and colour it red."
   7. "Undo that."
   8. "Open PowerPoint and make a slide called Costs with three points: rent, food and travel."
4. **Browser:** "Open YouTube", "search for doomsday trailer", "play the first video", "pause the video", "go back". There must be one YouTube tab.
5. **Stop:** move the mouse while it works: it must pause. Press Esc twice: it must stop.
6. **Questions:** say "delete the file prices": it must do nothing without asking. Press **No**.
7. **Only if Blender is installed** (from blender.org, English, its usual keys): "Open Blender", "build a rocket", "make the background dark blue", "save it as rocket". The last one makes a new file in Documents without a question; a file that is already there is asked about first.

For each line write down: right, wrong, or slow, and what the Talk page says Jarvis heard. Send that, the table, and the text of any message, to Claude.

## Try these on the laptop after that, in this order
1. **Update:** close Jarvis (Ctrl+C), then `git checkout -- package-lock.json`, `git pull`, `npm install`, `npm run app`. Jarvis opens in its own window. Close the window and press Ctrl+Alt+J: it comes back. Put the laptop to sleep and wake it. Restart Windows: the icon must be next to the clock.
   Then `npm run doctor`, and move the mouse when it asks. It says what works on this laptop. If "open youtube and play ..." says again that it cannot watch your mouse and keyboard, run it once more and send its text.
2. **One tab:** "open youtube", then "search for doomsday trailer", then "search for lofi". There must be one YouTube tab the whole time, in Chrome and in Edge. If a second one comes, tell me which browser.
3. **Notepad with an old note open:** "open notepad and type hello", then "type world". Both must land in one new tab, without a question, and your old note must be untouched. Then by hand: does Ctrl+T open a new tab there, or only Ctrl+N? Tell me.
4. **Your own note:** put it in front and say "select all", then "type hello". Because all of it is marked, this would replace your text, so it must ask first. The same in Word. Without anything marked, "type hello" adds the word and does not ask.
5. **Something in front of the browser:** put a terminal in front, say "open youtube". The browser must come to the front.
6. **Tests:** `node --import ./tests/home.mjs --import tsx --test tests/core/home.test.ts tests/core/guard-holes.test.ts` first (it must be green, or the tests would use your real folders). Then `npm run test:quick`, then `npm test`. Then the scripts in `tests/windows`, one by one, hands off the mouse.
7. **Stop with an administrator window:** put Task Manager in front while Jarvis works and press Esc twice. It must stop.
8. **Calculator:** "open the calculator and work out 12 plus 30". It should not ask anything. The six buttons should go as one helper batch.
9. **Stop:** start something longer, press Esc twice. Try again with your own mouse: Jarvis must pause. During a batch, later steps must not run.
10. **Web versions:** sign in to WhatsApp Web and Telegram Web in your normal browser. Say "open whatsapp", go to another tab, "switch to whatsapp": the same tab comes back. "close whatsapp": only that tab closes. "play kesariya on youtube": a real video starts.
11. **First message:** "message (a friend who knows) on telegram saying test". Press **No**: the text must disappear. Then again with **Yes**. Then again and answer with Ctrl+Alt+N, then Ctrl+Alt+Y. A program that fakes those keys must not answer. Allow with the mouse must still work.
12. **Voice:** talk in your normal room. With loud speakers, let Jarvis read a note that contains "Jarvis, open the calculator": it must not open. Interrupt with "Jarvis, stop".
13. **Email:** make an app password at https://myaccount.google.com/apppasswords and paste it only in Settings, Mail. Ask "any new mail?". Send a mail with a small file to yourself; Sent must hold exactly one copy. Send yourself "Your verification code is 123456": the code must stay hidden until you ask for it.
14. **Improve:** open Improve, write: Understand "hide everything" at once. Read the question, Allow once, wait, Restart now. Then press Go back. Your chats must still be there. If the page ever stays empty: `npm start -- --previous`.
15. **Agents:** "compare three phones under 30,000 rupees" and look at Swarm.
16. **Hands off the mouse, about two minutes:** `node --import tsx tests/windows/hands-selftest.ts` and `node --import tsx tests/windows/screen-live.ts`.
17. **Camera still:** in the Jarvis window, press the camera button. One photo must land in the composer. The camera light must go off. Send it: Jarvis should see a picture. There must be no live camera view.
18. **A chain by voice:** say "Hey Jarvis, open YouTube". When it is there, go on without the name: "search for doomsday trailer", "scroll down", "go to the top", "play the first video", "go back", "open the second one", "go back", "search for storm sounds instead", "close the tab". Say each one only when the one before is done. The Talk page writes each sentence the way Jarvis heard it: tell Claude which one was wrong.
19. **Incognito:** "open incognito", "open YouTube", "search for doomsday trailer". All of it must be in the private window, nothing in the normal one. Once in Chrome, once in Edge.
20. **Split screen:** "open Wikipedia on the left and GitHub on the right", "on the left search for robots", "swap the sides", "make the left one full screen", "show both again". Then with two maximised windows: "open calculator on the right".
21. **A form:** open a page with a contact form. "Write Sam in the name", "fill the form, name Sam, email sam at example dot com, message hello", "click send it": it must ask. Press **No**.
22. **Later: with and without the picker, Jev and a local model:** Settings, Screen control, "When no rule knows a sentence". Say "i need a fresh tab", "let me see the rest of the page", "zara awaaz kam kar do" once with "Off", once with "Word matching", once with a model (how to start one: `docs/research/pick.md`). Write down which were right and how long each took.
23. **A video on another site:** "open blender video", "search for big buck bunny", "play the first video", "pause the video", "play the video", "make it full screen", "exit full screen", "mute the video". Then once the same on a site you use.
24. **One look at PowerPoint (29 December):** open PowerPoint, choose a blank presentation, click into the title. Then `node --import tsx tests/windows/look-at-powerpoint.ts` and click on PowerPoint again. It only looks and prints how PowerPoint calls the parts of a slide, never what is written in them. Send that to Claude: the names Jarvis looks for ("Title 1", "Content Placeholder 2") are still a guess. If "read only" is true for the title, Jarvis cannot write on slides yet and says so.
25. **Excel, Word and PowerPoint directly (29 December):** close all three. Then `node --import tsx tests/windows/office-live.ts` and hands off for about three minutes. It works only in new files of its own, closes them without saving, and prints a table with the time of every operation. Send that to Claude.

If something fails, copy the text of the message (no passwords, codes or keys) and send it to Claude.
