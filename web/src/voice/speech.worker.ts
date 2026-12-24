/** Runs one small model off the main thread, so the page stays smooth: either "Hey Jarvis" or "has the owner finished?". */
import * as ort from 'onnxruntime-web/wasm';
import { WakeWordModel, env as wakeEnv } from '@livekit/wakeword/web';
import { smartTurnFeatures } from './smart-turn-features.ts';

export type SpeechJob = { id: number } & ({ do: 'load'; what: 'wake' | 'turn'; files: string } | { do: 'wake'; frame: Float32Array } | { do: 'turn'; audio: Float32Array });
export type SpeechAnswer = { id: number; p?: number; error?: string };
const post = (m: SpeechAnswer) => (self as unknown as { postMessage(m: SpeechAnswer): void }).postMessage(m);
let turn: ort.InferenceSession, wake: WakeWordModel;
const finished = async (audio: Float32Array): Promise<number> => { const out = await turn.run({ [turn.inputNames[0]!]: new ort.Tensor('float32', smartTurnFeatures(audio), [1, 80, 800]) }); return (out[turn.outputNames[0]!]!.data as Float32Array)[0]!; };
const run = async (m: SpeechJob): Promise<number | undefined> => {
  if (m.do === 'load' && m.what === 'wake') { wakeEnv.wasm.wasmPaths = m.files; wakeEnv.wasm.numThreads = 1; wake = await WakeWordModel.create([m.files + 'hey_jarvis.onnx'], { sampleRate: 16000 }); return; }
  if (m.do === 'load') { ort.env.wasm.wasmPaths = m.files; ort.env.wasm.numThreads = 1; turn = await ort.InferenceSession.create(m.files + 'smart-turn-v3.2-cpu.onnx', { executionProviders: ['wasm'] }); await finished(new Float32Array(16000)); return; }
  if (m.do === 'wake') return Object.values(await wake.predict(m.frame))[0] ?? 0;
  return finished(m.audio);
};
let chain: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent<SpeechJob>) => { chain = chain.then(async () => { try { const p = await run(e.data); post({ id: e.data.id, ...(p === undefined ? {} : { p }) }); } catch (err) { post({ id: e.data.id, error: err instanceof Error ? err.message : String(err) }); } }); };
