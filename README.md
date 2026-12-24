# Jarvis

A personal AI assistant for one person's Windows laptop: chat, voice, memory, reminders, a team of agents, and fast control of the screen. It runs on your own ChatGPT subscription, and you can add other AI providers by address and key.

**Status: first complete code, not finished.** All parts are written, but they have not been tested together as one app, and no real AI has answered through it yet. Read "Be careful" below before you use screen control.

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

## Be careful
- **Do not use screen control for payments, messages or anything important yet.** Known safety holes in the Windows helper are still open: see `docs/HANDOFF.md`. You can switch it off under Settings, Screen.
- Moving the mouse should pause Jarvis, and pressing Esc twice should stop it.
- Windows may block `native/bin/jarvis-hands.exe`, because it is not signed. Screen control of other apps is then unavailable.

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
| `node --import tsx tests/windows/hands-attack.ts` | Attacks the Windows helper. Hands off the mouse for about a minute |
| `node --import tsx tests/windows/screen-live.ts` | The whole of screen control |
| `node tests/windows/tools-smoke.mjs` | Volume, clipboard, apps and other laptop tools |
| `node tests/windows/voice-smoke.mjs` | Voice (downloads about 125 MB) |

## Where things are
`server/` the program, `web/` the page, `shared/` what both agree on, `native/` the Windows helper and its source, `tests/`, `docs/`. `prototypes/` holds old experiments; the app does not use them.
