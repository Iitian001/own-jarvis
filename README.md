# Jarvis

A personal AI assistant for one person's Windows laptop: chat, voice, memory, reminders, a team of agents, and fast control of the screen. It runs on your own ChatGPT subscription, and you can add other AI providers by address and key.

**Status: all planned parts are built.** What was really tested, what only ran with a practice AI, and what to try on your laptop is in `docs/TESTED.md`.

## Install on Windows
1. Install [Git](https://git-scm.com/download/win) and [Node.js 24 LTS](https://nodejs.org). Then open a **new** Command Prompt (`cmd`; PowerShell may block `npm`).
2. Run:
   ```
   git clone https://github.com/Iitian001/own-jarvis
   cd own-jarvis
   npm run app
   ```
   The first time this gets the packages (about 200 MB). If the connection breaks off, run `npm run app` again: it goes on where it stopped.
   Git opens your browser once to sign in to GitHub, because this repository is private.
3. Jarvis opens in its own window. Follow the setup, then choose **Sign in with ChatGPT**. You type your password only on OpenAI's page.

Your data is in `%LOCALAPPDATA%\Jarvis`, not in this folder. Voice downloads about 125 MB the first time you switch it on.

## The Jarvis program
- It runs in its own window, not in the browser. Closing the window keeps it running: its icon is next to the clock, maybe behind the small arrow. **Ctrl+Alt+J** opens it from anywhere.
- It starts by itself when you sign in to Windows, and starts its server again after a crash or a hang. Right-click the icon to turn "Start with Windows" off, stop everything, restart or quit.
- **While the laptop sleeps, nothing runs.** "Keep awake while plugged in" in the same menu stops it from falling asleep by itself (off at first). Closing the lid still puts it to sleep.
- `npm run app:remove` takes the program, its Start menu entry and "start with Windows" away again. Your chats stay.
- Links to other websites, and the ChatGPT sign-in, open in your normal browser.
- What went wrong is in `%LOCALAPPDATA%\Jarvis\logs\app.log`. `npm start -- --browser` still runs Jarvis the old way, in a terminal and the browser.

## Good to know
- Your own orders run at once. Deleting, overwriting, sending, paying, passwords and commands always ask you first (Settings, Safety: "Do what I say without asking"). Start with small things until you trust it.
- Move the mouse to pause Jarvis. Press Esc twice to stop it.
- **Update:** `npm run update`. It gets everything first, while Jarvis goes on running, and closes it only for the moment in which the files change places. On a bad network nothing changes and one sentence says what to do; run it again later. By hand: Quit, `git checkout -- package-lock.json` (an older `npm install` can have changed that file, and then git refuses to update), `git pull --ff-only origin main`, `npm run app`.
- **Jarvis can improve its own code** (page Improve). It asks once, tests the change and restarts. Go back on that page, or with `npm start -- --previous` or `npm start -- --original` if the page does not open.
- **Email** works with an app password for Gmail, Yahoo, iCloud and some Zoho accounts. Paste it only in Settings, Mail. Outlook does not work yet.
- Windows may block `jarvis.exe` or `native/bin/jarvis-hands.exe`, because they are not signed. Without the first there is no window (`npm start -- --browser` still works), without the second no control of other apps.
- Something does not work? `npm run doctor` says in plain words what works on this laptop and what does not. It prints nothing private. It looks at voice files, speech engines, start health and the last provider Test. It does not open the microphone. Settings, Status shows the same voice and start health.

## Continue the work with Claude Code
In this folder run `claude`, then say: **Read docs/HANDOFF.md and continue.**

## Checks
| Command | What it does |
|---|---|
| `npm run typecheck` | Checks the code without running it |
| `npm test` | Tests without a browser |
| `npm run test:e2e` | Tests with a browser |
| `node tests/windows/start-smoke.mjs` | Start, key storage, clean stop |
| `node --import tsx tests/windows/hands-selftest.ts` | The Windows helper. Hands off the mouse for about a minute |
| `node --import tsx tests/windows/hands-watch.ts` | The watcher for the mouse and keyboard under heavy load, frozen and ended. Hands off the mouse for about a minute |
| `node --import tsx tests/windows/hands-attack.ts` | Attacks the Windows helper. Hands off the mouse for about a minute |
| `node --import tsx tests/windows/screen-live.ts` | The whole of screen control |
| `node --import tsx tests/windows/app-live.ts` | The Jarvis program: window, crash, hang, quit, start with Windows. Only where it is not set up |
| `node tests/windows/tools-smoke.mjs` | Volume, clipboard, apps and other laptop tools |
| `node tests/windows/voice-smoke.mjs` | Voice (downloads about 125 MB) |
| `npx tsx tests/stage/chain.ts short --models=<voice files> --out=<folder>` | Linux only: speaks a chain of instructions to the real Jarvis, one after the other, in a visible Chromium on real websites, and records it (film, log, pictures). The Windows helper and Notepad are stand-ins, and the voice is a made one. Without a name it lists the chains; own ones: `--say="open youtube / search for lofi / scroll down"`, with `--typed` to write them instead of saying them |

## Where things are
`server/` the program, `web/` the page, `shared/` what both agree on, `native/` the Windows programs and their source, `tests/`, `docs/`. `prototypes/` holds old experiments; the app does not use them.
