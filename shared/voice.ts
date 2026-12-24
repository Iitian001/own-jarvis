export type VoiceState = 'off' | 'loading' | 'waiting' | 'listening' | 'hearing' | 'thinking' | 'speaking' | 'paused' | 'error';
export type VoicePart = 'wake' | 'vad' | 'turn' | 'stt' | 'tts';
export type VoiceStatus = {
  state: VoiceState; muted: boolean; /** which pieces are ready; a string is the plain reason it is not */
  parts: Partial<Record<VoicePart, 'ready' | 'downloading' | 'missing' | string>>;
  downloadPct?: number; error?: string;
};
export type Transcript = { utteranceId: string; text: string; final: boolean; /** ms since page load when speech ended */ endedAt?: number };
/** One sentence of speech. PCM follows on the TTS binary channel, tagged with `n`. */
export type SpeechItem = { id: string; n: number; turnId?: string; text: string; sampleRate: number };

/** What web/src/voice/index.ts exports as `createVoice(link)`. The UI only uses this. */
export interface VoiceControl {
  readonly status: VoiceStatus;
  /** Must be called from a click: browsers need one before using the microphone or speakers. */
  start(): Promise<void>;
  stop(): void;
  mute(on: boolean): void;
  /** Push to talk: start listening now without the wake word. */
  listenNow(): void;
  /** Stop speaking at once. */
  hush(): void;
  /** 32 values 0..1 from the live microphone or the live speech. Drives the core. */
  bands(): Float32Array;
  level(): number;
  onChange(fn: (s: VoiceStatus) => void): () => void;
  /** The sentence being spoken, for the big caption. Empty when silent. */
  onCaption(fn: (text: string, who: 'owner' | 'jarvis') => void): () => void;
  dispose(): void;
}
/** Handed to createVoice by the UI. */
export interface VoiceLink {
  send(msg: unknown): void;
  sendBinary(channel: number, data: ArrayBuffer | Uint8Array): void;
  on<T extends import('./ws.ts').ServerEvent['type']>(type: T, fn: (e: Extract<import('./ws.ts').ServerEvent, { type: T }>) => void): () => void;
  onBinary(channel: number, fn: (data: Uint8Array) => void): () => void;
}
