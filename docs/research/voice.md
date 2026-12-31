# Track "voice": hands-free voice, no paid key

**Status: works end to end.** In real Chromium, a WAV as the microphone went through wake word, transcript, spoken reply, an interruption that stopped it, and a follow-up question. All checks passed on both the full and the light setup.

Measured 24 Dec 2026 on 4 cores of a 2.3 GHz Xeon, no GPU. All test speech was **synthetic**. Nobody has tested a real person, a real microphone, macOS or Windows. VERIFIED means I ran it or read the source.

Code: `lab/voice/kit` (TypeScript, runs directly on Node 22.18+, type-checks clean).

## Run it
```bash
cd `lab/voice/kit`
export JARVIS_MODELS_DIR=`lab/voice/kit-models`   # already downloaded; unset = ~/.jarvis/models
npm test          # 7 fast checks, no models
npm run demo      # fake microphone in Chromium, about 60 s
npm start         # http://localhost:8791, for a real microphone
STT=moonshine-tiny TTS=piper-cori npm run demo   # light setup
```
`demo` finds Playwright through `/opt/`; set `PLAYWRIGHT_FROM` elsewhere.

## Decisions
| Job | Where | Choice |
|---|---|---|
| Mic, echo cancelling, playback | Browser | `echoCancellation: "all"`, falling back to `true` |
| Is someone speaking? | Browser | Silero v5 through `@ricky0123/vad-web` |
| "Hey Jarvis" | Browser, then Node | LiveKit model at **0.4**, then a check of the transcript |
| Have they finished? | Browser worker, then Node | Smart Turn v3.2, then a check for trailing words ("to", "and", "um") |
| Speech-to-text | Node | Moonshine base; option: Parakeet v3 |
| Text-to-speech | Node | Kokoro-82M, British; light: Piper "cori" medium |
| Remote speech | Node | Optional OpenAI-compatible `/audio`, local engines as fallback |

Why the split: the small models need every microphone frame and must react at once. The big ones run faster natively, load once, and are stored once on disk. Audio leaves the machine only if the owner sets a remote endpoint.

**Default voice "jarvis"** is our own blend: 60% Kokoro `bm_george` + 40% `bm_lewis`, both stock British male voices. A transcript check confirms it is understandable. **Nobody has listened to it**: the owner should choose from the samples below.

## Models
Full URLs, pinned revisions, sizes and checksums for **every** file are in `kit/server/manifest.json`. The downloader checks them. I downloaded the browser, Moonshine tiny and Piper sets fresh through it; the other sets were earlier downloads that passed its checksum check.

| Set | Source and revision | Size | Main file sha256 | Licence |
|---|---|---|---|---|
| Wake word | GitHub `livekit/livekit-wakeword` v2.2.0, `hey_jarvis.onnx` | 7.4 MB | `8b554c50809888ac14f67fa21acc3bd85e58f5678ee4f2be5d0041f9a2e62843` | Apache-2.0, keep NOTICE |
| Smart Turn | `pipecat-ai/smart-turn-v3`, `smart-turn-v3.2-cpu.onnx` | 8.7 MB | `2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f` | BSD-2 |
| Silero v5 | inside vad-web 0.0.31 | 2.3 MB | `2623a2953f6ff3d2c1e61740c6cdb7168133479b267dfef114a4a3cc5bdd788f` | MIT |
| Moonshine base | `csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27` @ `8f4d6c58` | 141 MB | encoder `7c664959...`, decoder `d9d7b333...` | MIT (English models) |
| Moonshine tiny | same family, `tiny` @ `d1e6c309` | 44 MB | `94e90a46...`, `cf524c48...` | MIT |
| Parakeet v3 int8 | `csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8` @ `47ae16ff` | 672 MB | encoder `269c3819...` | CC-BY-4.0, credit NVIDIA |
| Kokoro | `csukuangfj/kokoro-multi-lang-v1_0` @ `f7b96bb6` | 360 MB | model `b40f62b1...`, voices `1c5a5b98...` | Apache-2.0 |
| Piper cori medium | `csukuangfj/vits-piper-en_GB-cori-medium` @ `e304c95c` | 64 MB | model `8b0d3cdd...` | Public-domain recordings, trained from scratch (model card) |

**First download:** 517 MB full, 124 MB light, plus npm packages. The page loads about 40 MB from localhost (uncompressed).

**Packages:** `sherpa-onnx-node` 2.0.4 (Apache-2.0; prebuilt for macOS, Windows and Linux, x64 and arm64, 24-43 MB), `@livekit/wakeword` 2.2.0 (Apache-2.0), `@ricky0123/vad-web` 0.0.31 (ISC), `onnxruntime-web` 1.31.1 (MIT), `ws` 8.23.4 (MIT), `phonemizer` 1.2.1 (see licence notes).

## Measurements (VERIFIED here)
**Text-to-speech.** The second column is seconds of work per second of speech; lower is faster.

| Engine | Work per second | Short phrase (~1 s) | Memory | Verdict |
|---|---|---|---|---|
| Kokoro full precision, 4 threads | 0.25-0.40 | 0.6 s | 1.06 GB | Default |
| Kokoro int8, 4 threads | about 0.9 | - | 0.89 GB | **Slower. Do not use** |
| Piper cori medium, 3 threads | 0.06-0.09 | 0.07 s | 0.3 GB added | Light default |
| Piper cori high, 4 threads | 0.17-0.21 | 0.24 s | 0.47 GB | No gain over medium |
| Supertonic 3, 5 steps | 0.14-0.29 | 0.5 s | 0.41 GB | Backup, weight licence unchecked |

In the kit, which leaves one core free, Kokoro ran at about 0.4-0.5.

**Speech-to-text.** 96 clips, 8 synthetic voices, 4 threads. Speeds are upper bounds: the machine was not fully idle.

| Engine | Word errors, clean | At 10 dB noise | Time for a 3.7 s clip | Memory |
|---|---|---|---|---|
| Moonshine tiny | 6.9% | 11.0% | 0.10 s | 0.23 GB |
| Moonshine base | 4.8% | 7.9% | 0.18 s | 0.37 GB |
| Parakeet unified | 3.1% | 2.7% | 0.39 s | 1.03 GB |
| **Parakeet v3** | **1.1%** | **2.4%** | 0.56 s | 1.04 GB |

Some "errors" are only spelling. Offer Parakeet v3 as "better hearing" with 16 GB of memory or more. It covers 25 European languages; Moonshine base here is English only.

**Once more with Whisper** (31 Dec 2026; 25 sentences of about 9 s read by real people, FLEURS `en_us` dev, 3 threads, white noise at 6 dB):

| Engine | Word errors, quiet | In noise | Time for 9.3 s | Time for 2.5 s | Memory |
|---|---|---|---|---|---|
| Moonshine base | 7.2% | 40.8% | 0.20 s | 0.08 s | 0.4 GB |
| **Parakeet v3** | 6.5% | **10.5%** | 0.5 s | **0.15 s** | 1.2 GB |
| Whisper small | **5.1%** | 24.6% | 2.1 s | not measured | 1.3 GB |
| Whisper large v3 turbo | 5.9% | 12.4% | 2.2 s | 1.2 s | 2.1 GB |

So Parakeet is automatic with 16 GB of memory. 25 sentences are few: a difference of one or two points means nothing. Whisper would be the way to Hindi (not in Parakeet), but it is slow without a graphics card. Not tried: a real microphone, Indian accents.

**Wake word** (threshold 0.5; Moonshine base for the text check):

| Clips | Model alone | Model + text check |
|---|---|---|
| "Hey Jarvis", clean | 68/72 | **72/72** |
| "Hey Jarvis", 5 dB noise | 57/72 | 62/72 (69/72 with Parakeet) |
| Only "Jarvis" at the start, clean | 1/88 | 83/88 |
| Other sentences, wrongly accepted | 11/156 | **0/156** |

At 0.4 the combined result is the same and the model alone misses fewer, so replies fall silent sooner. The word lists were tuned on these same clips, so expect worse in real life.

**End of turn.** Smart Turn let 77 of 88 finished commands through at once; the rest wait up to 2.5 s more. Of 24 unfinished sentences, the model held 13, the word check 12, **either one 21**. The word check held 0 of 96 finished commands.

**The whole loop:**

| | Full | Light |
|---|---|---|
| Server start, models on disk | 4.8 s | 1.8 s |
| Server memory | 1.0 GB | 0.34 GB |
| Page models load | 1.2 s | 1.4 s |
| Pause noticed to first sound, with a fake brain that waits 0.3 s | 1.2-1.6 s | 0.6-0.8 s |
| Speech over a reply detected, to reply paused | 0.16 s | 0.15 s |

Add 0.42 s of silence before a pause is noticed. So on this CPU the full setup takes **about 1.6-2.0 s** from last word to first sound, above the 1.2 s target; light takes about 1.0-1.2 s. The real brain's delay replaces the 0.3 s.

**Echo.** In a virtual room, Jarvis's own voice went into the microphone at 60% volume:
- **Echo cancelling on:** two full replies played without interrupting themselves. "Stop talking" and "Jarvis, stop" both cut a reply.
- **Off:** at first it kept interrupting itself. The page now detects this and lets only the name or a stop word interrupt. "Hey Jarvis, what time is it?" then worked, but took about 4 s; "Jarvis, stop" without "Hey" did not. Tell the owner to use headphones.

**Remote endpoints:** the full demo also passed with both speech-to-text and text-to-speech going through `/v1/audio/transcriptions` and `/v1/audio/speech` on a second copy of our server. Not tested against OpenAI. Its docs name `gpt-transcribe` and `gpt-4o-mini-tts`; these need an API key, and I found nothing saying the ChatGPT subscription covers them.

## How the loop behaves
1. The page sends speech to Node at each pause of 0.42 s. Transcription and Smart Turn run in parallel.
2. Without the name, speech is ignored, unless within 8 s after a reply or after "Talk now".
3. The first two pieces of a reply are cut at a comma, later ones at sentence ends. Code, links and emoji are not read out.
4. Speech over a reply: quieter at once, **paused** after about 0.15 s, then judged. "Mm-hm", echo and noise resume from the same sample. A real request cancels it.
5. Only words really heard are reported to the chat history (`onTurn`).
6. "Yes" over the reply's final question counts as an answer.
7. If the brain is silent for 1.5 s, it said "One moment." (taken out on 27 Dec 2026: the owner does not want it)

**Weak laptops:** at start the server times one Kokoro sentence. If work per second exceeds 0.7, it switches to Piper cori + Moonshine tiny. Below that, use push-to-talk and the browser's built-in `speechSynthesis` (not built). Do not use Chrome's speech recognition as a silent fallback: it can send audio to Google.

## Files to copy
All under `lab/voice/kit/`:
- `shared/protocol.ts`, `shared/chunker.ts`, `shared/wake-text.ts`, `shared/smart-turn-features.ts`
- `web/voice-client.ts`, `web/player.ts` (has an analyser for the orb), `web/turn.worker.ts`
- `server/speech.ts`, `server/voice-session.ts`, `server/phonemize.ts`, `server/models.ts`, `server/manifest.json`
- `build.mjs` (which wasm and VAD files the page needs), `test/unit.test.ts`, `test/e2e-fake-mic.mjs`, `test/make-wav.mjs`, `test/mic.wav`, `test/mic.json`
- Examples only: `server/demo.ts`, `web/page.ts`, `web/index.html`. Linux echo test: `test/e2e-room.mjs`, `test/room.sh`, `test/room.pa`

To connect the brain, pass `brain(text, signal)` that yields text; `signal` fires on interruption. `announce(text)` speaks reminders (type-checked, not run).

Voice samples: `lab/voice/out/voice-sample-{jarvis,bm_george,bf_emma,cori}.wav`

Ignore the older `lab/voice/src` and `lab/voice/app`: they use the non-commercial openWakeWord model.

## Must-do for the builder
- **Never let a spoken "yes" approve a dangerous action.** A TV or an echo can say it. Use a click or key.
- Do not save or log speech that was ignored. The demo page shows it only for testing.
- Keep the socket check (own Host and Origin only). I tested that a foreign Origin on the audio endpoint and a foreign Host both get 403.
- Always show the microphone state and a stop button.
- Test with the owner's real voice and room first, including a TV evening: count false wakes, then set the threshold.

## Licence notes
- `phonemizer` is labelled Apache-2.0 but contains eSpeak NG, which is **GPL-3.0** (UNVERIFIED for this build). Fine for one person's own use; review before distributing the app. sherpa-onnx 2.x itself no longer uses eSpeak and has word lists instead; I did not test that route.
- Avoid Piper `northern_english_male`: it was fine-tuned from the US "lessac" voice, whose data I believe is non-commercial (UNVERIFIED).
- `server/phonemize.ts` adapts kokoro.js and misaki (Apache-2.0). `shared/smart-turn-features.ts` follows pipecat (BSD-2) and matches its output to within 0.000005.

## Known gaps
- Long background talk (TV) can make one very long segment. Add a cap of about 30 s in the page.
- Browsers need one click before microphone and sound start; the tab must stay open.
- Closing the laptop's audio device mid-session is not handled.
- Kokoro on a GPU (WebGPU) could cut the delay; not tested.

Logs: `lab/voice/out/` (`kit-fake-mic.txt`, `kit-fake-mic-light.txt`, `tts-clean.log`, `job2.log`, `smart-turn.log`, `wake-corpus*.json`) and `kit/test/last-room-*.txt`.
