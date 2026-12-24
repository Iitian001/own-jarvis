cd "$(dirname "$0")/.."
for e in "piper-nem 4" "piper-cori 4" "kitten-mini 4" "supertonic3 4" "pocket 4" "kokoro-fp32 4" "kokoro-fp32 2" "kokoro-int8 2"; do timeout 240 node src/tts-bench.mjs $e 2>&1 | grep -v WARN | tail -5 | cut -c1-300; done
echo DONE1
