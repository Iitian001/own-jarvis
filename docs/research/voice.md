# Track "voice" (DRAFT, in progress)
Early decision: browser = mic, AEC, Silero VAD, LiveKit wake word, Smart Turn, playback. Node = speech-to-text and text-to-speech through sherpa-onnx-node 2.0.4.
Voice: Kokoro-82M bm_george (Apache-2.0). STT: moonshine-base (default), parakeet-v3 (better, 640 MB). Fallback: moonshine-tiny + Piper cori.
Working lab: /tmp/claude-0/s/764899734250/scratchpad/lab/voice (src, app); logs in out/ (job1, job2, tts-clean, loop-on).
