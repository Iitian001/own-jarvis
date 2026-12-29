# Architecture

One Node process, one SQLite file, one page. `npm start` builds the page if it changed, starts `server/main.ts` through `tsx`, and opens it with a one-time link: on Windows in the window of `jarvis.exe`, elsewhere in the browser. TypeScript everywhere; imports use the `.ts` ending. No build step for the server.

```
Page (web/)  --- HTTP /api/* + WebSocket /ws --->  server/core  (session, gate, runs, log, bus)
                                                               |  loads every server/*/module.ts
   brain  auth  providers | tools memory schedule mcp | swarm skills | voice | screen fastlane
```

## The Windows program (`native/windows-app`, Rust)
`npm run app` puts `jarvis.exe` and `WebView2Loader.dll` into `<data>/app`, writes `app.json` (where the download and Node are) and makes the Start menu entry. "Start with Windows" is one line in the owner's own part of the registry; no administrator.
| File | What it does |
|---|---|
| `keeper.rs` | Starts `scripts/start.mjs` hidden, writes its output to `logs/app.log` (2 MB, one old file), asks every 15 s whether it answers, starts it again after 1, 2, 5, 15, 30, 60, 120, 300 s |
| `net.rs` | Asks for the sign-in link. First Windows must say that the port belongs to the process named in `run.json` |
| `web.rs` | The page in WebView2. Only our own address; links go to the normal browser; microphone and camera yes for that page, everything else no |
| `ui.rs` | Window, icon and menu next to the clock, Ctrl+Alt+J, sleep and shutdown |
| `setup.rs`, `conf.rs`, `main.rs` | Start entries, settings (`app/settings.json`), one copy per data folder |

The page knows it is in the program by `web/src/lib/app.ts` and can say two things to it: "sign me in again" and "show this message".

## Who owns what
| Part | Folders | WS messages it handles | Tables | Services |
|---|---|---|---|---|
| CORE (done) | `server/core`, `server/main.ts`, `shared/`, `scripts/`, `tests/core`, `tests/fake-model`, `tests/helpers.ts` | `hello`, `approval.answer`, `stop.all`, `kill`, `kill.release`, `mode.set` | kv, settings, secrets, auth_sessions, runs, tool_calls, approvals, grants, audit, artifacts, usage | |
| Approval key | `native/windows-hands` (`approve.rs`, `keys.rs`), `native/windows-app` (`real.rs`), `server/core/approval-keys.ts` | helper event `answer` with `via: hardware-key` and the question's id and digest | | |
| BRAIN | `server/brain`, `server/auth`, `server/providers` | `chat.send`, `chat.stop` | conversations, messages, msg_fts, native_items, summaries, providers; writes usage | `brain`, `auth`, `providers` |
| TOOLS | `server/tools`, `server/memory`, `server/contacts`, `server/schedule`, `server/mcp` | | memories, mem_fts, memory_tombstones, contacts, jobs, fires, nudges, mcp_servers, mcp_tools | `memory`, `contacts`, `schedule` |
| SWARM | `server/swarm`, `server/skills` | `mission.start`, `mission.stop` | missions, agents, steps, skills. Ready-made guides are files in `skills/packs`, read by `server/skills/packs.ts` | `swarm`, `skills` |
| WORKSHOP | `server/workshop`, `native/windows-box` | | projects | `workshop` |
| VOICE | `web/src/voice`, `server/voice` | `voice.control`, binary `mic` | speech_log | `voice` |
| SCREEN | `server/screen`, `server/fastlane`, `server/office`, `native/`, `tests/windows` | `screen.control` | trusted_controls, macros, screen_timings | `screen`, `fastlane` |
| ROUTINES | `server/protocols`, `web/src/views/protocols`, `web/src/parts/doing.tsx` | | protocols, protocol_runs | `protocols` |
| POSTER | `server/poster`, `tests/poster` | | none, posters go to Pictures/Jarvis Posters, pictures of its own (`paint_picture`) to Pictures/Jarvis | `poster` |
| VIDEO | `server/video`, `tests/video`, `docs/VIDEO.md` | | none, videos go to Videos/Jarvis | `video` |
| CAMERA | `server/camera`, `web/src/lib/eyes.ts`, `web/src/lib/hands*.ts`, `shared/signs.ts` | `camera.is`, `camera.made` | none, the last picture stays in memory for ten minutes | `camera` |
| MAIL | `server/mail`, `web/src/views/settings/mail.tsx` | | mail_accounts, mail_out | `mail` |
| IMPROVE | `server/improve`, `web/src/views/improve`, `scripts/start.mjs`, `scripts/changeable.mjs` | | none, it keeps files in `<data>/versions` | `improve` |
| JOURNAL | `server/journal`, `web/src/views/journal`, `scripts/report.mjs` | | `journal`, `journal_days` (in `server/core/schema.ts`) | `journal` |
| MEDIA | `server/media`, `tests/media` | | none, files go to Pictures/Jarvis and Videos/Jarvis | `media` |
| UI | everything else in `web/` | | | |

Put your tests in `tests/<your part>/`. Edit only your folders. `shared/` changes: small and additive, never rename.

## Jarvis changes its own code (`server/improve`)
An idea becomes a change on a separate copy, the owner sees it and says yes once, all tests run in the copy, then the starter opens the new version from `<data>/versions`. If it does not start, the starter goes back by itself. `npm start -- --previous` and `npm start -- --original` go back by hand.
Every file that is not listed in `scripts/changeable.mjs` is protected. A changed page may differ only in what it shows (`server/improve/page.ts`): buttons, inputs, requests and automatic actions stay word for word the same. After the yes, the new code runs with the owner's normal Windows rights; there is no closed box around it.

## Ports and data folders for parallel work
The owner's app uses 47800. Always set `JARVIS_DATA` to your own folder and `JARVIS_PORT` to your own range:
CORE 47800-47819, BRAIN 47820-47839, TOOLS 47840-47859, SWARM 47860-47879, VOICE 47880-47899, SCREEN 47900-47919, UI 47920-47939. Tests use port 0 (any free port).
Other env: `JARVIS_NO_BROWSER=1` (opens neither the program nor a browser), `JARVIS_WEB_DIST` (your own page build folder), `JARVIS_MODELS`, `JARVIS_KEYSTORE=file`.

## A part
```ts
// server/<folder>/module.ts     found and loaded by itself
import { defineModule } from '../core/module.ts';
export default defineModule({
  id: 'memory',
  migrations: [{ id: 'memory-1', sql: 'create table ...' }],     // only for tables not in core/schema.ts
  register(ctx) { /* tools, routes, messages, ctx.services.provide(...). Quick. */ },
  start(ctx) { /* everything is registered, server is listening. Slow work here. */ },
});
```
- One failing part shows as "broken" on the Status page; the rest keep running.
- Call others only through `ctx.services.get('memory')` or `tryGet` (types in `shared/services.ts`), and not inside `register`.
- Clean up with `ctx.onStop(fn)`. Give child processes to `ctx.safety.track(child)` so the kill switch ends them.
- Report your state with `ctx.health.set({ part, label, status, detail, fix })`. Say plainly what is missing.
- Keys: `ctx.secrets.set('provider:x', key, 'https://origin')`. Read with the same binding. Never send one to the page, a log or a model.

## A tool
```ts
ctx.tools.register(defineTool({
  name: 'trash_file', title: 'Move to the bin?', description: 'For the model.',
  input: z.object({ paths: z.array(z.string()).min(1) }),
  risk: (a) => (a.paths.length > 20 ? 3 : 2), kind: 'delete', reversible: true,
  flow: {},                                    // readsPrivate, returnsUntrusted, egress, persists: be honest
  target: (a) => ({ url: a.url }),             // where data goes; default is args.url when flow.egress is set
  bind: (a) => fingerprint(a),                 // optional: read again after the OK, a change refuses
  preview: (a) => a.paths.join('\n'),          // complete and exact; written by code
  run: async (a, c) => { c.report('Moving'); c.undoable({ ... }); return 'Done.'; },
  undo: async (data) => { ... },
}));
```
`c.signal` must stop your work. `c.mark({ private: true, sites: [host] })` when you find out while running that the content is private (a signed-in page). Return text, JSON, or `output([...blocks])` for pictures. Text over 24,000 characters becomes an artifact by itself; TOOLS provides `read_artifact`.

## The one gate (`server/core/gate.ts`)
Every action goes `run.exec(call)` -> `gate.execute(action, ctx, fn)`. Screen control calls `ctx.gate.execute` for each step and passes `recheck`. There is no other path; never call a tool's `run` yourself.

`decide()` in order:
1. Kill switch on, risk 4, missing or unknown risk or kind: **refuse**. Mode `locked`: refuse anything above risk 0.
2. Risk 3, or kind `send`, `buy`, `delete`, `secret`, `shell`, `unclear`: **ask**, in every mode. No grant changes this. Use `unclear` whenever code cannot show that an action is harmless.
3. Private data in context: a new address, an unknown destination, or another site than the data came from: **ask**.
4. Outside text in context: risk 2, saving something lasting, or sending to an address nobody mentioned: **ask**.
5. Risk 0 and 1: **run**. Risk 2: runs with a grant, or in `auto` when reversible; otherwise asks.

**Fewer questions (setting `asks.few`, on by default; the owner decided it on 27 Dec).** Only for work the owner's own message started (origin `owner` or `voice`):
- What can be taken back runs at once: risk 2 of kind `write` or `local` (not `external`: a switch in the house can start anything), and risk 3 of kind `write` when the tool says `free` (sorting Downloads). Changing the owner's own program folder (Workshop) still shows every line and asks. Not when outside text is in use.
- An `unclear` step runs at once when code marked it `free`: our own code built it from the owner's own sentence, and it does not delete, overwrite, send, pay or run a command. `review.ts` marks its verdicts (`keeps`, `KEY_FREE`), other parts set `free: true` on the `GateAction`. Never set it from anything a model or a page wrote.
- When a model picked the button (`freely` in `review.ts`): free only in a program that edits documents on this computer (`LOCAL`: Notepad, WordPad, Word, Excel, PowerPoint, Paint). In every other program and on every web page only if the owner said its name, or ordered that one press in other words and the picker found the button (`picked`, not in a browser). A list of dangerous words is never complete: on 27 Dec, 116 of 156 risky labels ("Destroy", "Top up", "Request a ride") got through in desktop programs.
- Still asking, whatever is marked: `delete`, `send`, `buy`, `secret`, `shell`, risk 3, buttons without a name or with words like OK, Yes, Replace, Empty, clicks at a point of a picture, sending a form, closing Word or Excel with work in it, writing over a cell.

An OK is tied to SHA-256 of tool + exact arguments + binding, is used up in one database update before running, ends after 10 minutes, and rules are checked again after it. While `ctx.gate.pending > 0`, screen control must not act. Answering, modes, grants, settings and releasing the kill switch exist only in `core/routes.ts`, for the paired page; `ctx` does not offer them. Text from any model, page or message can never approve.

## Excel, Word and PowerPoint the direct way (`server/office`)
One request to the running Office instead of keys and clicks. The order of a sentence comes from the same grammar (`sheets.ts`, `works.ts`, `slides.ts`, and `server/office/orders.ts` for what only this way can do). `Job.ownerActions` in `plan.ts` asks `OfficeHand.direct()` first; its answer 0 means: the keys do it.

- **What travels:** `{app, hwnd, ops: [{op, ...}]}`, one JSON line to a second, own process of `server/tools/os/host.ps1 -Office`. `ops.ts` holds the closed list of names. Values are numbers, texts and words of our own lists; never a formula, a member of Office's object model or a script. The script checks each value again. The helper's general `com` verb stays shut.
- **Which Office:** only a running one, and only when its window is the window the order is about. It never starts one.
- **Files:** `orders.ts` words to orders; `sheet.ts`, `paper.ts`, `deck.ts` orders and facts to operations (pure, tested without Office); `hand.ts` gate, questions, undo, what is said; `link.ts` the process.
- **Gate:** one `GateAction` per order, kind `unclear`, risk 2, `free`, because each operation can be taken back. Never free, always asked: writing over full cells, replacing a file, taking back something that broke off half way (kind `delete`), a word that stands in several places. Saving under a new name is kind `write`, risk 1. Reading passes no gate.
- **Undo:** changes from outside usually empty Excel's own undo list. So the script keeps what stood there (formulas, looks, widths, the order of the rows) and compares before it puts it back: when the owner changed those cells since, it says no. Word has one entry per order in its own list, so one Ctrl+Z is enough.
- **Read back:** every operation looks at what it did before it answers. Not as it should be: taken back at once, and said.
- **Broken off in the middle** (a cell is being edited, a window opens): the owner hears what is done, what is not, and why. The keys do not go on from there. "Undo that" covers what is done, also half of a step.
- **By keys instead:** Office does not answer, is another window's, is busy before anything was touched, thinks longer than 1.2 s about what is there (6 s for what only this way can do, and once this way was chosen), the place to save has another form than a drive with folders, or the program is not Microsoft's.
- **Several orders in one sentence:** all of them or none. A name never swallows the next order (`NEXT` in `orders.ts`), and a column that is not there is said before anything is done.
- **Slides:** a show begins at the first slide that is not hidden, whatever range the deck keeps for itself, and that range stays as it was. A colour ("make the slides green", "make it look good" is blue) changes the colours of the theme, puts a narrow bar on the pattern slide and gives the title slide a ground of its own; all three go back with "undo that".
- **Stand-in:** on the Linux stage `tests/stage/office-uno.py` speaks the same words to LibreOffice. It proves everything above the program, never how Microsoft's programs answer. `tests/office/host.test.ts` runs the real script in PowerShell 7 against a pretend Office. `tests/windows/office-live.ts` is the proof on the laptop; until it ran there, nothing here is proven with a real Office.

## Runs
```ts
const run = ctx.runs.create({ origin: 'owner', conversationId, ownerText, parent, tools, signal, maxToolCalls, maxMs });
run.toolDefs(); await run.exec({ callId, name, input }); run.labels; run.stop(); run.finish('done');
```
One run per chat turn, agent, job or fast command. Call ids must be unique across the app. Reads (risk 0 + `parallel`) run together; everything else waits its turn, so labels from earlier reads count. Child runs get at most the parent's tools and labels, and pass their labels up on `finish`. Origins `schedule`, `watcher`, `proactive` throw until the owner turns background use on. `ownerText` must hold only words the owner typed or said: addresses in it count as allowed. When you put stored private or outside text in a prompt yourself, `run.mark(...)` it.

## Chat turn (BRAIN)
`chat.send` -> save message (origin `owner`; pasted text is `untrusted` and marks the run) -> `protocols.tryHandle` (routines and several tasks in one sentence; only the owner's own words) -> if not handled: `fastlane.tryHandle` (first asks improve, overlay, skills, journal, workshop, media, poster and video once each through their `heard()`, then its own rules; a sentence that `skills.near()` knows goes to the model) -> if not handled: run, history + `memory.recall`, stream, `turn.*` events -> `memory.learn`. Voice sends the same `chat.send` with `source: 'voice'`. VOICE listens to `turn.text` and speaks.

## Routes, messages, events
```ts
ctx.http.route('GET /api/memory/:id', { query: z.object({...}) }, (r) => ({ id: r.params.id }));  // JSON out; HANDLED if you wrote r.res yourself
throw new HttpError(404, 'That memory is gone.');
ctx.ws.on('chat.send', (m, conn) => {});              // messages in shared/ws.ts
ctx.ws.onCustom('screen.trust', schemaWithType, fn);  // your own
ctx.ws.onBinary(Channel.mic, (data, tag, conn) => {}); ctx.ws.broadcastBinary(Channel.speech, n, bytes);
ctx.bus.emit({ type: 'notice', level: 'info', text });  // every bus event also reaches the page
```
Routes always need the owner's session, and changes need our own page's Origin. Never add a public route. Never change something on GET.

## A view
```tsx
// web/src/views/<name>/view.tsx     found by itself
export default defineView({ id: 'memory', title: 'Memory', order: 40, Component });   // from lib/define-view.ts
```
`web/src/lib/link.ts`: `link.on('turn.text', fn)`, `link.send({...})`, `api('GET /api/tools')`, `call('GET', '/api/yours')`. Voice: `web/src/voice/index.ts` exports `createVoice(link): VoiceControl` (`shared/voice.ts`); the UI loads it with `loadVoice()`. The page is cross-origin isolated (WASM threads work) and the CSP allows only our own files: no CDN, no inline script, no eval; WASM is allowed.

## Tests
- `npm test [part]`: files `tests/**/*.test.ts` with `node:test`. `npm run test:e2e [part]`: `*.e2e.ts` with a browser. `npm run typecheck` covers everything.
- `tests/helpers.ts`: `testApp([yourModule])` starts a real app on a free port with its own folder; `pairedPage(app)` gives `api()` and `open()`; `autoAnswer(app, true)` plays the owner; `buildPage()` and `browser()` for e2e.
- `tests/fake-model/server.ts`: `const f = await new FakeModel().start(); f.script([{ text: 'Hi' }, { toolCalls: [{ name: 'volume', args: { level: 3 } }] }, { error: { status: 429 } }])`. Speaks Responses (HTTP and WebSocket) and chat-completions at `f.url`; `f.requests` holds what it received. By hand: `npm run fake-model -- 47999`.
- Windows: scripts in `tests/windows/` run from the repo root on GitHub's Windows machine and exit non-zero on failure. `start-smoke.mjs` starts the app as the owner would.

## Dependencies
Exact versions only: `npm install --save-exact <pkg>`, one agent at a time (take the lock you were given), and say why in your report. `.npmrc` turns install scripts off for everyone (without it, better-sqlite3 makes npm look for Python and a compiler), so a package that needs an install script does not fit. Already there: better-sqlite3, ws, zod, croner, chrono-node, the AI SDK (OpenAI, compatible, Anthropic, Google), MCP client, playwright-core, defuddle + linkedom (run in a killable worker), fast-xml-parser, systeminformation, trash, quickjs-emscripten, @napi-rs/keyring, sherpa-onnx-node, React, three, zustand, cmdk, Phosphor icons, fonts, vad-web, LiveKit wakeword, onnxruntime-web. Not there on purpose: screen-control packages (SCREEN chooses).
Workers and child processes that load `.ts` need `execArgv: process.execArgv` (they inherit it by default) because the server runs under `tsx`.
