# Work by other people in Jarvis

The code of Jarvis itself is under the PolyForm Noncommercial License 1.0.0 (`LICENSE`): free to use, change and share, not to sell. It stands on the work below, which keeps its own licences. Nothing here limits using it on your own computer.
It matters when you pass Jarvis on: then these names and licences go along.

The lists between the marks are written by `node scripts/notices.mjs`. A test fails when a package, crate or model is missing.

## Needs care when you pass Jarvis on

| What | Why | What to do |
|---|---|---|
| **ffmpeg** (this build: GPL-3.0) | Not part of Jarvis. When the computer has none, Jarvis gets it after the owner's yes from its publisher ([gyan.dev](https://www.gyan.dev/ffmpeg/builds/), version 9.1) and starts it as a program of its own. | Do not put it into a download of Jarvis. Whoever does must also offer its source code and keep its `LICENSE`. Its H.264 encoder can need a patent licence when videos are sold in large numbers. |
| **eSpeak NG** (GPL-3.0-or-later), inside the npm package `phonemizer` | `phonemizer` calls itself Apache-2.0, but its file holds a compiled copy of eSpeak NG, which is under the GPL. Jarvis uses it to turn text into sounds for the Kokoro and Piper voices. Giving Jarvis away with it can mean the whole of Jarvis must be offered under the GPL, with source. | Never pass on Jarvis with this package inside: our licence forbids selling, the GPL forbids such a limit. Let each computer download it, as `npm` does now, or replace it with a word list under a free licence. |
| **MPL-2.0**: `ical.js` (calendars), `lightningcss` (builds the page) | Fine next to our own code. Changes to their own files must be published. | Use them unchanged, as now. Say where their source is (the links below do). |
| **CC-BY-4.0**: the Parakeet speech model, by NVIDIA | Credit is a condition, also in the app. | Keep this line: "Speech recognition by NVIDIA Parakeet TDT 0.6B v3, CC-BY-4.0, converted for sherpa-onnx (int8)". |
| **IJG**: the Rust crate `jpeg-encoder` in the screen helper | One sentence must go with the program file. | Keep this line: "This software is based in part on the work of the Independent JPEG Group." |
| **OFL-1.1**: the two fonts | Free to ship. They may not be sold on their own, and a changed font may not keep its name. | Ship them unchanged with their licence file. "Mona" is a reserved name. |
| **Apache-2.0 with a NOTICE file**: `@livekit/wakeword`, `playwright-core` | The NOTICE text must go along. | The LiveKit text is below. For Playwright ship `NOTICE` and `ThirdPartyNotices.txt` from its folder. |
| **The names "Jarvis" and "Ultron"** | They are Marvel characters. This is about trademarks, not code licences. The "Hey Jarvis" wake model has the same name in it. | The README says that this project is not connected to Marvel or Disney. Choose another name before selling anything. |
| **Piper voice "cori"** | Its page says the recordings are public domain and the voice was trained from scratch. I did not check the recordings themselves. | Read the voice's page again before selling. |

The licence text of each npm package is in its folder in `node_modules`. If Jarvis is ever sent as one download, keep those files in it.
These packages ship no licence file of their own, so the standard texts at the end of this page stand in for them: `@ricky0123/vad-web`, `onnxruntime-web`, `onnxruntime-common`, `sherpa-onnx-node` and its system parts, `@nodable/entities`, `guid-typescript`, `@esbuild/*`.

## Code taken over and changed for Jarvis

| Jarvis file | From | Licence |
|---|---|---|
| `server/voice/phonemize.ts` | `kokoro.js/src/phonemize.js` of [hexgrad/kokoro](https://github.com/hexgrad/kokoro); the table of sounds from [hexgrad/misaki](https://github.com/hexgrad/misaki) `espeak.py`. Changed for Jarvis. | Apache-2.0 |
| `web/src/voice/smart-turn-features.ts` | Same maths as `_whisper_features.py` of [pipecat-ai/pipecat](https://github.com/pipecat-ai/pipecat), written again in TypeScript | BSD-2-Clause, Copyright (c) 2024-2025, Daily |

## Ready-made skills (`skills/packs`)

Texts, not program code. Each file names its source, the files used, the commit, the licence and what was changed; the Skills page shows it too. No scripts of these sources ship with Jarvis. The whole licence texts are in `skills/packs/licences`.

| Source | Commit | Licence | By |
|---|---|---|---|
| [design-craft](https://github.com/Iitian001/design-craft) | `85a3c1b` | MIT | Copyright (c) 2026 Iitian001 |
| [gstack](https://github.com/garrytan/gstack) | `ab58606` | MIT | see `gstack-MIT.txt` |
| [Cloudflare skills](https://github.com/cloudflare/skills) | `632f781` | Apache-2.0 | see `cloudflare-Apache-2.0.txt` |
| [Trail of Bits skills](https://github.com/trailofbits/skills) | `c8b8821` | CC-BY-SA-4.0 | Trail of Bits |
| [Anthropic skills](https://github.com/anthropics/skills), only the folders listed in `packs.json` | `719bc4d` | Apache-2.0 | see `anthropic-Apache-2.0.txt` |
| [Vercel agent skills](https://github.com/vercel-labs/agent-skills), only the folders listed in `packs.json` | `18e8440` | MIT, stated by the source without a licence file | Vercel |

Skills whose header says `source: own text` hold, in the parts named there, text written for Jarvis and nothing of these sources.

**CC BY-SA 4.0:** every skill whose header says `licence: CC-BY-SA-4.0` is a changed version of texts by Trail of Bits. Those files, and only those, may be passed on under the same licence. Nobody named here has checked or approved the skills.

## Projects studied for ideas

The plan allowed small ports from these projects. No file in Jarvis says it holds their code, and the build reports name none; the behaviour was written again. They are thanked here, and the notices stand ready in case a piece turns out to be theirs.

- MIT: [Glide](https://github.com/mzyazuan12/glide), (c) 2026 Glide contributors. [Opensky](https://github.com/saadkamal/opensky), (c) 2026 Saad Kamal and Opensky contributors. [browser-use-pi](https://github.com/browser-use/browser-use-pi), (c) 2026 Browser Use contributors. [nanoclaw](https://github.com/nanocoai/nanoclaw), (c) 2026 Gavriel. [OpenAssist](https://github.com/manikv12/OpenAssist), (c) 2025 Manik Vashith.
- For videos (`server/video`, the guides in `skills/packs/creator`), read only, nothing taken over: hyperframes (Apache-2.0), agent-video-toolkit by Digital Samba (MIT, (c) 2024), a Blender video editing skill by EL4CTEO (MIT, (c) 2026).
- Apache-2.0: [nanobrowser](https://github.com/nanobrowser/nanobrowser). [OpenLive](https://github.com/katipally/openlive), Copyright 2026 Yashwanth Reddy Katipally.

## Fonts

| Font | Package | Licence |
|---|---|---|
| Mona Sans | `@fontsource-variable/mona-sans` | OFL-1.1, Copyright 2022 The Mona Sans Project Authors, reserved font name "Mona", [github/mona-sans](https://github.com/github/mona-sans) |
| Martian Mono | `@fontsource-variable/martian-mono` | OFL-1.1, Copyright 2020 The Martian Mono Project Authors, [evilmartians/mono](https://github.com/evilmartians/mono) |

## Voice models

Downloaded on first use, not part of the source. Checked against the checksums in `server/voice/manifest.json`.

<!-- list:models -->
| Name | Files | Licence | Source |
|---|---|---|---|
| browser | hey_jarvis.onnx, smart-turn-v3.2-cpu.onnx | Apache-2.0 (LiveKit, keep NOTICE); BSD-2-Clause (Daily) | https://github.com/livekit/livekit-wakeword<br>https://huggingface.co/pipecat-ai/smart-turn-v3 |
| moonshine-base | encoder_model.ort, decoder_model_merged.ort, tokens.txt | MIT | https://huggingface.co/csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27 |
| moonshine-tiny | encoder_model.ort, decoder_model_merged.ort, tokens.txt | MIT | https://huggingface.co/csukuangfj2/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27 |
| parakeet-v3 | encoder.int8.onnx, decoder.int8.onnx, joiner.int8.onnx, tokens.txt | CC-BY-4.0 (NVIDIA, credit needed) | https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8 |
| kokoro | model.onnx, voices.bin, tokens.txt, lexicon-gb-en.txt | Apache-2.0 | https://huggingface.co/csukuangfj/kokoro-multi-lang-v1_0 |
| piper-cori | model.onnx, tokens.txt | public-domain dataset, trained from scratch | https://huggingface.co/csukuangfj/vits-piper-en_GB-cori-medium |
| hands | hand_landmarker.task | Apache-2.0 (Google MediaPipe) | https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task |
| parts | faceparsing.onnx | MIT (BiSeNet, zllrunning/face-parsing.PyTorch); trained with CelebAMask-HQ, a data set for non-commercial research | https://huggingface.co/mlboydaisuke/BiSeNet-Face-Parsing-OpenVINO |
<!-- end:models -->

Who made them: hey_jarvis by LiveKit; Smart Turn by Daily; Moonshine by Useful Sensors; Parakeet by NVIDIA; Kokoro by hexgrad; the conversions for sherpa-onnx by the k2-fsa project. The Silero voice detector (MIT, (c) 2020-present Silero Team) comes inside `@ricky0123/vad-web`.

LiveKit asks for this text:

> livekit-wakeword. Copyright 2025-2026 LiveKit, Inc. This product includes software and machine learning models developed at LiveKit, Inc. (https://livekit.io/), including the pretrained encoders livekit-wakeword-encoder-standard and livekit-wakeword-encoder-micro and the models built from them. The source code and the model weights (*.onnx, *.tflite, encoders.tar.gz) are licensed under the Apache License, Version 2.0. The models were trained in part on synthetic speech. LiveKit makes no representation about how suitable they are for any particular use; see LICENSE for the warranty disclaimer.

## Rust crates in the Windows programs

`native/bin/jarvis-hands.exe` (the screen helper) and `native/bin/jarvis.exe` (the Jarvis program) are built from these. `proc-macro2`, `quote`, `syn`, `unicode-ident` and the `*-derive`, `-macros`, `-implement` and `-interface` crates only run while building.

`native/bin/WebView2Loader.dll` is Microsoft's own file from the WebView2 SDK. It comes with this text:

> Copyright (C) Microsoft Corporation. All rights reserved. Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution. The name of Microsoft Corporation, or the names of its contributors may not be used to endorse or promote products derived from this software without specific prior written permission. THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

<!-- list:rust -->
| Name | Version | Licence | Source |
|---|---|---|---|
| itoa | 1.0.19 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/itoa/1.0.19), dtolnay/itoa |
| jpeg-encoder | 0.6.1 | (MIT OR Apache-2.0) AND IJG | [crates.io](https://crates.io/crates/jpeg-encoder/0.6.1), vstroebel/jpeg-encoder |
| memchr | 2.8.4 | Unlicense OR MIT | [crates.io](https://crates.io/crates/memchr/2.8.4), BurntSushi/memchr |
| proc-macro2 | 1.0.107 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/proc-macro2/1.0.107), dtolnay/proc-macro2 |
| quote | 1.0.47 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/quote/1.0.47), dtolnay/quote |
| serde | 1.0.230 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/serde/1.0.230), serde-rs/serde |
| serde_core | 1.0.230 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/serde_core/1.0.230), serde-rs/serde |
| serde_derive | 1.0.230 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/serde_derive/1.0.230), serde-rs/serde |
| serde_json | 1.0.157 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/serde_json/1.0.157), serde-rs/json |
| syn | 2.0.119 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/syn/2.0.119), dtolnay/syn |
| syn | 3.0.10 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/syn/3.0.10), dtolnay/syn |
| thiserror | 2.0.24 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/thiserror/2.0.24), dtolnay/thiserror |
| thiserror-impl | 2.0.24 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/thiserror-impl/2.0.24), dtolnay/thiserror |
| unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | [crates.io](https://crates.io/crates/unicode-ident/1.0.27), dtolnay/unicode-ident |
| webview2-com | 0.39.1 | MIT | [crates.io](https://crates.io/crates/webview2-com/0.39.1), wravery/webview2-rs |
| webview2-com-macros | 0.8.1 | MIT | [crates.io](https://crates.io/crates/webview2-com-macros/0.8.1), wravery/webview2-rs |
| webview2-com-sys | 0.39.1 | MIT | [crates.io](https://crates.io/crates/webview2-com-sys/0.39.1), wravery/webview2-rs |
| windows | 0.62.2 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows/0.62.2), microsoft/windows-rs |
| windows-collections | 0.3.2 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-collections/0.3.2), microsoft/windows-rs |
| windows-core | 0.62.2 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-core/0.62.2), microsoft/windows-rs |
| windows-future | 0.3.2 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-future/0.3.2), microsoft/windows-rs |
| windows-implement | 0.60.2 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-implement/0.60.2), microsoft/windows-rs |
| windows-interface | 0.59.3 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-interface/0.59.3), microsoft/windows-rs |
| windows-link | 0.2.1 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-link/0.2.1), microsoft/windows-rs |
| windows-numerics | 0.3.1 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-numerics/0.3.1), microsoft/windows-rs |
| windows-result | 0.4.1 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-result/0.4.1), microsoft/windows-rs |
| windows-strings | 0.5.1 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-strings/0.5.1), microsoft/windows-rs |
| windows-threading | 0.2.1 | MIT OR Apache-2.0 | [crates.io](https://crates.io/crates/windows-threading/0.2.1), microsoft/windows-rs |
| zmij | 1.0.23 | MIT | [crates.io](https://crates.io/crates/zmij/1.0.23), dtolnay/zmij |
<!-- end:rust -->

## npm packages that run Jarvis

Packages for other systems (Mac, Linux, ARM) are listed too; npm installs only the ones that fit.
Some carry others inside: `better-sqlite3` holds SQLite (public domain), `unpdf` holds Mozilla's PDF.js (Apache-2.0), `quickjs-emscripten` holds QuickJS (MIT), `sherpa-onnx` holds ONNX Runtime (MIT).

<!-- list:npm -->
| Name | Version | Licence | Source |
|---|---|---|---|
| @esbuild/aix-ppc64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/aix-ppc64/v/0.28.2) |
| @esbuild/android-arm | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/android-arm/v/0.28.2) |
| @esbuild/android-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/android-arm64/v/0.28.2) |
| @esbuild/android-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/android-x64/v/0.28.2) |
| @esbuild/darwin-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/darwin-arm64/v/0.28.2) |
| @esbuild/darwin-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/darwin-x64/v/0.28.2) |
| @esbuild/freebsd-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/freebsd-arm64/v/0.28.2) |
| @esbuild/freebsd-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/freebsd-x64/v/0.28.2) |
| @esbuild/linux-arm | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-arm/v/0.28.2) |
| @esbuild/linux-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-arm64/v/0.28.2) |
| @esbuild/linux-ia32 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-ia32/v/0.28.2) |
| @esbuild/linux-loong64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-loong64/v/0.28.2) |
| @esbuild/linux-mips64el | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-mips64el/v/0.28.2) |
| @esbuild/linux-ppc64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-ppc64/v/0.28.2) |
| @esbuild/linux-riscv64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-riscv64/v/0.28.2) |
| @esbuild/linux-s390x | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-s390x/v/0.28.2) |
| @esbuild/linux-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/linux-x64/v/0.28.2) |
| @esbuild/netbsd-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/netbsd-arm64/v/0.28.2) |
| @esbuild/netbsd-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/netbsd-x64/v/0.28.2) |
| @esbuild/openbsd-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/openbsd-arm64/v/0.28.2) |
| @esbuild/openbsd-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/openbsd-x64/v/0.28.2) |
| @esbuild/openharmony-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/openharmony-arm64/v/0.28.2) |
| @esbuild/sunos-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/sunos-x64/v/0.28.2) |
| @esbuild/win32-arm64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/win32-arm64/v/0.28.2) |
| @esbuild/win32-ia32 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/win32-ia32/v/0.28.2) |
| @esbuild/win32-x64 | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/@esbuild/win32-x64/v/0.28.2) |
| @fontsource-variable/martian-mono | 6.0.1 | OFL-1.1 | [npm](https://www.npmjs.com/package/@fontsource-variable/martian-mono/v/6.0.1) |
| @fontsource-variable/mona-sans | 5.3.1 | OFL-1.1 | [npm](https://www.npmjs.com/package/@fontsource-variable/mona-sans/v/5.3.1) |
| @jitl/quickjs-ffi-types | 0.32.0 | MIT | [npm](https://www.npmjs.com/package/@jitl/quickjs-ffi-types/v/0.32.0) |
| @jitl/quickjs-wasmfile-debug-asyncify | 0.32.0 | MIT | [npm](https://www.npmjs.com/package/@jitl/quickjs-wasmfile-debug-asyncify/v/0.32.0) |
| @jitl/quickjs-wasmfile-debug-sync | 0.32.0 | MIT | [npm](https://www.npmjs.com/package/@jitl/quickjs-wasmfile-debug-sync/v/0.32.0) |
| @jitl/quickjs-wasmfile-release-asyncify | 0.32.0 | MIT | [npm](https://www.npmjs.com/package/@jitl/quickjs-wasmfile-release-asyncify/v/0.32.0) |
| @jitl/quickjs-wasmfile-release-sync | 0.32.0 | MIT | [npm](https://www.npmjs.com/package/@jitl/quickjs-wasmfile-release-sync/v/0.32.0) |
| @livekit/wakeword | 2.2.0 | Apache-2.0 | [npm](https://www.npmjs.com/package/@livekit/wakeword/v/2.2.0) |
| @mediapipe/tasks-vision | 1.5.0 | Apache-2.0 | [npm](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.5.0) |
| @mixmark-io/domino | 2.3.0 | (BSD-2-Clause AND MIT) | [npm](https://www.npmjs.com/package/@mixmark-io/domino/v/2.3.0) |
| @modelcontextprotocol/client | 2.6.0 | Apache-2.0 | [npm](https://www.npmjs.com/package/@modelcontextprotocol/client/v/2.6.0) |
| @modelcontextprotocol/core | 2.6.0 | Apache-2.0 | [npm](https://www.npmjs.com/package/@modelcontextprotocol/core/v/2.6.0) |
| @napi-rs/keyring | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring/v/2.1.3) |
| @napi-rs/keyring-darwin-arm64 | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-darwin-arm64/v/2.1.3) |
| @napi-rs/keyring-darwin-x64 | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-darwin-x64/v/2.1.3) |
| @napi-rs/keyring-freebsd-x64 | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-freebsd-x64/v/2.1.3) |
| @napi-rs/keyring-linux-arm-gnueabihf | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-linux-arm-gnueabihf/v/2.1.3) |
| @napi-rs/keyring-linux-arm64-gnu | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-linux-arm64-gnu/v/2.1.3) |
| @napi-rs/keyring-linux-arm64-musl | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-linux-arm64-musl/v/2.1.3) |
| @napi-rs/keyring-linux-riscv64-gnu | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-linux-riscv64-gnu/v/2.1.3) |
| @napi-rs/keyring-linux-x64-gnu | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-linux-x64-gnu/v/2.1.3) |
| @napi-rs/keyring-linux-x64-musl | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-linux-x64-musl/v/2.1.3) |
| @napi-rs/keyring-win32-arm64-msvc | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-win32-arm64-msvc/v/2.1.3) |
| @napi-rs/keyring-win32-ia32-msvc | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-win32-ia32-msvc/v/2.1.3) |
| @napi-rs/keyring-win32-x64-msvc | 2.1.3 | MIT | [npm](https://www.npmjs.com/package/@napi-rs/keyring-win32-x64-msvc/v/2.1.3) |
| @nodable/entities | 3.1.0 | MIT | [npm](https://www.npmjs.com/package/@nodable/entities/v/3.1.0) |
| @nodelib/fs.scandir | 2.1.5 | MIT | [npm](https://www.npmjs.com/package/@nodelib/fs.scandir/v/2.1.5) |
| @nodelib/fs.stat | 2.0.5 | MIT | [npm](https://www.npmjs.com/package/@nodelib/fs.stat/v/2.0.5) |
| @nodelib/fs.walk | 1.2.8 | MIT | [npm](https://www.npmjs.com/package/@nodelib/fs.walk/v/1.2.8) |
| @opentelemetry/api | 1.9.1 | Apache-2.0 | [npm](https://www.npmjs.com/package/@opentelemetry/api/v/1.9.1) |
| @oxc-project/types | 0.164.0 | MIT | [npm](https://www.npmjs.com/package/@oxc-project/types/v/0.164.0) |
| @phosphor-icons/react | 2.1.10 | MIT | [npm](https://www.npmjs.com/package/@phosphor-icons/react/v/2.1.10) |
| @pinojs/redact | 0.4.0 | MIT | [npm](https://www.npmjs.com/package/@pinojs/redact/v/0.4.0) |
| @protobufjs/aspromise | 1.1.2 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/aspromise/v/1.1.2) |
| @protobufjs/base64 | 1.1.2 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/base64/v/1.1.2) |
| @protobufjs/codegen | 2.0.5 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/codegen/v/2.0.5) |
| @protobufjs/eventemitter | 1.1.1 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/eventemitter/v/1.1.1) |
| @protobufjs/fetch | 1.1.1 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/fetch/v/1.1.1) |
| @protobufjs/float | 1.0.2 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/float/v/1.0.2) |
| @protobufjs/path | 1.1.2 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/path/v/1.1.2) |
| @protobufjs/pool | 1.1.0 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/pool/v/1.1.0) |
| @protobufjs/utf8 | 1.1.2 | BSD-3-Clause | [npm](https://www.npmjs.com/package/@protobufjs/utf8/v/1.1.2) |
| @radix-ui/react-compose-refs | 1.1.7 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-compose-refs/v/1.1.7) |
| @radix-ui/react-context | 1.3.2 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-context/v/1.3.2) |
| @radix-ui/react-dialog | 1.3.6 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-dialog/v/1.3.6) |
| @radix-ui/react-dismissable-layer | 1.2.5 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-dismissable-layer/v/1.2.5) |
| @radix-ui/react-focus-guards | 1.2.2 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-focus-guards/v/1.2.2) |
| @radix-ui/react-focus-scope | 1.3.5 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-focus-scope/v/1.3.5) |
| @radix-ui/react-id | 1.1.7 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-id/v/1.1.7) |
| @radix-ui/react-portal | 1.3.1 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-portal/v/1.3.1) |
| @radix-ui/react-presence | 1.1.15 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-presence/v/1.1.15) |
| @radix-ui/react-primitive | 2.2.4 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-primitive/v/2.2.4) |
| @radix-ui/react-slot | 1.5.4 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-slot/v/1.5.4) |
| @radix-ui/react-use-callback-ref | 1.1.7 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-use-callback-ref/v/1.1.7) |
| @radix-ui/react-use-controllable-state | 1.3.4 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-use-controllable-state/v/1.3.4) |
| @radix-ui/react-use-effect-event | 0.0.7 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-use-effect-event/v/0.0.7) |
| @radix-ui/react-use-layout-effect | 1.1.6 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/react-use-layout-effect/v/1.1.6) |
| @radix-ui/utils | 0.0.6 | MIT | [npm](https://www.npmjs.com/package/@radix-ui/utils/v/0.0.6) |
| @ricky0123/vad-web | 0.0.31 | ISC | [npm](https://www.npmjs.com/package/@ricky0123/vad-web/v/0.0.31) |
| @rolldown/binding-android-arm-eabi | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-android-arm-eabi/v/1.6.0) |
| @rolldown/binding-android-arm64 | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-android-arm64/v/1.6.0) |
| @rolldown/binding-darwin-arm64 | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-darwin-arm64/v/1.6.0) |
| @rolldown/binding-darwin-x64 | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-darwin-x64/v/1.6.0) |
| @rolldown/binding-freebsd-x64 | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-freebsd-x64/v/1.6.0) |
| @rolldown/binding-linux-arm-gnueabihf | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-linux-arm-gnueabihf/v/1.6.0) |
| @rolldown/binding-linux-arm64-gnu | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-linux-arm64-gnu/v/1.6.0) |
| @rolldown/binding-linux-arm64-musl | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-linux-arm64-musl/v/1.6.0) |
| @rolldown/binding-linux-ppc64-gnu | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-linux-ppc64-gnu/v/1.6.0) |
| @rolldown/binding-linux-s390x-gnu | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-linux-s390x-gnu/v/1.6.0) |
| @rolldown/binding-linux-x64-gnu | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-linux-x64-gnu/v/1.6.0) |
| @rolldown/binding-linux-x64-musl | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-linux-x64-musl/v/1.6.0) |
| @rolldown/binding-openharmony-arm64 | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-openharmony-arm64/v/1.6.0) |
| @rolldown/binding-wasm32-wasi | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-wasm32-wasi/v/1.6.0) |
| @rolldown/binding-win32-arm64-msvc | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-win32-arm64-msvc/v/1.6.0) |
| @rolldown/binding-win32-x64-msvc | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/@rolldown/binding-win32-x64-msvc/v/1.6.0) |
| @rolldown/pluginutils | 1.1.2 | MIT | [npm](https://www.npmjs.com/package/@rolldown/pluginutils/v/1.1.2) |
| @sindresorhus/df | 1.0.1 | MIT | [npm](https://www.npmjs.com/package/@sindresorhus/df/v/1.0.1) |
| @sindresorhus/df | 3.1.1 | MIT | [npm](https://www.npmjs.com/package/@sindresorhus/df/v/3.1.1) |
| @sindresorhus/merge-streams | 2.3.0 | MIT | [npm](https://www.npmjs.com/package/@sindresorhus/merge-streams/v/2.3.0) |
| @stroncium/procfs | 1.2.1 | CC0-1.0 | [npm](https://www.npmjs.com/package/@stroncium/procfs/v/1.2.1) |
| @types/node | 22.20.8 | MIT | [npm](https://www.npmjs.com/package/@types/node/v/22.20.8) |
| @vitejs/plugin-react | 6.4.0 | MIT | [npm](https://www.npmjs.com/package/@vitejs/plugin-react/v/6.4.0) |
| @xmldom/xmldom | 0.9.12 | MIT | [npm](https://www.npmjs.com/package/@xmldom/xmldom/v/0.9.12) |
| @zone-eu/mailsplit | 5.4.33 | (MIT OR EUPL-1.1+) | [npm](https://www.npmjs.com/package/@zone-eu/mailsplit/v/5.4.33) |
| anynum | 1.0.1 | MIT | [npm](https://www.npmjs.com/package/anynum/v/1.0.1) |
| atomic-sleep | 1.0.0 | MIT | [npm](https://www.npmjs.com/package/atomic-sleep/v/1.0.0) |
| better-sqlite3 | 13.2.0 | MIT | [npm](https://www.npmjs.com/package/better-sqlite3/v/13.2.0) |
| boolbase | 2.0.0 | ISC | [npm](https://www.npmjs.com/package/boolbase/v/2.0.0) |
| braces | 3.0.3 | MIT | [npm](https://www.npmjs.com/package/braces/v/3.0.3) |
| chrono-node | 2.10.3 | MIT | [npm](https://www.npmjs.com/package/chrono-node/v/2.10.3) |
| chunkify | 5.0.0 | MIT | [npm](https://www.npmjs.com/package/chunkify/v/5.0.0) |
| cmdk | 1.1.1 | MIT | [npm](https://www.npmjs.com/package/cmdk/v/1.1.1) |
| commander | 12.1.0 | MIT | [npm](https://www.npmjs.com/package/commander/v/12.1.0) |
| croner | 11.2.1 | MIT | [npm](https://www.npmjs.com/package/croner/v/11.2.1) |
| cross-spawn | 7.1.2 | MIT | [npm](https://www.npmjs.com/package/cross-spawn/v/7.1.2) |
| css-select | 7.0.0 | BSD-2-Clause | [npm](https://www.npmjs.com/package/css-select/v/7.0.0) |
| css-what | 8.1.0 | BSD-2-Clause | [npm](https://www.npmjs.com/package/css-what/v/8.1.0) |
| cssomnom | 0.1.12 | Apache-2.0 | [npm](https://www.npmjs.com/package/cssomnom/v/0.1.12) |
| defuddle | 0.19.13 | MIT | [npm](https://www.npmjs.com/package/defuddle/v/0.19.13) |
| detect-libc | 2.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/detect-libc/v/2.1.2) |
| detect-node-es | 1.1.0 | MIT | [npm](https://www.npmjs.com/package/detect-node-es/v/1.1.0) |
| dom-serializer | 3.2.0 | MIT | [npm](https://www.npmjs.com/package/dom-serializer/v/3.2.0) |
| domelementtype | 2.3.0 | BSD-2-Clause | [npm](https://www.npmjs.com/package/domelementtype/v/2.3.0) |
| domelementtype | 3.0.0 | BSD-2-Clause | [npm](https://www.npmjs.com/package/domelementtype/v/3.0.0) |
| domhandler | 5.0.3 | BSD-2-Clause | [npm](https://www.npmjs.com/package/domhandler/v/5.0.3) |
| domhandler | 6.0.1 | BSD-2-Clause | [npm](https://www.npmjs.com/package/domhandler/v/6.0.1) |
| domutils | 4.1.2 | BSD-2-Clause | [npm](https://www.npmjs.com/package/domutils/v/4.1.2) |
| encoding-japanese | 2.5.0 | MIT | [npm](https://www.npmjs.com/package/encoding-japanese/v/2.5.0) |
| end-of-stream | 1.4.5 | MIT | [npm](https://www.npmjs.com/package/end-of-stream/v/1.4.5) |
| entities | 7.0.1 | BSD-2-Clause | [npm](https://www.npmjs.com/package/entities/v/7.0.1) |
| entities | 9.0.0 | BSD-2-Clause | [npm](https://www.npmjs.com/package/entities/v/9.0.0) |
| esbuild | 0.28.2 | MIT | [npm](https://www.npmjs.com/package/esbuild/v/0.28.2) |
| eventsource | 3.0.7 | MIT | [npm](https://www.npmjs.com/package/eventsource/v/3.0.7) |
| eventsource-parser | 3.1.1 | MIT | [npm](https://www.npmjs.com/package/eventsource-parser/v/3.1.1) |
| execa | 2.1.0 | MIT | [npm](https://www.npmjs.com/package/execa/v/2.1.0) |
| fast-glob | 3.3.3 | MIT | [npm](https://www.npmjs.com/package/fast-glob/v/3.3.3) |
| fast-xml-builder | 1.3.4 | MIT | [npm](https://www.npmjs.com/package/fast-xml-builder/v/1.3.4) |
| fast-xml-parser | 5.12.2 | MIT | [npm](https://www.npmjs.com/package/fast-xml-parser/v/5.12.2) |
| fastq | 1.20.5 | ISC | [npm](https://www.npmjs.com/package/fastq/v/1.20.5) |
| fdir | 6.5.0 | MIT | [npm](https://www.npmjs.com/package/fdir/v/6.5.0) |
| fill-range | 7.1.1 | MIT | [npm](https://www.npmjs.com/package/fill-range/v/7.1.1) |
| flatbuffers | 25.9.23 | Apache-2.0 | [npm](https://www.npmjs.com/package/flatbuffers/v/25.9.23) |
| fsevents | 2.3.3 | MIT | [npm](https://www.npmjs.com/package/fsevents/v/2.3.3) |
| get-nonce | 1.0.1 | MIT | [npm](https://www.npmjs.com/package/get-nonce/v/1.0.1) |
| get-stream | 5.2.0 | MIT | [npm](https://www.npmjs.com/package/get-stream/v/5.2.0) |
| glob-parent | 5.1.2 | ISC | [npm](https://www.npmjs.com/package/glob-parent/v/5.1.2) |
| globby | 14.1.0 | MIT | [npm](https://www.npmjs.com/package/globby/v/14.1.0) |
| guid-typescript | 1.0.9 | ISC | [npm](https://www.npmjs.com/package/guid-typescript/v/1.0.9) |
| html-escaper | 3.0.3 | MIT | [npm](https://www.npmjs.com/package/html-escaper/v/3.0.3) |
| htmlparser2 | 10.1.0 | MIT | [npm](https://www.npmjs.com/package/htmlparser2/v/10.1.0) |
| ical.js | 2.2.1 | MPL-2.0 | [npm](https://www.npmjs.com/package/ical.js/v/2.2.1) |
| iconv-lite | 0.7.3 | MIT | [npm](https://www.npmjs.com/package/iconv-lite/v/0.7.3) |
| ignore | 7.0.18 | MIT | [npm](https://www.npmjs.com/package/ignore/v/7.0.18) |
| imapflow | 2.15.2 | MIT | [npm](https://www.npmjs.com/package/imapflow/v/2.15.2) |
| ip-address | 10.7.8 | MIT | [npm](https://www.npmjs.com/package/ip-address/v/10.7.8) |
| is-docker | 3.0.0 | MIT | [npm](https://www.npmjs.com/package/is-docker/v/3.0.0) |
| is-extglob | 2.1.1 | MIT | [npm](https://www.npmjs.com/package/is-extglob/v/2.1.1) |
| is-glob | 4.0.3 | MIT | [npm](https://www.npmjs.com/package/is-glob/v/4.0.3) |
| is-inside-container | 1.0.0 | MIT | [npm](https://www.npmjs.com/package/is-inside-container/v/1.0.0) |
| is-number | 7.0.0 | MIT | [npm](https://www.npmjs.com/package/is-number/v/7.0.0) |
| is-path-inside | 4.0.0 | MIT | [npm](https://www.npmjs.com/package/is-path-inside/v/4.0.0) |
| is-stream | 2.0.1 | MIT | [npm](https://www.npmjs.com/package/is-stream/v/2.0.1) |
| is-unsafe | 2.0.4 | MIT | [npm](https://www.npmjs.com/package/is-unsafe/v/2.0.4) |
| is-wsl | 3.1.1 | MIT | [npm](https://www.npmjs.com/package/is-wsl/v/3.1.1) |
| isexe | 2.0.0 | ISC | [npm](https://www.npmjs.com/package/isexe/v/2.0.0) |
| jose | 6.3.1 | MIT | [npm](https://www.npmjs.com/package/jose/v/6.3.1) |
| libbase64 | 1.4.1 | MIT | [npm](https://www.npmjs.com/package/libbase64/v/1.4.1) |
| libmime | 5.6.5 | MIT | [npm](https://www.npmjs.com/package/libmime/v/5.6.5) |
| libqp | 3.0.2 | MIT | [npm](https://www.npmjs.com/package/libqp/v/3.0.2) |
| lightningcss | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss/v/1.33.0) |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-android-arm64/v/1.33.0) |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-darwin-arm64/v/1.33.0) |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-darwin-x64/v/1.33.0) |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-freebsd-x64/v/1.33.0) |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-linux-arm-gnueabihf/v/1.33.0) |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-linux-arm64-gnu/v/1.33.0) |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-linux-arm64-musl/v/1.33.0) |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-linux-x64-gnu/v/1.33.0) |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-linux-x64-musl/v/1.33.0) |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-win32-arm64-msvc/v/1.33.0) |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | [npm](https://www.npmjs.com/package/lightningcss-win32-x64-msvc/v/1.33.0) |
| linkedom | 0.18.15 | ISC | [npm](https://www.npmjs.com/package/linkedom/v/0.18.15) |
| long | 5.3.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/long/v/5.3.2) |
| marked | 18.4.4 | MIT | [npm](https://www.npmjs.com/package/marked/v/18.4.4) |
| mathml-to-latex | 1.8.0 | MIT | [npm](https://www.npmjs.com/package/mathml-to-latex/v/1.8.0) |
| merge-stream | 2.0.0 | MIT | [npm](https://www.npmjs.com/package/merge-stream/v/2.0.0) |
| merge2 | 1.4.1 | MIT | [npm](https://www.npmjs.com/package/merge2/v/1.4.1) |
| micromatch | 4.0.8 | MIT | [npm](https://www.npmjs.com/package/micromatch/v/4.0.8) |
| mimic-fn | 2.1.0 | MIT | [npm](https://www.npmjs.com/package/mimic-fn/v/2.1.0) |
| mount-point | 3.0.0 | MIT | [npm](https://www.npmjs.com/package/mount-point/v/3.0.0) |
| move-file | 4.1.0 | MIT | [npm](https://www.npmjs.com/package/move-file/v/4.1.0) |
| nanoid | 3.3.20 | MIT | [npm](https://www.npmjs.com/package/nanoid/v/3.3.20) |
| napi-windows-process-start-time | 0.1.0 | MIT | [npm](https://www.npmjs.com/package/napi-windows-process-start-time/v/0.1.0) |
| node-addon-api | 8.9.2 | MIT | [npm](https://www.npmjs.com/package/node-addon-api/v/8.9.2) |
| nodemailer | 11.4.1 | MIT-0 | [npm](https://www.npmjs.com/package/nodemailer/v/11.4.1) |
| npm-run-path | 3.1.0 | MIT | [npm](https://www.npmjs.com/package/npm-run-path/v/3.1.0) |
| nth-check | 3.0.1 | BSD-2-Clause | [npm](https://www.npmjs.com/package/nth-check/v/3.0.1) |
| on-exit-leak-free | 2.1.2 | MIT | [npm](https://www.npmjs.com/package/on-exit-leak-free/v/2.1.2) |
| once | 1.4.0 | ISC | [npm](https://www.npmjs.com/package/once/v/1.4.0) |
| onetime | 5.1.2 | MIT | [npm](https://www.npmjs.com/package/onetime/v/5.1.2) |
| onnxruntime-common | 1.31.1 | MIT | [npm](https://www.npmjs.com/package/onnxruntime-common/v/1.31.1) |
| onnxruntime-web | 1.31.1 | MIT | [npm](https://www.npmjs.com/package/onnxruntime-web/v/1.31.1) |
| os-homedir | 1.0.2 | MIT | [npm](https://www.npmjs.com/package/os-homedir/v/1.0.2) |
| p-finally | 2.0.1 | MIT | [npm](https://www.npmjs.com/package/p-finally/v/2.0.1) |
| p-map | 7.1.2 | MIT | [npm](https://www.npmjs.com/package/p-map/v/7.1.2) |
| path-expression-matcher | 1.6.2 | MIT | [npm](https://www.npmjs.com/package/path-expression-matcher/v/1.6.2) |
| path-key | 3.1.1 | MIT | [npm](https://www.npmjs.com/package/path-key/v/3.1.1) |
| path-type | 6.0.0 | MIT | [npm](https://www.npmjs.com/package/path-type/v/6.0.0) |
| phonemizer | 1.2.1 | Apache-2.0 | [npm](https://www.npmjs.com/package/phonemizer/v/1.2.1) |
| picocolors | 1.1.1 | ISC | [npm](https://www.npmjs.com/package/picocolors/v/1.1.1) |
| picomatch | 2.3.2 | MIT | [npm](https://www.npmjs.com/package/picomatch/v/2.3.2) |
| picomatch | 4.0.7 | MIT | [npm](https://www.npmjs.com/package/picomatch/v/4.0.7) |
| pify | 2.3.0 | MIT | [npm](https://www.npmjs.com/package/pify/v/2.3.0) |
| pinkie | 2.0.4 | MIT | [npm](https://www.npmjs.com/package/pinkie/v/2.0.4) |
| pinkie-promise | 2.0.1 | MIT | [npm](https://www.npmjs.com/package/pinkie-promise/v/2.0.1) |
| pino | 10.3.1 | MIT | [npm](https://www.npmjs.com/package/pino/v/10.3.1) |
| pino-abstract-transport | 3.0.0 | MIT | [npm](https://www.npmjs.com/package/pino-abstract-transport/v/3.0.0) |
| pino-std-serializers | 7.1.0 | MIT | [npm](https://www.npmjs.com/package/pino-std-serializers/v/7.1.0) |
| pkce-challenge | 5.0.2 | MIT | [npm](https://www.npmjs.com/package/pkce-challenge/v/5.0.2) |
| platform | 1.3.6 | MIT | [npm](https://www.npmjs.com/package/platform/v/1.3.6) |
| playwright-core | 1.66.1 | Apache-2.0 | [npm](https://www.npmjs.com/package/playwright-core/v/1.66.1) |
| postcss | 8.5.35 | MIT | [npm](https://www.npmjs.com/package/postcss/v/8.5.35) |
| powershell-utils | 0.1.0 | MIT | [npm](https://www.npmjs.com/package/powershell-utils/v/0.1.0) |
| powershell-utils | 0.2.1 | MIT | [npm](https://www.npmjs.com/package/powershell-utils/v/0.2.1) |
| process-warning | 5.1.1 | MIT | [npm](https://www.npmjs.com/package/process-warning/v/5.1.1) |
| protobufjs | 7.6.6 | BSD-3-Clause | [npm](https://www.npmjs.com/package/protobufjs/v/7.6.6) |
| pump | 3.0.4 | MIT | [npm](https://www.npmjs.com/package/pump/v/3.0.4) |
| queue-microtask | 1.2.3 | MIT | [npm](https://www.npmjs.com/package/queue-microtask/v/1.2.3) |
| quick-format-unescaped | 4.0.4 | MIT | [npm](https://www.npmjs.com/package/quick-format-unescaped/v/4.0.4) |
| quickjs-emscripten | 0.32.0 | MIT | [npm](https://www.npmjs.com/package/quickjs-emscripten/v/0.32.0) |
| quickjs-emscripten-core | 0.32.0 | MIT | [npm](https://www.npmjs.com/package/quickjs-emscripten-core/v/0.32.0) |
| react | 19.3.1 | MIT | [npm](https://www.npmjs.com/package/react/v/19.3.1) |
| react-dom | 19.3.1 | MIT | [npm](https://www.npmjs.com/package/react-dom/v/19.3.1) |
| react-remove-scroll | 2.7.2 | MIT | [npm](https://www.npmjs.com/package/react-remove-scroll/v/2.7.2) |
| react-remove-scroll-bar | 2.3.9 | MIT | [npm](https://www.npmjs.com/package/react-remove-scroll-bar/v/2.3.9) |
| react-style-singleton | 2.2.3 | MIT | [npm](https://www.npmjs.com/package/react-style-singleton/v/2.2.3) |
| real-require | 0.2.0 | MIT | [npm](https://www.npmjs.com/package/real-require/v/0.2.0) |
| real-require | 1.0.0 | MIT | [npm](https://www.npmjs.com/package/real-require/v/1.0.0) |
| reusify | 1.1.0 | MIT | [npm](https://www.npmjs.com/package/reusify/v/1.1.0) |
| rolldown | 1.6.0 | MIT | [npm](https://www.npmjs.com/package/rolldown/v/1.6.0) |
| run-parallel | 1.2.0 | MIT | [npm](https://www.npmjs.com/package/run-parallel/v/1.2.0) |
| safe-stable-stringify | 2.5.0 | MIT | [npm](https://www.npmjs.com/package/safe-stable-stringify/v/2.5.0) |
| safer-buffer | 2.1.2 | MIT | [npm](https://www.npmjs.com/package/safer-buffer/v/2.1.2) |
| scheduler | 0.28.0 | MIT | [npm](https://www.npmjs.com/package/scheduler/v/0.28.0) |
| shebang-command | 2.0.0 | MIT | [npm](https://www.npmjs.com/package/shebang-command/v/2.0.0) |
| shebang-regex | 3.0.0 | MIT | [npm](https://www.npmjs.com/package/shebang-regex/v/3.0.0) |
| sherpa-onnx-darwin-arm64 | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-darwin-arm64/v/2.0.4) |
| sherpa-onnx-darwin-x64 | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-darwin-x64/v/2.0.4) |
| sherpa-onnx-linux-arm64 | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-linux-arm64/v/2.0.4) |
| sherpa-onnx-linux-x64 | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-linux-x64/v/2.0.4) |
| sherpa-onnx-node | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-node/v/2.0.4) |
| sherpa-onnx-win-arm64 | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-win-arm64/v/2.0.4) |
| sherpa-onnx-win-ia32 | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-win-ia32/v/2.0.4) |
| sherpa-onnx-win-x64 | 2.0.4 | Apache-2.0 | [npm](https://www.npmjs.com/package/sherpa-onnx-win-x64/v/2.0.4) |
| signal-exit | 3.0.7 | ISC | [npm](https://www.npmjs.com/package/signal-exit/v/3.0.7) |
| slash | 5.1.0 | MIT | [npm](https://www.npmjs.com/package/slash/v/5.1.0) |
| smart-buffer | 4.2.0 | MIT | [npm](https://www.npmjs.com/package/smart-buffer/v/4.2.0) |
| socks | 2.8.11 | MIT | [npm](https://www.npmjs.com/package/socks/v/2.8.11) |
| sonic-boom | 4.2.1 | MIT | [npm](https://www.npmjs.com/package/sonic-boom/v/4.2.1) |
| source-map-js | 1.3.0 | BSD-3-Clause | [npm](https://www.npmjs.com/package/source-map-js/v/1.3.0) |
| split2 | 4.2.0 | ISC | [npm](https://www.npmjs.com/package/split2/v/4.2.0) |
| strip-final-newline | 2.0.0 | MIT | [npm](https://www.npmjs.com/package/strip-final-newline/v/2.0.0) |
| strnum | 2.5.1 | MIT | [npm](https://www.npmjs.com/package/strnum/v/2.5.1) |
| systeminformation | 6.5.1 | MIT | [npm](https://www.npmjs.com/package/systeminformation/v/6.5.1) |
| temml | 0.13.5 | MIT | [npm](https://www.npmjs.com/package/temml/v/0.13.5) |
| thread-stream | 4.2.1 | MIT | [npm](https://www.npmjs.com/package/thread-stream/v/4.2.1) |
| three | 0.188.0 | MIT | [npm](https://www.npmjs.com/package/three/v/0.188.0) |
| tinyglobby | 0.2.17 | MIT | [npm](https://www.npmjs.com/package/tinyglobby/v/0.2.17) |
| to-regex-range | 5.0.1 | MIT | [npm](https://www.npmjs.com/package/to-regex-range/v/5.0.1) |
| trash | 10.1.1 | MIT | [npm](https://www.npmjs.com/package/trash/v/10.1.1) |
| tslib | 2.9.1 | 0BSD | [npm](https://www.npmjs.com/package/tslib/v/2.9.1) |
| tsx | 4.23.16 | MIT | [npm](https://www.npmjs.com/package/tsx/v/4.23.16) |
| turndown | 7.2.5 | MIT | [npm](https://www.npmjs.com/package/turndown/v/7.2.5) |
| uhyphen | 0.2.0 | ISC | [npm](https://www.npmjs.com/package/uhyphen/v/0.2.0) |
| undici-types | 6.21.0 | MIT | [npm](https://www.npmjs.com/package/undici-types/v/6.21.0) |
| unicorn-magic | 0.3.0 | MIT | [npm](https://www.npmjs.com/package/unicorn-magic/v/0.3.0) |
| unpdf | 3.1.0 | MIT | [npm](https://www.npmjs.com/package/unpdf/v/3.1.0) |
| use-callback-ref | 1.3.3 | MIT | [npm](https://www.npmjs.com/package/use-callback-ref/v/1.3.3) |
| use-sidecar | 1.1.3 | MIT | [npm](https://www.npmjs.com/package/use-sidecar/v/1.1.3) |
| user-home | 2.0.0 | MIT | [npm](https://www.npmjs.com/package/user-home/v/2.0.0) |
| vite | 8.4.6 | MIT | [npm](https://www.npmjs.com/package/vite/v/8.4.6) |
| which | 2.0.2 | ISC | [npm](https://www.npmjs.com/package/which/v/2.0.2) |
| wrappy | 1.0.2 | ISC | [npm](https://www.npmjs.com/package/wrappy/v/1.0.2) |
| ws | 8.23.4 | MIT | [npm](https://www.npmjs.com/package/ws/v/8.23.4) |
| wsl-utils | 0.4.0 | MIT | [npm](https://www.npmjs.com/package/wsl-utils/v/0.4.0) |
| xdg-basedir | 4.0.0 | MIT | [npm](https://www.npmjs.com/package/xdg-basedir/v/4.0.0) |
| xdg-trashdir | 3.1.0 | MIT | [npm](https://www.npmjs.com/package/xdg-trashdir/v/3.1.0) |
| xml-naming | 0.3.1 | MIT | [npm](https://www.npmjs.com/package/xml-naming/v/0.3.1) |
| zod | 4.6.7 | MIT | [npm](https://www.npmjs.com/package/zod/v/4.6.7) |
| zustand | 5.1.1 | MIT | [npm](https://www.npmjs.com/package/zustand/v/5.1.1) |
<!-- end:npm -->

## npm packages used only to check the code

Not needed by a running Jarvis.

<!-- list:npm-dev -->
| Name | Version | Licence | Source |
|---|---|---|---|
| @dimforge/rapier3d-compat | 0.21.0 | Apache-2.0 | [npm](https://www.npmjs.com/package/@dimforge/rapier3d-compat/v/0.21.0) |
| @tweenjs/tween.js | 23.1.3 | MIT | [npm](https://www.npmjs.com/package/@tweenjs/tween.js/v/23.1.3) |
| @types/better-sqlite3 | 9.6.0 | MIT | [npm](https://www.npmjs.com/package/@types/better-sqlite3/v/9.6.0) |
| @types/react | 19.3.4 | MIT | [npm](https://www.npmjs.com/package/@types/react/v/19.3.4) |
| @types/react-dom | 19.3.0 | MIT | [npm](https://www.npmjs.com/package/@types/react-dom/v/19.3.0) |
| @types/stats.js | 0.17.4 | MIT | [npm](https://www.npmjs.com/package/@types/stats.js/v/0.17.4) |
| @types/three | 0.188.0 | MIT | [npm](https://www.npmjs.com/package/@types/three/v/0.188.0) |
| @types/webxr | 0.5.24 | MIT | [npm](https://www.npmjs.com/package/@types/webxr/v/0.5.24) |
| @types/ws | 8.18.2 | MIT | [npm](https://www.npmjs.com/package/@types/ws/v/8.18.2) |
| @typescript/typescript-aix-ppc64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-aix-ppc64/v/7.1.2) |
| @typescript/typescript-android-arm64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-android-arm64/v/7.1.2) |
| @typescript/typescript-darwin-arm64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-darwin-arm64/v/7.1.2) |
| @typescript/typescript-darwin-x64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-darwin-x64/v/7.1.2) |
| @typescript/typescript-freebsd-arm64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-freebsd-arm64/v/7.1.2) |
| @typescript/typescript-freebsd-x64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-freebsd-x64/v/7.1.2) |
| @typescript/typescript-linux-arm | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-arm/v/7.1.2) |
| @typescript/typescript-linux-arm64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-arm64/v/7.1.2) |
| @typescript/typescript-linux-loong64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-loong64/v/7.1.2) |
| @typescript/typescript-linux-mips64el | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-mips64el/v/7.1.2) |
| @typescript/typescript-linux-ppc64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-ppc64/v/7.1.2) |
| @typescript/typescript-linux-riscv64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-riscv64/v/7.1.2) |
| @typescript/typescript-linux-s390x | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-s390x/v/7.1.2) |
| @typescript/typescript-linux-x64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-linux-x64/v/7.1.2) |
| @typescript/typescript-netbsd-arm64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-netbsd-arm64/v/7.1.2) |
| @typescript/typescript-netbsd-x64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-netbsd-x64/v/7.1.2) |
| @typescript/typescript-openbsd-arm64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-openbsd-arm64/v/7.1.2) |
| @typescript/typescript-openbsd-x64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-openbsd-x64/v/7.1.2) |
| @typescript/typescript-sunos-x64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-sunos-x64/v/7.1.2) |
| @typescript/typescript-win32-arm64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-win32-arm64/v/7.1.2) |
| @typescript/typescript-win32-x64 | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/@typescript/typescript-win32-x64/v/7.1.2) |
| csstype | 3.2.4 | MIT | [npm](https://www.npmjs.com/package/csstype/v/3.2.4) |
| fflate | 0.8.4 | MIT | [npm](https://www.npmjs.com/package/fflate/v/0.8.4) |
| meshoptimizer | 1.1.1 | MIT | [npm](https://www.npmjs.com/package/meshoptimizer/v/1.1.1) |
| typescript | 7.1.2 | Apache-2.0 | [npm](https://www.npmjs.com/package/typescript/v/7.1.2) |
<!-- end:npm-dev -->

## Standard texts

**MIT.** Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

**ISC** (vad-web: (c) 2022-present ricky0123). Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

**BSD-2-Clause** (Smart Turn and pipecat: Copyright (c) 2024-2025, Daily). Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer. 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution. THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

**Apache-2.0**: https://www.apache.org/licenses/LICENSE-2.0 (also in `node_modules/@livekit/wakeword/LICENSE`). **MPL-2.0**: https://www.mozilla.org/MPL/2.0/. **CC-BY-4.0**: https://creativecommons.org/licenses/by/4.0/legalcode. **GPL-3.0**: https://www.gnu.org/licenses/gpl-3.0.html. **OFL-1.1**: https://openfontlicense.org.
