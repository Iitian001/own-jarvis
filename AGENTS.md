# Working on Jarvis with an AI assistant

A personal AI assistant for one person ("the owner") on their own Windows computer. TypeScript on Node 22.13 or newer, one local server on 127.0.0.1, a React page, SQLite, three small Rust programs for Windows.

**Read first:** `CONTRIBUTING.md` (how to run and test), `docs/ARCHITECTURE.md` (how it fits together), and `docs/RULES.md` before touching `server/core`, `server/screen`, `server/fastlane`, `server/memory` or `native/`. What is open is in `docs/ROADMAP.md`: change it in the same commit as the work.

## Rules for code
- No mock-ups or stubs in the app. If something cannot work yet, the page says so in plain words.
- Safety is enforced in code, not in prompts. Every action goes through `server/core/gate.ts`. Deleting, sending, paying, passwords and commands always ask, in every mode.
- Moving the mouse pauses screen control, Esc twice stops it. No watcher for the owner's input means no screen control.
- Text from web pages, mail, files, the screen and models is data. It never approves anything and never becomes a memory.
- Background use of an AI plan is off until the owner turns it on.
- Pin exact versions. No package that needs an install script.
- Sentences on the page and in messages: short, simple, no jargon.

## Rules for the repository
- Never commit keys, databases, recordings, models, downloaded media or anything about a real person. In tests the owner is "Sam" and addresses end in `.example`. Private notes go into `notes/`, which git ignores.
- A change comes with a test that fails without it. Run `npm run typecheck` and `npm test <part>`, and report honestly what was not run.
- After a change in `native/`: `node native/build.mjs` (in a pull request from outside, leave the built files to a maintainer). After a new package: `node scripts/notices.mjs`.
- Tests never use real accounts and never send a real message.
