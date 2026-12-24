/** Runs one small model off the main thread, so the page stays smooth: either "Hey Jarvis" or "has the owner finished?". */
import * as ort from 'onnxruntime-web/wasm';
import { WakeWordModel, env as wakeEnv } from '@livekit/wakeword/web';
import { ORT } from './ort-files.ts';
import { smartTurnFeatures } from './smart-turn-features.ts';

export type SpeechJob = { id: number } & ({ do: 'load'; what: 'wake' | 'turn'; model: ArrayBuffer } | { do: 'wake'; frame: Float32Array } | { do: 'turn'; audio: Float32Array });
export type SpeechAnswer = { id: number; p?: number; error?: string };
const post = (m: SpeechAnswer) => (self as unknown as { postMessage(m: SpeechAnswer): void }).postMessage(m);
let turn: ort.InferenceSession, wake: WakeWordModel;
const finished = async (audio: Float32Array): Promise<number> => { const out = await turn.run({ [turn.inputNames[0]!]: new ort.Tensor('float32', smartTurnFeatures(audio), [1, 80, 800]) }); return (out[turn.outputNames[0]!]!.data as Float32Array)[0]!; };
const run = async (m: SpeechJob): Promise<number | undefined> => {
  if (m.do === 'load' && m.what === 'wake') { wakeEnv.wasm.wasmPaths = ORT; wakeEnv.wasm.numThreads = 1; wake = new WakeWordModel({ sampleRate: 16000 }); await wake.loadModel(m.model, 'hey_jarvis'); return; }
  if (m.do === 'load') { ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1; turn = await ort.InferenceSession.create(new Uint8Array(m.model), { executionProviders: ['wasm'] }); await finished(new Float32Array(16000)); return; }
  if (m.do === 'wake') return Object.values(await wake.predict(m.frame))[0] ?? 0;
  return finished(m.audio);
};
let chain: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent<SpeechJob>) => { chain = chain.then(async () => { try { const p = await run(e.data); post({ id: e.data.id, ...(p === undefined ? {} : { p }) }); } catch (err) { post({ id: e.data.id, error: err instanceof Error ? err.message : String(err) }); } }); };
