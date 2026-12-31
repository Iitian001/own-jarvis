/** What the voice loop needs from any speech engine, and the shared engine types. */
export interface Stt { id: string; transcribe(pcm16k: Float32Array): Promise<string> }
export type Speech = { samples: Float32Array; rate: number };
export interface Tts { id: string; speak(text: string, o: SpeakOptions, signal?: AbortSignal): Promise<Speech> }
export type SpeakOptions = { voice: string; speed: number };
export type SttId = 'moonshine-base' | 'moonshine-tiny' | 'parakeet-v3';
export type TtsId = 'kokoro' | 'piper-cori';

/** Kokoro speaker numbers. "jarvis" is our own blend of two stock voices, not any person. */
export const KOKORO: Record<string, number> = { jarvis: 0, bm_george: 26, bm_lewis: 27, bm_daniel: 24, bm_fable: 25, bf_emma: 21, bf_isabella: 22 };
export const BLEND: [string, number][] = [['bm_george', 0.6], ['bm_lewis', 0.4]];
export const VOICES: { id: string; label: string; engine: TtsId }[] = [
  { id: 'jarvis', label: 'Jarvis (British, our own blend)', engine: 'kokoro' }, { id: 'bm_george', label: 'George (British)', engine: 'kokoro' }, { id: 'bm_lewis', label: 'Lewis (British)', engine: 'kokoro' },
  { id: 'bm_daniel', label: 'Daniel (British)', engine: 'kokoro' }, { id: 'bm_fable', label: 'Fable (British)', engine: 'kokoro' }, { id: 'bf_emma', label: 'Emma (British)', engine: 'kokoro' },
  { id: 'bf_isabella', label: 'Isabella (British)', engine: 'kokoro' }, { id: 'cori', label: 'Cori (British, light and quick)', engine: 'piper-cori' }];
export const HEARING: { id: SttId; label: string }[] = [{ id: 'moonshine-tiny', label: 'Light and quick (English)' }, { id: 'moonshine-base', label: 'Standard (English)' }, { id: 'parakeet-v3', label: 'Best hearing (English and 24 other European languages, best in noise, needs 16 GB of memory)' }];

/** Reports a failure and passes it on. */
export const noted = (stt: Stt, onFail: (e: unknown) => void): Stt => ({ id: stt.id, transcribe: async (p) => { try { return await stt.transcribe(p); } catch (e) { onFail(e); throw e; } } });
/** Use `main`, and the local engine when the network or the key fails. */
export const ttsFallback = (main: Tts, local: Tts, onFail: (e: unknown) => void): Tts => ({ id: main.id, speak: async (t, o, s) => { try { return await main.speak(t, o, s); } catch (e) { if (s?.aborted) throw e; onFail(e); return local.speak(t, o, s); } } });
/** Short stock phrases come back instantly the second time. */
export function cached(t: Tts, max = 64): Tts {
  const m = new Map<string, Speech>();
  return { id: t.id, speak: async (text, o, signal) => { const k = `${o.voice}|${o.speed}|${text}`, hit = m.get(k); if (hit) return hit; const r = await t.speak(text, o, signal); if (text.length <= 40) { if (m.size >= max) m.delete(m.keys().next().value!); m.set(k, r); } return r; } };
}
