/** Speech over an OpenAI-compatible /audio address (OpenAI, Groq, LocalAI, Speaches ...). Only used when the owner sets one. */
import { cached, type Speech, type Stt, type Tts } from './engines.ts';

export type AudioEndpoint = { baseURL: string; key?: string; model: string; voice?: string };
const url = (e: AudioEndpoint, p: string) => e.baseURL.replace(/\/+$/, '') + p;
const auth = (e: AudioEndpoint): Record<string, string> => (e.key ? { authorization: `Bearer ${e.key}` } : {});
// Redirects are refused: a key must never follow one to another place.
const ok = async (r: Response) => { if (!r.ok) throw new Error(`The audio service answered ${r.status}: ${(await r.text()).slice(0, 200)}`); return r; };

export const remoteStt = (e: AudioEndpoint): Stt => ({ id: e.model, transcribe: async (pcm) => {
  const f = new FormData(); f.set('file', new Blob([wav(pcm, 16000)], { type: 'audio/wav' }), 'speech.wav'); f.set('model', e.model); f.set('response_format', 'json');
  const r = await ok(await fetch(url(e, '/audio/transcriptions'), { method: 'POST', redirect: 'error', headers: auth(e), body: f, signal: AbortSignal.timeout(15_000) }));
  return String(((await r.json()) as { text?: unknown }).text ?? '').trim();
} });
export const remoteTts = (e: AudioEndpoint): Tts => cached({ id: e.model, speak: async (text, o, signal) => {
  const t = AbortSignal.timeout(15_000), r = await ok(await fetch(url(e, '/audio/speech'), { method: 'POST', redirect: 'error', headers: { ...auth(e), 'content-type': 'application/json' }, signal: signal ? AbortSignal.any([signal, t]) : t,
    body: JSON.stringify({ model: e.model, input: text, voice: e.voice || 'alloy', speed: o.speed, response_format: 'wav' }) }));
  return unwav(new Uint8Array(await r.arrayBuffer()));
} });

export function wav(f: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const b = Buffer.alloc(44 + f.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + f.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(f.length * 2, 40);
  for (let i = 0; i < f.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, f[i]!)) * 32767), 44 + i * 2); return new Uint8Array(b);
}
/** Accepts streamed WAVs too, whose sizes are 0 or 0xFFFFFFFF. */
export function unwav(b: Uint8Array): Speech {
  const v = new DataView(b.buffer, b.byteOffset, b.length), tag = (p: number) => String.fromCharCode(...b.subarray(p, p + 4)); let p = 12, rate = 24000, ch = 1;
  if (tag(0) !== 'RIFF') throw new Error('The audio service did not send a WAV file.');
  while (p + 8 <= b.length) {
    const id = tag(p), size = v.getUint32(p + 4, true);
    if (id === 'fmt ') { ch = v.getUint16(p + 10, true); rate = v.getUint32(p + 12, true); if (v.getUint16(p + 22, true) !== 16) throw new Error('The audio service sent a WAV we cannot play.'); }
    if (id === 'data') { const end = size ? Math.min(b.length, p + 8 + size) : b.length, n = Math.floor((end - p - 8) / 2 / ch), out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = v.getInt16(p + 8 + i * 2 * ch, true) / 32768; return { samples: out, rate }; }
    p += 8 + size + (size & 1);
  }
  throw new Error('The audio service sent an empty WAV.');
}
