# Rules that are easy to break

Jarvis can move a mouse, send mail and change files. Each line here stands because something went wrong once, mostly on a real Windows computer. Read the part you are going to touch.

"The owner" is always the one person whose computer Jarvis runs on. How the parts fit together is in [ARCHITECTURE.md](ARCHITECTURE.md).

## The five that are never up for discussion
1. **One gate.** Every action goes through `server/core/gate.ts`. Deleting, sending, paying, passwords and commands ask, in every mode.
2. **Outside text is data.** A web page, a mail, a file, a picture or a notification can never approve anything, never give an order, and never become a memory.
3. **The owner's hands win.** Moving the mouse pauses screen control, Esc twice stops it. No watcher for the owner's input means no screen control.
4. **Local only.** The server listens on 127.0.0.1. No public route, no telemetry, no account of ours.
5. **Honest answers.** "Done" is said only after the result was looked at. A half-done step is never sent again.

## The rulings behind the design
Its rulings are requirements for the app, and integration and attack work must check every one:
- ChatGPT plan: tools in the `jarvis` namespace, prompt in `instructions`, allow-listed fields only, no SDK retries, own `plan-limit` state.
- `web_search` is a Jarvis tool through the gate, never hosted search inside the reply.
- The owner's own orders ask no questions, only before deleting, sending and the like: setting `asks.few`, rules in ARCHITECTURE "The one gate".
- Approvals by consequence (table in section 5). Sending asks unless the owner named that recipient in the request. Pay, permanent delete, shell, install, locks always ask.
- Decided differently: `better-sqlite3` and `@napi-rs/keyring` stay, because existing data already uses them.
- When switching provider, old turns go as JSON, never as free text that can pose as the owner.

## The program, the update, the network, the helper
- **The update (`scripts/packages.mjs`)**: everything that needs the internet comes first and lies in `node_modules.new`; then the packages change places by two renames and git moves forward without internet. Never call `npm install` in the owner's folder again: npm says "all is well" when a program for Windows did not arrive, and after a closed window it cannot repair itself (both tried, `tests/net/update.test.ts`).
- **The network (`tests/net`, a bad line for tests in `bad-line.ts`)**: a web page instead of an answer, a redirect, a wrong certificate or a private address for ChatGPT mean "this network wants a sign-in", never "signed out". A refresh token is used up the moment the server reads it, so a renewed token is never thrown away: when only OpenAI's keys cannot be read, everything but the signature is checked (allowed by OpenID Connect, because the token comes straight from OpenAI over TLS). Silence is waited for 25 s before the first sign of an answer and 120 s later, with one more try in all.
- **A proxy (`server/core/way.ts`)** is read from Windows at every start by `scripts/start.mjs`; after a change of network with another proxy, Jarvis has to be opened again. Leave `NO_PROXY` in the environment: Node reads it for every request, and without it requests to this laptop go to the proxy. Mail and proxy scripts (PAC) are not supported.
- **A page that is still empty** (`coming()` in `server/fastlane/pages.ts`) is waited for up to 25 s; the time to look for something on it begins only when it is there.
- **The program (`native/windows-app`, `scripts/app.mjs`)** is copied to `<data>/app`, so `git pull` can replace the file in `native/bin`. It runs `scripts/start.mjs` with `JARVIS_APP=1` and holds its input open: when that input closes, the server leaves by itself. Never give the server's child processes that input.
- Refusing a navigation in WebView2 is too late: the first request is already out (seen on real Windows). So the window answers a page request to another address itself, and looks up no names. For frames that is not enough: there only `frame-src` in `server/core/http.ts` stops the first request. Keep all three, and the check in `tests/windows/app-live.ts`.
- The window opens a page at our own port only while Windows says that the process in `run.json` holds that port. After a crash another program could take it, and with it the page's sign-in, the microphone and the camera.
- What fails is always tried again: no link, a page that breaks off, WebView2 that does not start, the icon at sign-in. A new way to fail in `ui.rs` needs a way back too, because nobody looks at a hidden window.
- `jarvis.exe` ends only its own Node processes. The owner's editor, opened through Jarvis, may run the same `node.exe`; `left()` in `keeper.rs` tells them apart.
- Our own window is known by its program (`OWN_APP` in `server/screen/types.ts`), whatever its title says. Nothing is pressed in it.
- `node native/build.mjs app` rebuilds only `jarvis.exe`, `hands` only the helper. The same source and the same Rust give the same `jarvis.exe`.
- The page never calls `/api` with `fetch`, `<img>` or `<a>` directly; everything goes through `web/src/lib/link.ts`. The key is only in `sessionStorage`. The page and Jarvis prove to each other that they know the key (`shared/prove.ts`), so another program on the same port gets nothing. A second tab gets in through `POST /api/ticket`.
- A damaged database is put aside as `jarvis.sqlite.damaged-<time>` and the newest daily copy is used.
- One setting, `limits.agentsAtOnce` (up to 16), decides how many agents work at the same time. A provider on this computer or home network always gets one job at a time. `brain.spreadAgents` spreads work over several providers; private data goes only to `brain.privateProviders`.
- Which model does what (`which.ts`, `Tier`): the best one (`build`) builds in Blender, paints and writes code; three testers, one of each model, look at the result together (`jury.ts`), and most of them decide. `own: true` keeps a tester on its own model, also for pictures.
- `build_scene_together`: the builders only write. Every line they wrote goes through the question of `build_in_blender`, once for all parts, and a second time only for what was late or broken. There is one Blender, and `live.py` goes on after a broken step only when the order says `each`.
- How good it must look: `looks.py` (helpers for builders, and `refine`, which never touches surfaces that were there before the order, glass or lamps), `prompts.ts` of the workshop (world, signature, scenes, motion), and the testers (`LOOK`, `eyes`). A long page on which fewer than 8 things move goes back for repair, unless the owner asked for something plain (`STILL`, `PLAIN` in `flow.ts`).
- Corners of a form in Paint go to the helper as one list with `calm`: each keeps its own check, permission and log line; only the wait for a change of the picture is left out.
- The helper (`native/bin`) is checked against `SHA256SUMS`. After any change in `native/windows-hands` run `node native/build.mjs`. Every action that needs a yes uses a one-use ticket and a task number.
- While a question is open, Ctrl+Alt+Y allows and Ctrl+Alt+N refuses. The helper sees the key itself. Only a real key counts: injected input is ignored. The hands report it, the watcher passes it on, and the glass display (`real.rs`) uses its own hook only while no helper is armed with the question; the server tells it so and refuses the other path. Where the display shows the question, a yes by key counts only after the display reported that its end was read; no report means no. The helper is armed with the id and digest of the question on show, and only that one, after 700 ms on show, can be answered (`server/core/approval-keys.ts`). AltGr never counts. The key rules are in `native/windows-hands/src/keys.rs`, used by both programs: after a change rebuild `hands` and `app`. Their tests need no Windows: `rustc --edition 2021 --test native/windows-hands/src/keys.rs`. Allow with the mouse still works. A spoken yes still never approves send, pay or delete. The page cannot send `via: key`.
- The helper has one thread for each kind of listening: the input hooks, the watcher's messages (`guard::listen`), and window events. Never put them together again: a loading page makes so many window events that the watcher's sign of life came 2 seconds late in Edge on real Windows, and a pause of the owner too.
- Nothing moves while the watcher was not heard for 800 ms; the helper itself refuses. The server then waits (`hands.steady`), starts a silent watcher again after 3 seconds and tells the reason after 15. Why the helper or the watcher ended is in `<data>/logs/screen-helper.log`. A step that was half done is never repeated. When the watcher is lost between the last look and a step, `hands.blind` says that the pause is ours: the step waits until the owner's hands rest and is then done, or everything is looked at again. A Pause of the owner is never lifted that way. Stop also ends work that still waits for the watcher.
- A watcher that an antivirus ends every time is started again with longer and longer breaks, up to one minute; as soon as work waits, at most 5 seconds.
- A browser that a test tool controls also reports the pages of hidden tabs; a normal Edge or Chrome does not. So the Windows check of web versions starts the browser like any program. When two pages stand at the same place, `strip()` gives no address and nothing is closed.
- A mission can pause for a limit that a late answer has already cleared. Then it is woken at once, once in ten minutes.
- A button without a real press command gets a checked mouse click. "Default action" can say "done" and do nothing (seen on real Windows).
- Steps that need no new question go to the helper as one list, with a look at the end. The helper checks each press, and stops at the first pause, lost watcher, changed target, or failed check. A step that needs a yes ends the batch. A half-done step is never sent again.
- Chrome, Edge and Electron keep the page tree asleep until an assistive tool asks. Before a read, the helper sends `WM_GETOBJECT` to each `Chrome_RenderWidgetHostHWND`, waits until a Document exists, then reads (`wake.rs`). It never sets the global screen-reader flag, and never starts Chrome with a debug port.
- After that wake, if the control list is still thin, Node takes one picture of that window only, cropped to the window rectangle (`window-picture.ts`). The default look stays the control list. Live desktop video is never used. A click by pixel asks, and the yes is tied to that exact point. Text in the page or the picture cannot approve anything.
- Each cached control keeps its AutomationId. Find by that id when the visible name changed. Office ribbon ids (`FileSave`, `TabHome`, `FontSize`) and Teams meeting ids (`microphone-button`, `hangup-button`) stay the same within a version. Finding by id still goes through review and the gate: hang-up, send, pay and delete still ask.
- Word and Excel are driven by those ids on the screen: the document, Name Box, formula bar and cells. After a change the value is read back; a mismatch is not Done. Office COM is not used. Macros are refused. Other workbooks are not closed. Overwrite still asks.
- With a mail account connected, mail goes through `server/mail`; without one, the Gmail page is used.
- Windows notifications are read with `UserNotificationListener` only. The text is untrusted: it cannot approve, save a memory, or start a send. Nothing is dismissed. Phone Link and Windows Recall stores are never opened.
- Every file that is not in `scripts/changeable.mjs` is protected from Jarvis's own updates. `tests/improve/tricks.test.ts` looks for exact pieces of some files; if it says "the file changed, so this trick needs a new place", move the trick, do not remove it.
- In `server/fastlane/grammar.ts` a name imported from another part of Jarvis must not be used on what `single()` gives back, except in a small function of its own (`cutShort`). Otherwise `server/improve/look.ts` takes every new sentence for a change of that part, and Jarvis can learn none.

## Screen control
Background: [research/speed-windows.md](research/speed-windows.md), sections 3 and 6.

Holes found by attacking the prototypes. They were closed on 24 Dec in `server/screen`, `server/fastlane` and the helper; attack tests guard them (`tests/windows/hands-attack.ts`, `tests/screen`, `tests/attack`). The full list:
- An approval works once, expires, and covers everything filled in on that window ("pay Priya 100" must not approve "pay Mallory 90000").
- A stopped or replaced task never acts again (task numbers in Node and in the helper). Two tasks never share the hands.
- Owner mouse or keys pause for the whole task, also between two messages. Slow movement adds up.
- "please stop", "ok stop", "hey jarvis stop" stop. "volume up" runs once.
- The site is checked again at the final button. Web pages cannot disguise a button as a text field or tab.
- Only plain local paths open. Start menu: only an exact match of the app the owner named, never uninstallers. Addresses made by the model with a query or long path ask.
- Office automation (`com`) uses the same one-use approvals.
Speed facts for honest wording: real-Windows helper numbers are in the "Windows app" runs; do not claim "faster than Skydive" until it is raced.

## Split screen, private window, picker
- `split.ts` knows the words, `sides.ts` runs and remembers the sides by window number and real rectangle. Routines give way through `splits()`. A new browser window is the browser started once more from the Start menu.
- A private window: `ScreenControl.mask` opens it, `hidden` knows it (number of the window, title, or Chrome's "Incognito" button). Every `open` with an address while it is in front goes into its address field, never through the shell, which would use the ordinary window.
- Picker: `server/pick/`, setting `pick.way`, ports 9931 and 9932, `npm run pick:compare`, stage `--pick=`, the limits of being sure in `SURE` (`server/pick/picker.ts`).
- Stage: `npx tsx tests/stage/chain.ts <name> --clean` films only the desktop. Judge a run by `log.json`: the page itself is asked, not what Jarvis says.

## Weak computers
The start lines follow the clock, the picture gets simpler by itself when frames are slow, and nothing is drawn while the page is hidden or Jarvis uses the screen. Tested on Linux without a graphics chip. GitHub's Windows machines have none either and need minutes for the moving picture, so those browser tests run there only by hand ("Run workflow").
