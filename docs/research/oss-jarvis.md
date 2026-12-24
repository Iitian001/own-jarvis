# Track "jarvis": Jarvis/Ultron-style and voice assistants

24 Dec 2026. **VERIFIED** = I read the code or licence file, or ran it. **UNVERIFIED** = the project's own claim, or not testable here. Paths are relative to each repo. "Lab" = `/tmp/claude-0/s/764899734250/scratchpad/lab/oss/jarvis`.

## 1. Short answer
No project is a finished Jarvis we can adopt. The good parts exist separately and fit TypeScript + React.

| Need | Take it from | How |
|---|---|---|
| Voice loop feel: barge-in, turn end, echo, announcements | **katipally/openlive** (Apache-2.0, TS) | Port pieces, keep the notice |
| Speech-to-speech on the ChatGPT login | Codex app-server `thread/realtime/*` over WebRTC; client code in **manikv12/OpenAssist** (MIT, TS) | Port the 143-line client; keep it optional |
| Wake word | **livekit/livekit-wakeword** (Apache-2.0, code and weights) | Dependency, plus a text check after it fires |
| Speech detection | **ricky0123/vad** (ISC) | Dependency |
| "Has he finished?" | **pipecat-ai/smart-turn** v3.2 (BSD-2, code and weights) | Ship the 8.7 MB ONNX model |
| HUD look and persona | **adewaskar/jarvis** (MIT, React + three.js) | Port the scene, not the hearing |
| When to speak up unasked | isair/jarvis, vierisid/jarvis | **Ideas only** (licences) |

**Build two voice lanes behind one interface:**
1. **Local cascade (default):** VAD, Smart Turn, local speech-to-text, any text brain, local voice. Works with every provider.
2. **Live lane (optional):** GPT-Live through the Codex app-server. Off until a real call has worked on the owner's account.

## 2. What was not checked
- **No microphone, speaker or GPU here.** Echo cancellation, real rooms and felt latency are untested.
- **No ChatGPT login here.** The live lane was never connected. Plan entitlement and limits are UNVERIFIED.
- **OpenLive was read, not run.** Installing its dependencies was blocked by this session's permission check, so I stopped there. Its test results are its own claims.
- **Individual GitHub issues were not readable** (API access refused for these repos). "Broken" notes come from code, READMEs and changelogs. "Open" counts include pull requests.
- I ran three things: the wake-word test (section 5), the Smart Turn speed test (section 6) and the Codex schema dump (section 4).

## 3. katipally/openlive: best match, port pieces
https://github.com/katipally/openlive | Apache-2.0 (LICENSE read: copy with notice) | TypeScript, Electron 45, Next.js | last commit 2026-12-14 | 839 commits, 2 authors, 25 tags, 457 stars | macOS, Windows, Linux

**How it works (VERIFIED by reading).** The whole voice loop runs in the browser page. The local server only sees text over a WebSocket, and drives Codex, Claude Code or an API provider (`docs/ARCHITECTURE.md`). That is our planned shape. It is a cascade, not full duplex, and says so.

Main file: `apps/web/src/lib/live/voiceEngine.ts` (1,513 lines; line numbers approximate unless exact).

| Behaviour | Where | Detail |
|---|---|---|
| Pause, then decide | ~540-600, `pauseReply` 1361, `resumeReply` 1372 | Speech over the reply **pauses** it. A real interruption cuts it; a cough or "mm-hm" resumes from the same sample |
| Echo gate | `onSpeechStart` | Mic level must beat `gate * (1 + 2 * player level)`; the room noise floor is learned while idle |
| End of turn | `onSpeechEnd` ~765 | Speech-to-text and Smart Turn run in parallel. An unfinished thought is held up to 4 s |
| Honest history | `cutReply`, `heardText` | After an interruption, only words actually spoken stay in the chat history |
| Approval safety | `holdBargeIn` | Answering a permission question does not cancel it |
| Announcements | `announce()` 1327 | Reminders wait for a gap in the conversation |
| Smooth speech | `feed`, `slack` | First sentence at once; later ones grouped while audio is ahead |
| "mm-hm" list | `voiceText.ts` 150-179 | 13 languages |
| Turn presets | `pipelineConfig.ts` 57-62, 106-108 | Patient 800 ms/0.65/6 s, Even 550/0.5/4 s, Quick 350/0.35/2.5 s (silence/threshold/hold) |

Also worth porting: `apps/web/src/lib/live/turn.worker.ts` (Smart Turn in its own worker, because a voice-synthesis job otherwise blocks it), `packages/shared/src/speech/normalize.ts` (makes text speakable), and the loopback Host/Origin check with per-launch secret (`apps/web/src/proxy.ts`).

**Its own measurements (UNVERIFIED):** voiceprint error rate 6.0% on 1 s of speech, 1.5% on 2 s. Its "was that meant for me?" check catches only 22.7% of side talk. So a wake word or hot window is still needed.

**Weak points:** two authors and very fast change; opt-out usage telemetry in release builds (do not port it); Linux global keys need the `input` group and Wayland is limited; some cloned-voice weights have no clear licence (do not take those). Reply delay cannot go below 550 ms silence plus model time on the default preset.

## 4. Live voice on the ChatGPT subscription
This updates `chatgpt-auth.md` line 107, which said the WebRTC route's status on a ChatGPT login was unknown.

**What the code shows (VERIFIED):**
- `codex-cli 0.180.0` with `generate-json-schema --experimental` lists `thread/realtime/start`, `stop`, `appendAudio`, `appendText`, `appendSpeech`, `list` and `listVoices`, with versions v1/v2/v3 and transports websocket/webrtc/existingCall.
- Codex source, commit c38deaa: `core/src/realtime_conversation.rs` ~1885-1960. WebSocket needs an API key; **WebRTC does not** and accepts ChatGPT auth (~1823). WebRTC allows v1 or v3, not v2. The v3 default model is `gpt-live-1.1-codex`.
- `codex-api/src/endpoint/realtime_call.rs:191`: a separate request shape for ChatGPT logins. Its tests build `chatgpt.com/backend-api/codex/realtime/calls`.

**Who claims it works (UNVERIFIED by me):**

| Project | Licence | Evidence |
|---|---|---|
| **manikv12/OpenAssist** | MIT | `apps/desktop/electron/liveVoice/codexSubscriptionRealtime.ts` records a full mic-to-speech round trip on Codex 0.146.0, 24 Jul 2026, API keys removed. macOS |
| TheSmokeDev/hermes-talk | MIT | Changelog reports a real subscription call, **but** `docs/GPT-LIVE.md` still marks every surface "Pending microphone acceptance" |
| Big-Guan/jarvis-codex | **GPL-3.0** | Working design, macOS 14+ Apple silicon. Learn only; copying would put our app under the GPL |

**Port from OpenAssist:** `apps/desktop/src/codexSubscriptionWebRTC.ts` (143 lines: offer, ICE wait, answer, mute). Two traps it records:
- Keep the final CRLF of the SDP answer. Trimming it makes Chromium reject the call (`App.tsx` ~37711).
- `appendSpeech` makes the voice **say** something; `appendText` only adds it to the chat (`openassistBridge.ts` ~36389). Use `appendSpeech` for finished sub-agent work.

Do not adopt the rest of OpenAssist: `App.tsx` alone is 42,487 lines.

**Conditions:**
- It needs the app-server's **own** ChatGPT login. The Sign in with ChatGPT token route recommended in `chatgpt-auth.md` uses a custom provider, and I found nothing showing that voice works there. The owner may need two sign-ins.
- Call it only through the app-server, never the raw `backend-api` URL. OpenAI's docs, as quoted in `chatgpt-auth.md`, say not to call it.
- It is marked experimental. Pin the Codex version, check the schema at start, and fall back to the local lane. Never fall back silently to a paid key.
- After the wake word, send a "listen first" instruction so it does not start with a greeting (idea from jarvis-codex).

**First test on the owner's laptop:** sign in, remove API-key variables, make one two-minute call, interrupt it twice, then read the plan usage before and after.

## 5. Wake word: tested here
**livekit/livekit-wakeword** | https://github.com/livekit/livekit-wakeword | Apache-2.0; NOTICE covers the weights too | last commit 2026-12-17 | 105 commits, 11 authors. npm `@livekit/wakeword` 2.2.0 runs in browser and Node 20+, with a ready `hey_jarvis.onnx` (7.4 MB).

**dscripka/openWakeWord** | code Apache-2.0, but **pretrained models CC BY-NC-SA 4.0** (README:278) | no commits in 90 days.

I made 215 synthetic clips with Kokoro voices and scored both models. Figures are clips that fired at threshold 0.5.

| Clips | LiveKit clean | LiveKit noisy (5 dB) | openWakeWord clean | openWakeWord noisy |
|---|---|---|---|---|
| "Hey Jarvis" said (56) | 54 | **45** | 55 | 55 |
| "Jarvis" without "Hey" (56) | 0 | 0 | 37 | 17 |
| Other sentences (103) | 11 | 8 | 11 | 5 |

- LiveKit's clean-audio false alarms were all "Hey Travis" (8 of 9 clean) and "Hey, charge this" (3 of 9).
- **Do not raise LiveKit's threshold much.** At 0.9 it caught only 37 of 56 clean and 22 of 56 noisy.
- Cost was 41 to 56 ms per second of audio, roughly 5% of one core, for either model.
- LiveKit's own benchmark says the opposite: 89% recall against 46% for openWakeWord (UNVERIFIED). My test uses synthetic voices and mostly look-alike phrases, so it is **not** a false-alarms-per-hour figure and may flatter either model.

**Decision:** use LiveKit at about 0.5, then check the first words with speech-to-text before answering. Record 20 to 30 samples of the owner's voice before fixing the threshold. openWakeWord did better here in noise, but its weights are non-commercial, so offer it only as a download the owner chooses.

"Ultron" and "Friday" have no ready LiveKit model. Training needs a CUDA GPU or Apple silicon.

## 6. Turn detection
**pipecat-ai/smart-turn** | https://github.com/pipecat-ai/smart-turn | BSD-2, weights too | last commit 2026-11-09. 8M parameters, 8.68 MB int8. Reads the last 8 s of 16 kHz audio.
- **Speed here (VERIFIED, 2.1 GHz Xeon, 40 runs, model only):** 1 thread 41 ms median, 2 threads 30 ms, **4 threads 105 ms**. Set 1 or 2 threads.
- Vendor accuracy (UNVERIFIED): English 94.3%, Hindi 90.1%, Chinese 85.8%, Vietnamese 79.4%.

**ricky0123/vad** | https://github.com/ricky0123/vad | ISC | last commit 2026-09-12, quiet since. `@ricky0123/vad-web` 0.0.31 runs Silero in the browser. OpenLive uses it.

**Avoid:** LiveKit's turn-detector weights (licence allows use only inside LiveKit Agents) and TEN VAD (extra terms on competing use and deployment).

## 7. HUD and persona: adewaskar/jarvis
https://github.com/adewaskar/jarvis | MIT | TypeScript, React, Vite, three.js | last commit 2026-11-07 | 38 commits, 10 authors, 1,137 stars | browser on any OS. Read, not run.
- **Port:** `src/scene/Core.tsx`, `Scene.tsx`, `Orbits.tsx`, `Particles.tsx`; `src/ui/Hud.tsx`, `Boot.tsx`; `src/lib/fillers.ts` (one short line at the first tool call, then silence).
- **Learn:** `src/lib/voice.ts` keeps one recogniser with modes wake / command / guard / deaf.
- **Do not take:** the hearing. It defaults to Chrome's speech service (Chrome and Edge only), good voices need ElevenLabs, and the brain is Claude Code only. It has keys that speak fixed lines "while filming", so part of its polish is for video.
- Do not copy its bundled music until its rights are clear.

## 8. Proactive behaviour: ideas only
**isair/jarvis** | https://github.com/isair/jarvis | **custom non-commercial licence** | Python | 2026-12-20 | 900 commits, 2,521 stars
- After a reply, a 3 s hot window needs no wake word (`state_manager.py`).
- A small model judges "was that for me, or was it stop?" (`listening/intent_judge.py` 147-258).
- A sustained "shhh" stops speech (`shush_detector.py`).
- Known problems in its README: a spoken "stop" can be taken for echo; slow transcription drops sentences. It transcribes the room continuously, which we should not do.

**vierisid/jarvis ("Pillow")** | https://github.com/vierisid/jarvis | **source-available licence, not open source** | TS/Bun | 2026-12-23 | 1,010 commits
- Quiet hours 22:00-07:00 and "quiet for an hour" (`src/notch/quiet.ts`).
- Waits until the hands are still for 8 s before speaking up (`src/notch/notice.ts:69`).
- A dismissed suggestion stays away 7 days, an unhelpful one 14 (`docs/opportunity-feedback-policy.md`), with a daily limit on unasked work.

**open-jarvis/OpenJarvis** | https://github.com/open-jarvis/OpenJarvis | Apache-2.0 | Python/Rust | 2026-12-23 | 1,477 commits, 172 authors
- `agents/proactive_agent.py` runs a morning pass that sorts proposed actions into trivial/low/medium/high. Unknown ones wait for approval; "always yes" is remembered per narrow pattern in `tools/approval_store.py`. Good design. In our version the program, not the model, must set the risk level, because email text can steer the model.
- Its voice is basic: record until 1.5 s of silence, then play a file (`speech/voice_io.py`). No wake word or barge-in found.

## 9. Frameworks worth reading

| Project | Licence | Last commit | Idea |
|---|---|---|---|
| pipecat-ai/pipecat (Python) | BSD-2 | 2026-12-23 | Start the model early but hold its reply until the turn is confirmed (`turns/speculation_gate.py`); ask for a minimum word count before an interruption counts |
| livekit/agents-js (TS) | Apache-2.0 code | 2026-12-23 | Defaults: 500 ms speech to interrupt, resume after 2 s if false. Early model start, no early speech. Its "adaptive" mode needs their cloud |
| openai/openai-agents-js (TS) | MIT | 2026-12-24 | Realtime client for the API-key route |
| huggingface/speech-to-speech (Python) | Apache-2.0 | 2026-12-18 | Local server that speaks the OpenAI Realtime protocol. Wants CUDA or Apple silicon |
| dnhkng/GLaDOS (Python) | MIT | 2026-10-10 | Background agents write to slots; one core decides whether to speak |
| k2-fsa/sherpa-onnx, hexgrad/kokoro | Apache-2.0 | 2026-12-23, 2025-08-06 | Local speech-to-text and voices usable from Node. Check each model's licence |

## 10. Good only in a demo, or doubtful

| Project | Problem |
|---|---|
| walidboulanouar/freefall (MIT) | 41,796 stars in 9 days on 69 commits. **Star count not credible as a quality signal.** Its locked-down Codex provider (`src/freefall/providers/chatgpt.py`) is still worth reading |
| codeWithNitish01/OpenUltron (Apache-2.0) | Built on OpenJarvis (its README and NOTICE say so) with an orb and an "Ultron" wake word. Windows and Android only |
| FlowShift-in/IRIS-AI | Non-commercial; its licence says the core voice engine is not in the repo |
| ethanplusai/jarvis | Personal-use licence, macOS and Chrome only, Claude Code only |
| maxrubin629/Codex-Voice-Agent (MIT) | Needs an OpenAI API key; stale since May 2026 |
| viekeoleas/jarvis | No licence, so nothing may be copied |
| native-bond-lab/Jev-Interaction, attenlabs/saa-sdk | Open client, but the deciding model is a hosted service that needs a key |

## 11. Build list
**First version**
1. One `VoiceLane` interface: `start`, `stop`, `say`, `interrupt`, plus events for user text, assistant text and state.
2. Local lane: vad-web, Smart Turn in a worker, pause-then-decide, heard-only history.
3. Wake word, text check, then a 3 s hot window. Always a visible mic state and a push-to-talk key.
4. "Stop" and "shhh" handled locally, without waiting for the model.
5. Announcements wait for a gap. Quiet hours and dismissal cooldowns are on from day one.
6. One short filler at the first tool call, then silence.

**Second version**
7. Live lane, after the test in section 4.
8. Early model start with speech held until the turn is confirmed. Tools that change anything must not run early.
9. Voiceprint as a convenience filter only. It must never approve an action.

**Targets to measure on the owner's laptop (my judgement):** under 1.2 s from end of speech to first sound on the local lane; speech pauses within 200 ms of an interruption; under 1 false wake per evening with a TV on.

## 12. Licence summary
- **Copy with notice:** openlive, OpenAssist, adewaskar/jarvis, hermes-talk, OpenJarvis, GLaDOS, freefall.
- **Dependency:** `@livekit/wakeword`, `@ricky0123/vad-web`, Smart Turn weights.
- **Ideas only, no code or prompt text:** jarvis-codex (GPL-3.0), isair, vierisid, ethanplusai, IRIS-AI, viekeoleas.
- **Weights to avoid shipping:** openWakeWord models, LiveKit turn detector, TEN VAD.
- "Jarvis" and "Ultron" are Marvel names. Fine for private use; choose another name before publishing.
