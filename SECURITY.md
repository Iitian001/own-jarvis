# Security

Jarvis can see the screen, move the mouse, read mail and change files. A hole here is serious, and we are glad about everyone who looks for one.

## Report a hole
Please do **not** open a public issue. On GitHub choose **Security, Report a vulnerability**. Only the maintainers can read that.

Helpful: what happens, how to make it happen, the version (`git rev-parse --short HEAD`), and which AI was used. Please test only on your own computer and accounts, and send no private data of anybody.

This is a project of volunteers. We try to answer within a week, tell you what we think, and name you in the fix if you like. Please give us time to repair it before you write about it in public.

## What counts
- A web page, mail, file, picture, notification or model answer that makes Jarvis act without the owner's yes, or that gets something into its memory.
- An action that deletes, sends, pays, runs a command or shows a secret without the question, or with a yes that was given for something else.
- Screen control that goes on after the owner moved the mouse, pressed Esc twice or pressed Stop.
- Another program, user or website that reaches the local server, the sign-in, the keys, the microphone or the camera.
- Keys or private data in a log, a report or a message to a model that should not have them.

Not a hole: somebody who already controls the owner's Windows account, or a wrong answer of a model without an action.

## Versions
Only the newest version on `main` gets repairs. `npm run update` brings it.

## What protects you
One gate for every action, a yes that is bound to the exact action and used once, marks on text from outside, keys in the Windows credential store, a server that listens only on 127.0.0.1. The details, and the rules behind them, are in [docs/RULES.md](docs/RULES.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The attacks that are tried in every test run are in `tests/attack`.
