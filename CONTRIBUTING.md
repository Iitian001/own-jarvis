# Contributing to Jarvis

Thank you for being here. Code, a test, a clearer sentence, a translation of the spoken orders, or an honest "this does not work on my computer" all help.

## Your first change
You need [Node.js 24](https://nodejs.org) and Git. Windows is only needed for the parts that move a real mouse.

1. Fork the repository, then:
   ```
   git clone https://github.com/<you>/<your-fork> jarvis
   cd jarvis
   npm ci
   git checkout -b my-change
   ```
2. Run it with your own data folder, so your real Jarvis is not touched:
   ```
   JARVIS_DATA=./data npm run dev          # Linux, Mac
   set "JARVIS_DATA=%cd%\data" && npm run dev     # Windows, cmd
   ```
   No AI at hand? `npm run fake-model -- 47999` starts a practice AI. Add it in Jarvis as "Something else" with the address it prints.
3. Make the change, with a test that fails without it.
4. Check it:
   ```
   npm run typecheck
   npm test <word in the file name>     # only the tests of your part
   npm run test:quick                   # two minutes, a little of everything
   ```
5. Open a pull request against `main`. Small ones are read soonest.

The full run is `npm test`, and `npm run test:e2e` for the tests with a browser. GitHub runs them for you on Linux and Windows.

## Where things are
| Folder | What |
|---|---|
| `server/<part>` | One folder for each part, found and loaded by itself: brain, screen, voice, memory, mail, office, poster, blender ... |
| `web/` | The page in the Jarvis window (React, three.js) |
| `shared/` | Types that both sides agree on. Change it small and only by adding |
| `native/` | Three small Windows programs in Rust: the window, the hands, the box for built programs |
| `skills/packs` | Ready-made guides as text. [How to write one](skills/packs/README.md) |
| `tests/` | The same folder names as `server/`. `tests/windows` needs a real Windows |

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) shows how to add a part, a tool or a page.

## Good places to begin
- A new sentence that Jarvis should understand without the AI: `server/fastlane`, with a test of that shape in `tests/fastlane`.
- Another website or program: `server/fastlane/sites.ts`.
- Another preset for an AI provider: `PRESETS` in `web/src/parts/accounts.tsx`.
- A guide for something you know well: `skills/packs`.
- A line in [docs/TESTED.md](docs/TESTED.md) that says 🟡 or ❌, tried on your computer.
- Everything else that is open: [docs/ROADMAP.md](docs/ROADMAP.md).

For something big, open an issue first, so nobody builds it twice.

## What a change needs
- **It is safe.** Read [docs/RULES.md](docs/RULES.md) before you touch `server/core`, `server/screen`, `server/fastlane`, `server/memory` or `native/`. Every action goes through the one gate. Text from pages, mail, files or a model never approves anything. A change that makes Jarvis ask less often needs its own issue.
- **It is real.** No mock-ups and no stubs in the app. If something cannot work yet, it says so in plain words.
- **It is tested, and honest about it.** Say in the pull request what you ran, on which system, and what you could not try.
- **Nothing private.** No real names, addresses, keys, logs, recordings or screenshots of your own life. In tests the owner is "Sam", addresses end in `.example`. `tests/tools/open.test.ts` looks for the common slips.
- **Exact versions.** `npm install --save-exact <package>`, a good reason, and a licence that fits (MIT, ISC, BSD, Apache-2.0; no GPL): run `node scripts/notices.mjs` afterwards. A package that needs an install script does not fit (`.npmrc`).
- **Plain words.** The page and the messages are written in short, simple sentences without jargon.

## The Windows programs
Only for changes in `native/`: install [Rust](https://rustup.rs) and "Desktop development with C++" from the Visual Studio Build Tools (on Linux `mingw-w64`), then `node native/build.mjs`. It also writes `native/bin/SHA256SUMS`. Leave the built files out of your pull request and say so: a maintainer builds them from your source, because nobody can read an `.exe` in a review.

## Working with an AI assistant
Welcome. `AGENTS.md` and `CLAUDE.md` tell it the rules. You answer for what you send in: read it, run it, and understand it first.

## Licence
By sending in a change you agree that it is published under the [licence of this project](LICENSE) (PolyForm Noncommercial 1.0.0: free to use, change and share, not to sell), and that you have the right to give it. Work by others keeps its own licence and goes into `THIRD_PARTY_NOTICES.md`.

Please be kind: the [Code of Conduct](CODE_OF_CONDUCT.md) holds everywhere here.
