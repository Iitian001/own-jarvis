# Jarvis

**A personal AI assistant that lives on your own Windows computer, talks with you, and does the work on your real screen.**

You say "open YouTube and play some jazz", "make a presentation about tides in PowerPoint" or "paint this photo in Paint", and Jarvis moves the mouse, types, looks at the result and tells you honestly how it went. It runs in its own window, on your computer, with the AI you choose.

[![Checks](https://github.com/Iitian001/own-jarvis/actions/workflows/checks.yml/badge.svg)](https://github.com/Iitian001/own-jarvis/actions/workflows/checks.yml) [![License: free, not for sale](https://img.shields.io/badge/license-free%2C_not_for_sale-blue.svg)](LICENSE) [![Contributions welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg)](CONTRIBUTING.md)

<p align="center"><img src="docs/images/film.webp" width="360" alt="A one minute film: scenes in Blender, a building and a portrait in Microsoft Paint, a website and a presentation, made with Jarvis"></p>

## See it work
**One voice, the whole computer.** The wallpaper, a film, Excel, PowerPoint, windows side by side, Paint and a scene in Blender: 51 spoken orders one after the other, the best of them here at real speed. The number is the time from the last spoken word until it is done.

![Jarvis changes the wallpaper, plays a film, makes a table with a chart, a presentation, a drawing and a Blender scene](docs/images/everything.webp)

**"There is a picture on my wall. Paint it in Paint."** The camera sees Vermeer's painting, Jarvis finds its edges, takes the shapes and colours out of it and paints them one by one. Five minutes, shown in 18 seconds.

![Jarvis paints the Girl with a Pearl Earring, shape by shape](docs/images/paint.webp)

**"Build a rocket. Build a planet with a ring. Add stars."** Real Blender, again at real speed.

![A rocket and a planet built in Blender by voice](docs/images/blender.webp)

<sub>The film at the top is from the maker's own computer. The others were recorded on our test desktop on Linux: real programs (LibreOffice in the place of Excel and PowerPoint, KolourPaint in the place of Paint, real Blender) and computer-made speech through a microphone line, a stand-in for the Windows screen helper, and for the painting a practice version of Paint and a practice AI. How that works and what it proves is in <a href="docs/TESTED.md">docs/TESTED.md</a>. Pictures in them: <a href="https://commons.wikimedia.org/wiki/File:Karachay-Cherkessia,_Western_Caucasus,_Mountain_Lake,_Clouds.jpg">mountain lake</a> by Vyacheslav Argenberg (CC BY 4.0), <a href="https://commons.wikimedia.org/wiki/File:Llyn_Ogwen_Milky_Way.jpg">Milky Way</a> by John Badham (CC BY-SA 4.0), films by <a href="https://video.blender.org">Blender Studio</a> (CC BY), Girl with a Pearl Earring by Johannes Vermeer.</sub>

> **Early software.** It controls a real mouse and keyboard. Start with small things, and stay at the computer until you trust it. What is really tested, and what is not, is written down line by line in [docs/TESTED.md](docs/TESTED.md).

## What it can do
| | |
|---|---|
| **Screen control** | Opens programs, reads windows, clicks, types and checks the result. Two tasks side by side. Move the mouse and it pauses, press Esc twice and it stops |
| **Voice** | "Hey Jarvis", speech understood and spoken on your own computer, in English. Typed, simple orders in Hinglish work too |
| **Office** | Whole Excel sheets, Word documents and PowerPoint decks in the real programs, with undo |
| **Pictures and 3D** | Paints photos and logos in Microsoft Paint stroke by stroke, builds scenes in Blender, cuts and makes videos |
| **A team of agents** | Up to 16 at once on one big task, with a token budget and a stop button |
| **Your computer** | Windows side by side, folders and files, volume, brightness, settings, and the wallpaper: "change my wallpaper to a mountain lake" finds a free picture and sets it |
| **Web, mail, reminders, routines** | Searches, downloads, drafts mail, starts whole routines with one sentence |
| **Camera** | One look when you ask: "what am I holding?", "paint what you see" |
| **Skills** | 40 ready-made guides, and your own as simple text files |
| **Improves itself** | Can propose a change to its own code, test it in a copy, and go back if it does not work. You say yes first |

## Choose your AI
Nothing is built in and nothing is shared. Each person uses their own:

| | How |
|---|---|
| **ChatGPT account** | "Continue with ChatGPT" uses the plan you already pay for. You sign in on OpenAI's own page, Jarvis never sees the password |
| **Any provider** | Address (base URL) and key: OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, or anything that is OpenAI compatible |
| **A local model** | [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai) on your computer, no key and no internet. Small models are fine for talking and weak at controlling the screen |

You can add several, set which one goes first, and choose a model for each kind of work.

## What it knows about you: only what you decide
A fresh Jarvis knows nothing about anybody. In the setup, or later on the page **Memory**, you type, paste or open a text about yourself. You see every line first, choose what is kept and where it belongs, and can change, copy out or forget it at any time. "Learn from what I say" can be switched off. Passwords, keys and card numbers are refused.

![The list you see before anything is kept](docs/images/memory.jpg)

All of it lies in one folder on your computer (`%LOCALAPPDATA%\Jarvis`, or the folder you name in `JARVIS_DATA`), never in this repository. What a task needs is sent to the AI you chose; with a local model nothing leaves your computer.

## Choose how it looks
Brain, cosmos, galaxy, planet, helix, lotus, crystal, jellyfish or tree, each in four colours. Pick one in the setup or in Settings, Look, or just say "look like a galaxy". All of them are calculated points and threads of light, no downloaded models, so [adding your own](web/src/core/shapes.ts) is a good first change.

![The nine looks, one after the other](docs/images/looks.webp)

## Install on Windows 10 or 11
1. Install [Git](https://git-scm.com/download/win) and [Node.js 24 LTS](https://nodejs.org). Then open a **new** Command Prompt (`cmd`; PowerShell may block `npm`).
2. Run:
   ```
   git clone https://github.com/Iitian001/own-jarvis jarvis
   cd jarvis
   npm run app
   ```
   The first time this gets the packages (about 200 MB). If the connection breaks off, run `npm run app` again: it goes on where it stopped.
3. Jarvis opens in its own window and asks for a name, your AI, and what it may know about you. Every step can be skipped.

Voice downloads about 125 MB the first time you switch it on. On a stronger computer the better voice and hearing follow quietly (0.5 GB, or 1 GB with 16 GB of memory). Something does not work? `npm run doctor` says in plain words what works on this computer and what does not. It prints nothing private.

**On Linux** `npm start` opens Jarvis in the browser: chat, voice, agents and all pages. Screen control works on Windows only. On a Mac nobody has tried it yet: tell us.

## Auto mode
In **Settings, Safety** you choose how much Jarvis asks:

| | |
|---|---|
| **Careful** | The normal mode. Small, harmless things run at once |
| **Auto** | Also does what can be undone, without asking, for 30 minutes to 8 hours. Then it ends by itself |
| **Look only** | Reads and answers, changes nothing |

**In every mode it still asks** before deleting or overwriting, sending or posting anything in your name, paying, using passwords and running commands. Say "turn on auto mode" and Jarvis opens this page; you click it yourself, so no web page or mail can do it for you.

![Settings, Safety: Careful, Auto and Look only](docs/images/auto.jpg)

## Every day
- **Ctrl+Alt+J** opens it from anywhere. Closing the window keeps it running next to the clock.
- Your own orders run at once. Deleting, overwriting, sending, paying, passwords and commands always ask first (Settings, Safety).
- Update: `npm run update`. Remove the program again: `npm run app:remove`. Your chats stay.
- Windows may warn about `jarvis.exe` and `jarvis-hands.exe`, because they are not signed. Both are built from `native/` with `node native/build.mjs`, and checked against `native/bin/SHA256SUMS` before every start.
- What went wrong is in `%LOCALAPPDATA%\Jarvis\logs`. Read a log before you share it.

## Build with us
You do not need Windows, Rust or a paid AI to help: most of Jarvis runs and is tested on Linux with a practice AI.

```
npm ci
npm run typecheck
npm run test:quick
```

- [CONTRIBUTING.md](CONTRIBUTING.md): your first change, step by step
- [docs/ROADMAP.md](docs/ROADMAP.md): what is open, from small to big
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the parts fit together
- [docs/RULES.md](docs/RULES.md): the rules that keep people safe
- [SECURITY.md](SECURITY.md): found a hole? Please report it privately
- [SUPPORT.md](SUPPORT.md): where to ask, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): how we treat each other
- [CHANGELOG.md](CHANGELOG.md): what is new, and [GOVERNANCE.md](GOVERNANCE.md): who decides

## Licence and names
**Free to use, not to sell.** The code is under the [PolyForm Noncommercial License 1.0.0](LICENSE). In short, and only the licence itself counts:
- **You may** download it, use it for yourself, study it, change it, and share it with others for free, with the licence and its first line. Schools, universities, charities and public institutions may use it too.
- **You may not** sell it, or use it or a changed version for anything commercial.

The source is open for everybody to read and improve. Because selling is not allowed, it is not "open source" in the strict sense of the [Open Source Initiative](https://opensource.org/osd).

Work by others, with its own licences, is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Two things to know: some guides in `skills/packs/security` are CC BY-SA 4.0, and the voice uses the npm package `phonemizer`, which holds eSpeak NG under the GPL. It is not in this repository; `npm` gets it when you install Jarvis. Do not pass on Jarvis as one finished download together with that package: the GPL and a licence that forbids selling do not go together.

This is an independent project by its contributors. It is not connected to, or approved by, Marvel, Disney, OpenAI, Microsoft or any other company named here. All names belong to their owners.
