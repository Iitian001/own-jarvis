/** Makes a fake-microphone recording; a stock synthetic voice plays the owner. Usage: node --import tsx tests/voice/make-wav.ts out.wav 2 "Hey Jarvis, hello." 6 "Yes, please." */
import { writeFileSync } from 'node:fs';
import { EngineHost } from '../../server/voice/engine-host.ts';
import { ModelStore } from '../../server/voice/models.ts';
import { wav } from '../../server/voice/remote.ts';
const [out, ...rest] = process.argv.slice(2), store = new ModelStore(process.env.JARVIS_MODELS!), h = new EngineHost('moonshine-tiny', 'kokoro', (id) => store.folder(id)), parts: Float32Array[] = [], R = 24000; let seed = 1, at = 0;
for (let i = 0; i < rest.length; i += 2) { const a = await h.tts.speak(rest[i + 1]!, { voice: 'bf_emma', speed: 1 }); parts.push(new Float32Array(Number(rest[i]) * R), a.samples); at += Number(rest[i]); console.log(at.toFixed(1), rest[i + 1]); at += a.samples.length / R; }
parts.push(new Float32Array(4 * R)); const all = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let p = 0; for (const x of parts) { all.set(x, p); p += x.length; }
for (let i = 0; i < all.length; i++) { seed = (seed * 16807) % 2147483647; all[i] = all[i]! * 0.7 + (seed / 2147483647 - 0.5) * 0.002; } // a touch of room noise
const small = new Float32Array(Math.floor((all.length * 2) / 3)); for (let i = 0; i < small.length; i++) { const x = i * 1.5, k = Math.floor(x); small[i] = all[k]! + ((all[k + 1] ?? 0) - all[k]!) * (x - k); }
writeFileSync(out!, wav(small, 16000)); console.log('seconds', (all.length / R).toFixed(1)); h.close();
