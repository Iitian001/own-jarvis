# Jarvis

A personal AI assistant for one person's Windows laptop: chat, voice, memory, reminders, a team of agents, and fast control of the screen. It runs on your own ChatGPT subscription, and you can add other AI providers by address and key.

**Status: all planned parts are built.** What was really tested, what only ran with a practice AI, and what to try on your laptop is in `docs/TESTED.md`.

## Install on Windows
1. Install [Git](https://git-scm.com/download/win) and [Node.js 24 LTS](https://nodejs.org). Then open a **new** Command Prompt (`cmd`; PowerShell may block `npm`).
2. Run:
   ```
   git clone https://github.com/Iitian001/own-jarvis
   cd own-jarvis
   npm install
   npm start
   ```
   Git opens your browser once to sign in to GitHub, because this repository is private.
3. Your browser opens Jarvis. Follow the setup, then choose **Sign in with ChatGPT**. You type your password only on OpenAI's page.

Stop it with `Ctrl+C`. Your data is in `%LOCALAPPDATA%\Jarvis`, not in this folder. Voice downloads about 125 MB the first time you switch it on.

## Good to know
- Sending, paying, deleting, passwords and commands always ask you first. Start with small things until you trust it.
- Move the mouse to pause Jarvis. Press Esc twice to stop it.
- **Update:** `git pull`, `npm install`, `npm start`.
- **Jarvis can improve its own code** (page Improve). It asks once, tests the change and restarts. Go back on that page, or with `npm start -- --previous` or `npm start -- --original` if the page does not open.
- **Email** works with an app password for Gmail, Yahoo, iCloud and some Zoho accounts. Paste it only in Settings, Mail. Outlook does not work yet.
- Windows may block `native/bin/jarvis-hands.exe`, because it is not signed. Screen control of other apps is then unavailable.
- Something does not work? `npm run doctor` says in plain words what works on this laptop and what does not. It prints nothing private.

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
| `node tests/windows/tools-smoke.mjs` | Volume, clipboard, apps and other laptop tools |
| `node tests/windows/voice-smoke.mjs` | Voice (downloads about 125 MB) |

## Where things are
`server/` the program, `web/` the page, `shared/` what both agree on, `native/` the Windows helper and its source, `tests/`, `docs/`. `prototypes/` holds old experiments; the app does not use them.
