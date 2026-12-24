cd "$(dirname "$0")/.."
while ! grep -q DONE1 out/job1.log; do sleep 2; done
node src/make-corpus.mjs 2>&1 | grep -v WARN
for m in moonshine-tiny moonshine-base parakeet-unified parakeet-v3 nemotron-160; do timeout 420 node src/asr-bench.mjs $m 4 2>&1 | tail -40; done
echo DONE2
