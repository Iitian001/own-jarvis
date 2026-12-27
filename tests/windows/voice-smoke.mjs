// Runs from the repo root on a real machine: "node tests/windows/voice-smoke.mjs". Downloads the light voice (about 125 MB, checksums checked) into a
// folder with a space and an accent, loads the native speech engines, says a sentence and hears it back. Exits non-zero on failure.
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (!process.execArgv.includes('tsx')) { const r = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url)], { stdio: 'inherit' }); process.exit(r.status ?? 1); }
const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
const { ModelStore } = await import('../../server/voice/models.ts'), { EngineHost } = await import('../../server/voice/engine-host.ts'), { isEcho } = await import('../../server/voice/wake-text.ts');
const { announce, hide, lastWords, Tally } = await import('./lib/laptop.ts'), tally = new Tally('voice-smoke.mjs'); lastWords(tally, () => h?.close()); // h is two lines down: before that nothing is loaded
announce('voice-smoke.mjs', { about: 'a few minutes', does: 'I download the light voice (about 125 MB) into a folder of my own, load the speech engines, say one sentence into memory and hear it back from there. No sound is played and the microphone is not used.', hands: false });
const dir = process.env.JARVIS_MODELS ?? path.join(os.tmpdir(), 'jarvis voice ü'); fs.mkdirSync(dir, { recursive: true }); const store = new ModelStore(dir); let shown = -25, code = 1, t = Date.now(), h;
const need = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); tally.add(what.replace(/ in \d+ m?s$/, ''), ok ? 'ok' : 'failed'); if (!ok) throw new Error(what); };
try {
  await store.ensure(['browser', 'moonshine-tiny', 'piper-cori'], (p) => { if (p - shown >= 25) { shown = p; console.log(`  ${Math.round(p)}%`); } }); need(store.has('piper-cori'), `voice files in ${Math.round((Date.now() - t) / 1000)} s`);
  h = new EngineHost('moonshine-tiny', 'piper-cori', (id) => store.folder(id)); t = Date.now(); await h.load(); need(true, `engines loaded in ${Date.now() - t} ms`);
  const words = 'The meeting starts at nine in the morning.', a = await h.tts.speak(words, { voice: 'cori', speed: 1 }); need(a.samples.length > a.rate, `spoke ${(a.samples.length / a.rate).toFixed(1)} s`);
  const pcm = new Float32Array(Math.floor((a.samples.length * 16000) / a.rate)); for (let i = 0; i < pcm.length; i++) pcm[i] = a.samples[Math.floor((i * a.rate) / 16000)]; t = Date.now(); const heard = await h.stt.transcribe(pcm); need(isEcho(heard, words), `heard "${heard}" in ${Date.now() - t} ms`);
  console.log(`speed: ${(await h.measure('cori')).toFixed(2)} s of work per second of speech`); code = 0;
} catch (e) { console.error(hide(String(e?.stack ?? e))); if (!tally.failed) tally.add('the script itself', 'failed', hide(String(e?.message ?? e)).split('\n')[0]); } finally { h?.close(); }
if (!process.env.CI && !process.env.JARVIS_MODELS) tally.notes.push(`the voice files (about 125 MB) stay in ${hide(dir)} so that the next run need not download them: delete that folder when you do not want them`);
tally.print(); process.exit(code);
