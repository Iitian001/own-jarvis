# Hand-off (24 Dec 2026)

**State: research and separate prototypes. The Jarvis app itself is not built yet.** Nothing here has been run with a real ChatGPT login or on the owner's laptop.

## Proven, and how
| Part | Result | Where |
|---|---|---|
| ChatGPT sign-in + streaming + tools | Full loop works against a FAKE server; OpenAI's real sign-in page accepted our request and we stopped there | `prototypes/chatgpt-signin`, `docs/research/chatgpt-auth.md` |
| Other providers by URL + key | Tested against a fake server | `prototypes/providers`, `providers.md` |
| Interface (animated core, 4 themes, all screens) | Working prototype, sample text | `prototypes/interface`, `hud.md`, `docs/images` |
| Swarm, budgets, stop switch, tamper-evident log, skills | 11 automated tests pass on Linux, tiny local model | `prototypes/swarm`, `ultron.md` |
| Memory, reminders, approvals core | Prototype with tests | `prototypes/assistant`, `agent.md` |
| Screen control on a virtual Linux desktop | 18/18 safety and 18/18 behaviour tests | `prototypes/screen-hands`, `prototypes/screen-brain`, `screen-control.md` |
| Real Windows machine | Real click and typing confirmed by the test window | `.github/workflows/windows-probe.yml`, `windows-ci.md` |
| Open source: what to use, port, avoid | Decided | `open-source.md` |

## Unfinished when this was written
- **Voice**: `prototypes/voice` is partial; `voice.md` is a stub.
- **Fast Windows helper**: `prototypes/windows-hands`, partial.
- **Speed layer** (instant commands, planning during speech): `prototypes/fast-brain`, partial.
- **Screen safety**: the word-list check was beaten; `screen-control.md` has the replacement design in progress.
- **Final fact-check and build plan** (`SPEC.md`): not written yet.
Check `git log` first: a cloud session may have pushed finished versions since.

## Next steps, in order
1. Finish the four items above, then write `docs/research/SPEC.md`.
2. Build: approval gate and log, sign-in and streaming, interface, tools and memory, voice, Windows screen control, swarm.
3. On the laptop: owner signs in; time the first word; run about 20 real tasks and record success and time.

## Notes
- Prototypes are Linux-era experiments: some contain absolute paths under `/tmp/claude-0/...` and expect npm installs. Reuse the code, do not run them blindly.
- Reports mention lab paths; `prototypes/` holds the source. Models, recordings and third-party clones were left out; `open-source.md` lists where to download them, with checksums.
- `voice/src/phonemize-upstream.mjs` comes from another project: check its licence before shipping.
