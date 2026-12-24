/** Runs the native speech engines in a process of its own, so a crash or a long load never touches the rest of Jarvis. */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { BLEND, KOKORO, type SttId, type TtsId } from './engines.ts';
import { britishPhonemes } from './phonemize.ts';

export type ChildRequest = { id: number } & (
  | { op: 'load-stt'; engine: SttId; dir: string } | { op: 'load-tts'; engine: TtsId; dir: string }
  | { op: 'stt'; pcm: Float32Array } | { op: 'tts'; text: string; voice: string; speed: number } | { op: 'cancel' });
export type ChildReply = { id: number; ok: true; text?: string; samples?: Float32Array; rate?: number } | { id: number; ok: false; error: string };

type Recognizer = { createStream(): { acceptWaveform(a: { samples: Float32Array; sampleRate: number }): void }; decodeAsync(s: unknown): Promise<{ text: string }> };
type Synth = { sampleRate: number; generateAsync(o: object): Promise<{ samples: Float32Array }> };
type Sherpa = { OfflineRecognizer: { createAsync(c: object): Promise<Recognizer> }; OfflineTts: { createAsync(c: object): Promise<Synth> }; GenerationConfig: new (o: object) => object };
const so = createRequire(import.meta.url)('sherpa-onnx-node') as Sherpa;
const threads = Math.max(1, Math.min(4, availableParallelism() - 1));
let rec: Recognizer | undefined, tts: Synth | undefined, kokoro = false; const cancelled = new Set<number>();

function voicesFile(d: string): string {
  const src = path.join(d, 'voices.bin'), out = path.join(d, 'voices-jarvis.bin'); if (fs.statSync(out, { throwIfNoEntry: false })?.size === fs.statSync(src).size) return out;
  const b = fs.readFileSync(src), v = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = 510 * 256;
  for (let i = 0; i < n; i++) v[i] = BLEND.reduce((s, [name, w]) => s + w * v[KOKORO[name]! * n + i]!, 0); // slot 0 replaced
  fs.writeFileSync(out + '.part', Buffer.from(v.buffer)); fs.renameSync(out + '.part', out); return out;
}
async function run(m: ChildRequest): Promise<Omit<Extract<ChildReply, { ok: true }>, 'id' | 'ok'>> {
  if (m.op === 'load-stt') {
    const d = m.dir, model = m.engine === 'parakeet-v3'
      ? { transducer: { encoder: path.join(d, 'encoder.int8.onnx'), decoder: path.join(d, 'decoder.int8.onnx'), joiner: path.join(d, 'joiner.int8.onnx') }, modelType: 'nemo_transducer' }
      : { moonshine: { encoder: path.join(d, 'encoder_model.ort'), mergedDecoder: path.join(d, 'decoder_model_merged.ort') } };
    rec = await so.OfflineRecognizer.createAsync({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { ...model, tokens: path.join(d, 'tokens.txt'), numThreads: threads, provider: 'cpu', debug: 0 } });
    await hear(new Float32Array(16000)); return {};
  }
  if (m.op === 'load-tts') {
    const d = m.dir; kokoro = m.engine === 'kokoro';
    const model = kokoro ? { kokoro: { model: path.join(d, 'model.onnx'), voices: voicesFile(d), tokens: path.join(d, 'tokens.txt'), lexicon: path.join(d, 'lexicon-gb-en.txt') } } : { vits: { model: path.join(d, 'model.onnx'), tokens: path.join(d, 'tokens.txt') } };
    tts = await so.OfflineTts.createAsync({ model: { ...model, numThreads: threads, provider: 'cpu' }, maxNumSentences: 1 });
    await say('Warming up.', 'jarvis', 1); return {};
  }
  if (m.op === 'stt') return { text: await hear(m.pcm) };
  if (m.op === 'tts') return say(m.text, m.voice, m.speed);
  return {};
}
async function hear(samples: Float32Array): Promise<string> { if (!rec) throw new Error('hearing is not loaded'); const s = rec.createStream(); s.acceptWaveform({ samples, sampleRate: 16000 }); return (await rec.decodeAsync(s)).text.trim(); }
async function say(text: string, voice: string, speed: number): Promise<{ samples: Float32Array; rate: number }> {
  if (!tts) throw new Error('the voice is not loaded'); const sid = kokoro ? (KOKORO[voice] ?? 0) : 0;
  const cp = [...(await britishPhonemes(text, kokoro))].map((c) => c.codePointAt(0)!);
  const a = await tts.generateAsync({ text, sid, speed, enableExternalBuffer: false, generationConfig: new so.GenerationConfig({ sid, speed, phonemeCodepoints: [cp] }) });
  return { samples: a.samples, rate: tts.sampleRate };
}
// Hearing and speaking each have their own queue: two at once of the same kind only slow each other down.
const queue: Record<string, Promise<unknown>> = {};
process.on('message', (m: ChildRequest) => {
  if (m.op === 'cancel') { cancelled.add(m.id); return; }
  const lane = m.op.includes('stt') ? 'stt' : 'tts';
  queue[lane] = (queue[lane] ?? Promise.resolve()).then(async () => {
    let r: ChildReply; if (cancelled.delete(m.id)) r = { id: m.id, ok: false, error: 'cancelled' };
    else try { r = { id: m.id, ok: true, ...(await run(m)) }; } catch (e) { r = { id: m.id, ok: false, error: e instanceof Error ? e.message : String(e) }; }
    cancelled.delete(m.id); process.send?.(r);
  });
});
process.on('disconnect', () => process.exit(0));
process.send?.({ id: 0, ok: true } satisfies ChildReply);
