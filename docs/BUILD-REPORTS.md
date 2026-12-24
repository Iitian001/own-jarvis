# What each part built, tested and left open
Reports written by the build agents on 24 Dec 2026, before the parts were joined. The interface, joining and attack steps hit the usage limit and have no report.

## foundation
The foundation is built and type-checks: contracts, core server, safety gate, fake model, a bare page and docs/ARCHITECTURE.md. The six parts can start from ARCHITECTURE.md. All tests pass on Linux; nothing has run on Windows or with a real model.

How the parts plug in:
- Each part drops a server/<folder>/module.ts (loaded automatically) or a web/src/views/<name>/view.tsx (found automatically). It talks to other parts through typed services in shared/services.ts.
- Every action goes through run.exec, which calls gate.execute. Screen control calls ctx.gate.execute directly and passes a recheck.
- Owner-only controls (answering approvals, modes, grants, settings, releasing the kill switch) are not handed to parts. This is a boundary inside one program, not protection against hostile code running in it.

Choices made:
- The server runs through tsx with no build step. The default port is 47800, and each part has its own port range.
- Sending, buying, deleting, passwords, shell commands and unclear clicks always ask, in every mode, and no grant changes that. Auto mode only lets reversible actions through, for at most 8 hours, and it ends on restart.
- The database is better-sqlite3. A normal 'npm install' from the lockfile made npm run node-gyp for it, which needs Python and a compiler and would probably fail on the owner's laptop. A project .npmrc now turns package install scripts off. A clean install without them starts correctly.
- I left out the screen-control packages, so SCREEN chooses them.

### Works, and how it was checked
- Install and start: a clean copy installed with plain 'npm install', built the page and served it. The sign-in link worked, a second 'npm start' reused the running copy, and npm audit found 0 vulnerabilities (Linux, tests/windows/start-smoke.mjs)
- Dev mode: 'npm run dev' served the page through Vite; I only checked the returned HTML
- Safety gate (tests/core/gate.test.ts): decision table, taint and cross-site rules, approval tied to exact tool + arguments + target and used once, expiry, re-check after approval, voice limits, stopping 4 running tasks in under 100 ms, kill switch surviving a restart, undo once, background work off by default
- Activity log: edits and a cut-off end are detected, and saved keys never appear in it
- Local server security (tests/core/server.test.ts): one-time link, limited tries, session stored as a hash, Host, Origin and cross-site checks on HTTP and WebSocket
- Real Chromium attack test (npm run test:e2e): another website and another local port could not open the socket, read data or trigger the kill switch; a rebinding address got 421. The page is cross-origin isolated and showed no console errors
- Migrations: whole schema created once, a failed migration leaves nothing behind, reopening works, daily backup, full-text search follows edits and deletes
- Module loader: parts add routes and messages, and one broken part does not stop the others
- Page reconnect: missed events are replayed, or marked stale when they are too old
- Fake model: text, tool calls, errors, rate limits and cut connections over Responses and chat-completions HTTP
- npm run typecheck passes for server, shared, web and tests

### Not tested
- Anything on Windows: npm start, opening the browser, Windows Credential Manager, taskkill, Ctrl+C. tests/windows/start-smoke.mjs is ready for the start and key-storage checks
- macOS keychain
- Any real model or real sign-in; the core makes no model calls
- The fake model's WebSocket mode has no test of its own
- Telemetry values, large-result artifacts, and the owner routes for grants and artifact files are written but have no direct test
- npm start on a Node version other than 22.23

### Missing
- The page is only a bare frame: connection, stop and release, approval cards, and a Status view. UI replaces App.tsx and base.css
- No chat, sign-in, memory, voice, swarm or screen control yet; those messages answer with a plain 'cannot do that right now' error
- No GitHub Actions workflow runs the app tests on Windows yet
- README.md still says there is nothing to install
- THIRD_PARTY_NOTICES.md does not exist yet
- On Linux the key that opens saved secrets is a protected file, and the app says so on the Status page

### Needs from the other parts
- All parts: read docs/ARCHITECTURE.md first, set your own JARVIS_DATA and JARVIS_PORT, and use buildPage() in browser tests so nobody fights over web/dist
- BRAIN: handle chat.send and chat.stop, create one run per turn, pass only the owner's own words as ownerText, and mark the run when you add private or outside text to a prompt yourself
- TOOLS: provide read_artifact and find_tools (the core offers ctx.artifacts and ctx.tools.search), and run defuddle in a worker that can be killed
- SCREEN: choose and add the screen-control packages, call ctx.gate.execute with recheck for each step, and do nothing while ctx.gate.pending is above 0
- VOICE: export createVoice(link) from web/src/voice/index.ts
- UI: replace App.tsx and base.css, and keep link.ts, define-view.ts and views.ts or an equivalent
- Main session: commit .npmrc and package-lock.json (without .npmrc, npm install may ask for Python and a compiler), add a Windows workflow that runs npm install, typecheck, npm test and node tests/windows/start-smoke.mjs, then update README.md and add THIRD_PARTY_NOTICES.md

## brain
The BRAIN part is built and type-checks: ChatGPT sign-in, model providers, and the chat and agent loop. Its 36 tests pass on Linux against fake servers. No model has answered yet with a real account or key, and nothing has run on Windows.

How it works:
- server/auth: the official "Sign in with ChatGPT" flow (loopback callback, PKCE, one shared refresh). Tokens stay in the encrypted storage.
- server/providers: one small client of our own for Responses, chat-completions and Anthropic. The ChatGPT plan sends only the allowed fields, with tools inside the "jarvis" namespace. Keys are tied to one address and redirects are refused. Google runs through its OpenAI-style address.
- server/brain: the agent loop, history, shortening of long chats, private chats, the persona and the modes.

Choices I made:
- Voice uses the quick model with no thinking; typed chat uses the strong model. Extra providers go in order after the plan.
- When a provider fails mid-task, the next one continues from the tool results already gathered, so no action runs twice. If words were already shown, Jarvis reports the error instead of repeating itself.
- When the plan limit is reached, helper agents stop asking at once. The owner's own next question still tries.
- Red mode is on exactly while the safety mode is "auto". It changes how Jarvis works, never what is allowed.
- The model's hosted web search is never part of a chat, because it would bypass the gate. brain.webSearch() makes a separate call holding only the search words.
- Memories count as private only once outside text enters the conversation. Marking them private on every turn would make "open bbc.com" ask first. This is my reading of the rule, so the main session should confirm it.
- I did not use the AI SDK. No new packages were added.

### Works, and how it was checked
- Sign-in against a fake OpenAI sign-in server (tests/brain/auth.test.ts): full flow, forged callback refused, 10 callers share 1 refresh, sign-in survives a restart, dead session, declined, plan use not allowed, forged identity, changing account. No token appears in the API replies I checked or in any file on disk
- Real OpenAI sign-in page, signed out: it accepted our request and showed the log-in page; I stopped there
- Real addresses without a key: OpenAI, Anthropic, Google, OpenRouter and Groq all answered with an error, and Jarvis turned those into short sentences. Google's list-shaped error was fixed afterwards and checked with a unit test only
- Direct secure connection from our own client to api.openai.com
- Stream formats (tests/brain/wire.test.ts, fake server): 10 tool-call shapes, cut-off arguments never run, hidden reasoning fields sent back, think tags, servers that do not stream, silent model timeout, stop closes the connection
- Address safety: metadata, disguised, private and VPN addresses recognised; a key never follows a redirect
- Chat on the plan against a fake that refuses every field outside the documented limits (tests/brain/chat.test.ts): parallel tools, history, approval refused by the owner, outside-text labels carried to later turns, interruption, retry, plan limit then fallback
- Provider routes and the Test button: list, chat, tool and picture checks, shown per step (fake server)
- Fields a server refuses are left out automatically and remembered until restart
- Services for other parts: complete, agent, webSearch, token budget, at most 4 helper calls at once on the plan, background calls refused until the owner allows them
- Conversations: search, rename, delete including files, private chats leave no messages in the database, long chats shortened after the answer
- Modes calm, live, watch, coach and red; stop all and kill switch
- Together with the other parts present at that moment: three turns through the page socket reused the open connection, first text after 3 to 19 ms of our own time (fake model on the same machine)

### Not tested
- A real ChatGPT sign-in, real plan replies, real plan limits, and which plans are accepted
- A real reply from any provider; keys were never used
- Hosted web search with a real answer. The reader for its sources has no test
- How the persona sounds with a real model
- Anything on Windows, including the sign-in callback and Windows Credential Manager
- Local model apps such as Ollama and LM Studio
- Choosing tools through find_tools when more than 26 tools exist, warm(), stream(), and switching because a conversation is too long are written but have no direct test

### Missing
- No support for a network that needs a company proxy
- No reading of remaining plan allowance: OpenAI documents no address for it, so the limit message links to the ChatGPT usage page
- Private chats keep no messages, but run and activity log rows still exist, including the first 80 characters of the question as the run title
- Jarvis chooses the first models by name; the owner can change them in Settings

### Needs from the other parts
- TOOLS: the web_search tool can call ctx.services.tryGet('brain')?.webSearch(query, signal). null means no provider here can search, so use the keyless route. Mark the result as outside text
- TOOLS: when I last checked, the tools part did not load because 'POST /api/tools/recheck' was registered twice (the core already has it), and server/schedule had 2 type errors (scheduler.ts:74, watch.ts:39)
- TOOLS: find_tools must print exact tool names, because the brain reads them from its text to unlock those tools
- UI: all BRAIN routes in shared/part-api.ts exist. New there: GET and POST /api/brain/mode, the brain.mode event, 'another' on login, and 'steps' in the provider test
- UI: show 'Using ChatGPT plan' and a 'Manage usage' link to https://chatgpt.com/settings/usage near the composer, which OpenAI's guidelines ask for
- UI: turning red mode on means sending mode.set with 'auto'
- UI: chat.send while the kill switch is on answers with an 'error' event, not turn.end
- Main session: confirm the memory-privacy choice described in the summary
- Main session: the brain does not use the AI SDK packages (ai, @ai-sdk/*); remove them if no other part does
- Owner: sign in once, press Test on the ChatGPT plan, then try one plain question, one tool and one search, and time the first word

## tools
The tools, memory, schedule and tool-server (MCP) parts are written, and they load and run together with the rest of the app on Linux. Nothing here has run on real Windows yet. The Windows helper only had its script parsed, its C# compiled, and a few harmless requests answered in PowerShell 7 on Linux.

All 22 of my tests passed. A full "npm test" also passed. "npm start" on my own port built the page and started the server.

My own files type-check. The last whole-repo type check showed one error, a missing brace in tests/windows/screen-live.ts. That file is not mine and looked half-edited by another agent.

I also tried search, page reading, weather, news, prices, currency and a public calendar link against the real internet.

### Works, and how it was checked
- Web search without a key: a live search through Exa returned results in about 1 second. DuckDuckGo is a fallback, but only its parser is tested, on a sample page.
- Page reading in a killable worker thread: tested live on BBC, Wikipedia, GitHub, example.com and a PDF. Tests cover Word and Excel files, stopping a slow page, and refusing private, local and disguised addresses.
- Weather, news, share and crypto prices, currency, world time and calculator: all but the calculator ran live, and the calculator and feed parser have tests.
- Calendar by ICS link: read a real public Google holiday calendar. Tests cover repeats, moved dates, cancelled events, time zones and all-day events. It is read-only.
- Morning briefing: ran live with real weather, calendar and news.
- Files: tests cover allowed folders only, refusing secrets and links that lead outside, write, edit and move with undo, refusing if the file changed after the owner's OK, and always asking before the bin. Bin and restore were tested on Linux only.
- Shell command tool: always asks, even in auto mode or with a grant. It shows the whole command and hides keys from the command's environment, and the kill switch ends child processes (tested on Linux).
- Notes, find_tools and stored long results: tested. System stats ran for real on Linux.
- Timers, reminders, routines and watchers: tests cover restart, three days asleep, missed runs, clock changes, two copies running at once, giving up after ten failures and the kill switch. In the running app a timer rang and a file watcher fired. Routines that use the model stay off until background use is on; that test used a fake brain.
- Memory: only the owner's own words can be saved. Tests cover text search including Chinese, correcting, forgetting with no text left in the memory database file, restore, undo, pause, and view, edit and delete through the page's routes. Outside text makes saving ask first. 10,000 memories stayed fast.
- Home Assistant: tested only against a small fake server. Lights run at once; locks and garage doors ask.
- MCP client: tested only against a small fake stdio server. It asks before the first start, ignores the server's own safety hints, and turns changed tools off until the owner accepts them.

### Not tested
- Everything Windows-only: volume, media, clipboard, notifications, opening and closing apps, settings pages, brightness, lock, sleep and restart, Recycle Bin and restore, folder lookup, PowerShell 5.1 commands. tests/windows/tools-smoke.mjs covers most of these, but not lock, sleep or restart, and it has only been seen to skip itself on Linux.
- Live DuckDuckGo search, search with a Brave key, and search through the model provider (the last was added late and has no test).
- A real Home Assistant, a real MCP server, and MCP servers reached by web address.
- Optional model-based memory learning, and nudges (off by default).
- The late change that hides my volume and media tools when the screen part's own versions work. That only happens on Windows.
- PowerPoint reading has no test. Real sleep and wake of a laptop was only simulated with a test clock.

### Missing
- No mail tool, and no adding events to a calendar.
- Nothing runs while the laptop sleeps or Jarvis is closed; it catches up afterwards. It does not start at Windows sign-in.
- Forgetting a memory does not remove its preview text from the approval and activity log, or from backups.
- "Every 2 days at a set time" is refused.
- The page reader does not run page scripts, so script-only pages give little text.
- Weather, news and prices use free public services that can limit or refuse requests. Open-Meteo refused this shared address earlier, then worked; met.no is the fallback.

### Needs from the other parts
- Main session: add "node tests/windows/tools-smoke.mjs" to .github/workflows/windows-app.yml, and add server/tools/** to its paths. It is not in the workflow now, so no Windows run covers my part.
- Main session: list ical.js (MPL-2.0) and unpdf (MIT) in the third-party notices; I found no notices file. Remove server/tools/PAGE-ROUTES.md and similar temporary notes if they are still there.
- Owner of the screen part: tests/windows/screen-live.ts had a missing closing brace at line 53 at my last type check.
- FASTLANE: a comment in its grammar.ts says timers are supported, but I found no call to a timer tool in its code. The tool names are set_timer and remind.
- UI: check that the page shows the reminder, nudge and card events, has settings for calendars, Home Assistant, the search key and tool servers, and offers Undo. I did not check the page.
- VOICE: do not also speak the reminder event, because schedule already calls voice for reminders.

## swarm
Missions (server/swarm) and the skill forge (server/skills) are built, type-check and run inside the full app. 24 of my tests pass on Linux. A 25th, a mission through the real brain, fails because of a bug in server/providers/net.ts, which BRAIN owns. That bug can crash the whole app; the fix is one line and is listed under needsFromOthers.

**How a mission works**
- A lead plans 3 to 6 look-only scouts that work side by side.
- Code, not the model, checks that each quote really is on its page.
- A writer uses only confirmed facts, and a checker reviews the text, with one rewrite at most.
- The saved report lists its sources and what is "not confirmed".
- If the owner asked for an action, one agent does it. Its tools are fixed in the plan before any outside text is read, and every action passes the gate.

**The skill sandbox works without extra installs.** Self-made code runs in QuickJS (WebAssembly, already a dependency) inside a separate Node process with an empty environment, Node's permission mode and a hard kill. So program skills are included, along with text guides and fixed tool steps.

**Choices I made**
- After a crash or restart, a mission waits for the owner to press Continue, unless background use is on. An action cut off halfway is never repeated by itself; the owner chooses skip or again.
- Web scouts get no tools that read private data. Laptop scouts get no tools that send data out.
- Two missions can run at once. A model on the laptop itself gets one request at a time.
- I added a daily limit setting, missionTokensPerDay (default 900,000). Cached input counts as one tenth.

### Works, and how it was checked
- Mission from start to report: 3 scouts at the same time, live steps naming the real page, report with numbered sources, outside-text and private labels passed up to the report and to any chat that reads it (small test brain, fake model over real HTTP)
- Quote checking: an invented quote, a made-up address and an unknown source number were all caught or removed; outside pictures, links and HTML are removed from reports
- Stop one agent, stop all and the kill switch: the open HTTP requests were really cut, in under 500 ms, and no new ones started
- Budgets: tokens are reserved before each call; token, time and daily limits are enforced. When tokens or time run out, the checked facts are still delivered and marked 'not complete'
- Crash safety: the process was killed (SIGKILL) while writing and during an action. Finished steps were not repeated, spent tokens and labels were kept, and the unsure action waited for the owner
- Usage limit (429): the mission pauses, and Continue does not redo finished scouts
- Action step: it asked for approval even in auto mode, because outside text was in use
- Skill sandbox on Linux: imports, network, process access, endless loops, a memory bomb, huge output and tools that were not declared were all blocked. The outer Node process also blocked file, program and worker access
- Skill forge: Jarvis writes a skill, tests it with the network off, mends it, and shows the exact code in the approval question. The page can switch on only the exact version that was looked at, and a changed byte switches the skill off
- Tool calls inside a skill still go through the gate, one by one
- Full app start with all parts loaded: missions and skills report ok, and with no model connected a mission fails with a plain message

### Not tested
- Any real model, the ChatGPT plan, or real web pages: every model answer came from the fake server, and the pages were fixed test texts. Research quality and the prompts are unproven
- Anything on Windows. The same tests run there with 'npm test swarm skills'. The point to watch is the sandbox's Node permission flags with Windows paths. If they fail, program skills fail closed and the Status page says so
- Missions through the real brain, providers and loop: all 3 of those tests pass only with a temporary outside patch for the bug in server/providers/net.ts. Without it, the mission test fails
- The owner's page showing missions and skills; I tested only the routes and events
- Missions started by a schedule

### Missing
- The owner cannot edit the plan before the scouts start
- Checkpoints and drift checks for very long missions
- Automatic offers to save a skill after good work, and archiving of unused skills
- The mission clock keeps running while an approval waits. If time runs out, the written report is still delivered
- In tests, a skill's tool answers are written by the model itself, so passing tests do not prove that the real tool answers look the same. The approval text says that recorded answers were used
- Fixed-step skills are checked for valid arguments but not run before approval

### Needs from the other parts
- BRAIN, urgent: in server/providers/net.ts, a run that finishes just after its answer aborts a socket that has no error listener. That raises an uncaught AbortError, which would stop the whole app. Fix: in Origin.request, add req.on('socket', (s) => { ... }) that puts s.on('error', () => {}) on each socket once (use a WeakSet). A temporary patch doing exactly this made all 3 tests in tests/swarm/with-brain.test.ts pass
- TOOLS: when I last looked, the tools part did not load in the full app, because server/tools/module.ts registers POST /api/tools/recheck, which server/core/routes.ts already has. Remove it from the tools part
- TOOLS: keep the name read_page with a url argument; the checker uses it to open pages
- UI: show a Continue button when a mission is 'needs-owner' (POST /api/missions/:id/resume). When mission.unsure is set, ask 'skip' or 'again' and send that
- UI: use name + version as the key for skills, show body, warnings and tests before switching one on, and send its sha
- UI: mission.answer is Markdown; render it without raw HTML
- VOICE: tests/voice/loop.e2e.ts line 37 has a type error (kind 'change' does not exist). It was the only type error in the project at my last check
- Main session: run 'npm test swarm skills' on the Windows machine in GitHub Actions, and list quickjs-emscripten (MIT) in THIRD_PARTY_NOTICES.md

## voice
Hands-free voice works end to end in the real app on Linux, in real Chromium with WAV files as the microphone. It has never run on Windows, with a real microphone, or with a real person's voice.

How it works:
- The page runs speech detection, "Hey Jarvis" and end-of-turn. The two bigger page models run in workers, so the page stays smooth.
- Speech-to-text (Moonshine) and text-to-speech (Piper or Kokoro) run in a separate process on the laptop. If that process crashes, it restarts by itself.
- Spoken words go to the brain the same way as typed ones, and the answer is spoken sentence by sentence.

First sound came about 0.29 s after a pause was noticed, with the light voice and a stand-in brain that waits 0.2 s. The full voice took about 0.9 s. Add 0.42 s of silence before a pause is noticed, and a real model's own delay.

Choices I made:
- The light voice (about 125 MB) downloads first so Jarvis can talk soon. The better voice (about 500 MB) follows in the background and is used only if the laptop is fast enough.
- The spoken-yes rule is stricter than the gate. It is off by default and works only for small actions. It never works for sending, buying, deleting, passwords, commands or unclear clicks, or while Jarvis is speaking.
- Words not meant for Jarvis are never shown, stored or sent to an online audio service.
- The kill switch silences Jarvis but does not end the speech process, because that process takes no actions.

Added one dependency, phonemizer 1.2.1, because both voices need it to turn text into sounds. It contains eSpeak NG, believed to be GPL-3.0. That is fine for private use; check it before sharing the app.

### Works, and how it was checked
- Whole loop with the light voice (tests/voice/loop.e2e.ts, stand-in brain): small talk ignored, wake word, transcript, reply in pieces, speech over a reply pauses it in about 0.15 s, interruption cancels it, the next question is answered, no page errors
- The same loop passed with the full voice (Kokoro and Moonshine base)
- Partial words reach the fast lane only once they are meant for Jarvis (stand-in fast lane)
- The microphone button in the real interface with all real server parts: the spoken question reached the chat, and Jarvis spoke the real answer 'No model is connected yet' because nobody is signed in
- Spoken yes through the real gate (tests/voice/approve.e2e.ts): it runs a small action when the owner allowed it; by default Jarvis says 'That one needs a click' and the question stays open
- Echo test in a virtual room (Linux, PulseAudio, 60% leak): with echo cancelling a full reply played without interrupting itself, and speech over the reply stopped it. In that run 'stop talking' was heard as 'top talking', so it counted as a new request; that mishearing is now treated as a stop word
- Downloads: real files from GitHub and Hugging Face, stopped at 45% and continued in a new process; cut connections and damaged files are covered in a test
- Speech process killed on purpose: it restarted and spoke again
- Automatic choice of voice: measured this machine (0.76 s of work per second of speech) and kept the light voice
- Mute released the microphone and unmute worked again; opening voice in a second tab takes it over
- Online OpenAI-style audio code against a small local test server; keys never come back and never move to another address
- Real microphone and speech levels (32 bands and loudness) and captions for the animated core
- 15 fast voice tests pass, the voice browser tests pass in 45 s, and the voice files type-check

### Not tested
- Windows: nothing has run there yet; tests/windows/voice-smoke.mjs is ready and passes on Linux
- Real people, accents, room noise, TV, real microphones and speakers; the false wake rate at home is unknown
- Nobody has listened to the default 'jarvis' voice blend
- Without echo cancelling, Jarvis once took its own voice as a command. I fixed this and it passes a unit test, but I did not repeat the room test
- OpenAI or any other real online audio service
- The switch from the light to the full voice while running, on a machine fast enough for it
- Unplugging the microphone during use, reconnecting after a lost connection, and changing the microphone in settings (written, not tested)
- Parakeet v3 'best hearing' inside this app
- Spoken reminders, nudges and finished-work messages from the real parts
- The VoiceMore settings block: it type-checks but was never shown on a page
- Voice in dev mode (npm run dev)

### Missing
- Speech recognition is English only unless Parakeet is chosen; both voices speak British English
- No use of the browser's built-in voices as a last fallback; the light voice is the smallest setup
- The tab must stay open, and browsers need one click before the microphone starts
- The first start after a click takes a few seconds; words said during loading can be cut off
- The hearing choice and the online audio service have no place in Settings until VoiceMore is added
- Licence notices for the voice models and packages are not in THIRD_PARTY_NOTICES.md yet

### Needs from the other parts
- UI: show <VoiceMore settings={s} /> from web/src/voice/more.tsx inside the Voice settings
- UI: use needMb > 0 from GET /api/voice for 'files are missing'. The present check (any voice not ready) shows that note forever on a laptop that stays with the light voice
- Main session: add 'node tests/windows/voice-smoke.mjs' to the Windows workflow (downloads about 125 MB; the folder can be cached with JARVIS_MODELS)
- Main session: commit the phonemizer change in package.json and package-lock.json, and delete server/voice/PAGE-ROUTES.md
- Main session: put these in THIRD_PARTY_NOTICES.md: LiveKit wakeword (Apache-2.0, keep its NOTICE), Smart Turn and pipecat (BSD-2), Silero VAD (MIT), vad-web (ISC), Moonshine (MIT), Kokoro, kokoro.js and misaki (Apache-2.0), Piper cori (public-domain recordings), Parakeet (CC-BY-4.0, credit NVIDIA), sherpa-onnx (Apache-2.0), onnxruntime-web (MIT), phonemizer with eSpeak NG (GPL-3.0, to be checked)
- BRAIN and SCREEN: keep sending turn.start, turn.text, turn.end and lane events; for lane, the text must be exactly what was sent, because voice matches on it
- TOOLS and SWARM: voice already speaks 'reminder' events and 'spoken' nudges; call services.voice.say() for anything else. The same text within 15 s is said once
- Tests: the speech models are in /tmp/claude-0/s/764899734250/scratchpad/voice-models. Set JARVIS_MODELS to it for 'npm run test:e2e tests/voice', otherwise those tests are skipped
- SCREEN: tests/windows/screen-live.ts had a syntax error at line 53 when I last ran the full typecheck
- Owner: listen to the voices in Settings, try it in the real room, and use headphones if Jarvis interrupts itself

## screen
The SCREEN part is built and connected to the app: the native Windows helper with a separate watcher process, the desktop and browser lanes, the review rules in front of the one gate, the instant commands, recipes, streamed plans and learned shortcuts. Everything type-checks and all SCREEN tests pass here. NOTHING HAS RUN ON REAL WINDOWS YET. The helper and full stack ran only under Wine on Linux, the rest ran against a pretend desk, and plans used scripted model lines instead of a real model. The first job is to run the two scripts in tests/windows on a real Windows laptop.

Helper choice: a prebuilt 0.86 MB Rust exe is kept in native/bin with its source, and its SHA-256 is checked before each start, so the owner compiles nothing. It is unsigned, so Windows Smart App Control or antivirus may block it. In that case Jarvis reports screen control as unavailable.

Fixed while testing:
- Saving a learned shortcut hand-cleared the "outside text" label before asking the gate. It now passes the labels the plan was really made with, and learns nothing if the gate would ask.
- Recipe addresses written by the model were reported to the gate as the owner's. They are now reported as the model's.
- Owner input between two steps was missed. It now pauses control too.
- Shutdown did not wait for Jarvis's browser window to close. It now does.

### Works, and how it was checked
- Real helper under Wine, NOT Windows (tests/windows/hands-selftest.ts): 36 checks ok on the last run. They cover reading a window, clicks, typing, scrolling, screen pictures with changed areas, refusal without approval, pausing on other input, Esc twice, and refusing to act after the watcher dies.
- Whole stack under Wine with the real server, gate, helper and practice window (tests/windows/screen-live.ts): 10 checks ok, 3 skipped, two runs in a row. 'click Send' asks, no = not pressed, yes = pressed once. Password typing is refused, owner mouse movement pauses then continues, and Esc twice stops.
- Speed in those two Wine runs, measured inside Jarvis: scroll command 17-26 ms, typing into a named field 244-386 ms, approved click 245-389 ms including the question. These are not Windows numbers.
- Browser lane in real headless Chromium with an attack page (tests/screen/browser.e2e.ts, 8 checks, passed 3 times in a row): 18 trap clicks all asked and did no harm. Also covered: a button that swaps under the pointer, Enter and shortcuts, password and card-code fields, an unapproved form POST blocked at the network, a yes used once and only for what was shown, and secret values never in what the model sees.
- Review rules and control through the real gate on a pretend desk (tests/screen): content or target changed after a yes is refused, nothing moves while a question is open, no watcher means no control, Jarvis's own page and password, security and terminal programs are off limits, and an owner-trusted button can be taken back.
- Instant commands in English and Hinglish with no model call, tested on a pretend desk: open, switch, close, volume, media, scroll, click by name, type, searches, directions, settings pages, files, messages. Unusual, negative or harmful sentences are passed on. Two people with one name leads to a question.
- Plans run line by line while the model is still writing, replan after something unexpected with screen text marked as data, and prepare on partial speech without touching anything. Tested with scripted model lines only.
- Learned shortcuts replay without the model, accept new words, are ignored if the saved row was changed, and are not learned from plans that saw the screen.
- The full app with all modules starts on Linux and honestly reports screen control as unavailable there. The three GET routes (/api/screen, /api/screen/controls, /api/macros) answer. npm run typecheck is clean.

### Not tested
- Anything on real Windows, including the first start of the unsigned exe with Smart App Control, SmartScreen or antivirus.
- In the helper: UI Automation press and fill, UI Automation change events, Desktop Duplication capture, high DPI, several monitors, the Start menu app list, real volume and media, administrator windows, and a real mouse or touchpad.
- Filled-in field text inside the approval question for desktop programs: the Wine practice window exposes no field values. screen-live.ts checks this on Windows.
- Calculator, volume and the Edge/Chrome part of screen-live.ts: written, but skipped here because they need Windows.
- Real Gmail, WhatsApp Web, Google Calendar and YouTube pages. The final Send or Save step looks for exact text and an English 'Send' or 'Save' button. If the page looks different, for example showing a contact name instead of the address, Jarvis says it did not send.
- Real model quality and speed for plans: only scripted lines were used. The shared fake model server was not used for this part.
- Jarvis's browser lane with installed Chrome or Edge and a visible window (tested only with headless Chromium).
- If the helper hangs, the watcher took about 2.5 s to end it under Wine. The time on Windows is unknown.

### Missing
- Turning Bluetooth, Wi-Fi, night light or dark mode on and off, and changing brightness, are left out. Jarvis can open the settings page for Bluetooth, Wi-Fi, display (brightness) and night light.
- YouTube 'play' opens the search results; it does not start the first video.
- Opening folders by name ('open my downloads') and an instant screenshot command are not in the instant commands.
- If a desktop program does not expose a field's text to Windows, the approval question cannot show that text, and it does not say so.
- The page has no controls yet for trusted buttons, learned shortcuts or step times. Only the server routes exist.
- Screen control works on Windows only, by design. The helper exe is not code-signed.

### Needs from the other parts
- Main session: run these on a real Windows laptop from the repo root, hands off the mouse, before calling screen control working: node --import tsx tests/windows/hands-selftest.ts and node --import tsx tests/windows/screen-live.ts. Also add both to the Windows CI workflow. Calculator needs English Windows.
- Main session: commit native/bin (two exe files and SHA256SUMS) and make sure git does not change their bytes. After any change in native/windows-hands, run node native/build.mjs again, or the checksum or behaviour will not match the source.
- Main session: add third-party notices for the Rust crates windows, windows-core, serde_json and jpeg-encoder.
- Main session: server/screen/PAGE-ROUTES.md can be deleted. The routes are implemented and listed in shared/part-api.ts.
- UI: handle the new fast-lane value 'plan' (added in shared/screen.ts), and add views for GET /api/screen/controls, POST /api/screen/trust, POST /api/screen/distrust, GET /api/macros and DELETE /api/macros/:name.
- UI: keep the page title starting with 'Jarvis' (such as 'Jarvis' or 'Jarvis - ...'). In the desktop lane this helps recognise our own page so that Jarvis never operates it.
- VOICE: call fastlane.preview(text) on partial speech, so plans are prepared early and a spoken 'stop' works at once.
- BRAIN: call fastlane.tryHandle before the normal chat turn, and continue with chat when handled is false.
- MEMORY: messages by name work only if memory.recall returns a text holding the person's name with exactly one phone number or email.

