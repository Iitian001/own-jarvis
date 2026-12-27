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
  /** Which conversation spoken words go to. Without it: the one used last. */
  useConversation?(id: string, incognito?: boolean): void;
  dispose(): void;
}
/** Server -> the page that is listening. What the voice loop decided about the last words or the current reply. */
export type VoiceTurn =
  | { do: 'heard'; action: 'command' | 'awake' | 'stop' | 'echo' | 'nod' | 'no-wake' | 'empty' | 'answer'; /** only when the words were meant for Jarvis */ text?: string; sttMs: number }
  /** false alarm: carry on from the same sample */
  | { do: 'resume'; id: string }
  | { do: 'cancel'; id: string; why: string }
  /** no more sentences will come for this reply */
  | { do: 'done'; id: string }
  /** the next words need no wake word for this long */
  | { do: 'listen'; ms: number }
  /** the owner said yes or no to a question; the page passes it on as its own answer (via: voice) */
  | { do: 'answer'; approvalId: string; yes: boolean }
  | { do: 'stop-all' } | { do: 'mute' } | { do: 'taken' } | { do: 'ready' }
  | { do: 'error'; message: string };
/** The listening page -> server ("voice.page"). `from`/`to` are mic frame numbers (the tag on the mic channel). */
export type VoicePageMessage = { type: 'voice.page' } & (
  | { do: 'hearing'; from: number } | { do: 'lull'; from: number; to: number } | /** the melody says that the sentence ended at this short quiet */ { do: 'over'; from: number; to: number } | { do: 'wake' }
  | { do: 'segment'; from: number; to: number; acoustic: boolean; playedMs: number; over: boolean; /** same `to` as the last lull when nothing was said since */ lull?: number }
  | { do: 'endTurn' } | { do: 'paused'; playedMs: number } | { do: 'finished'; id: string } | /** sentence `n` was played to its end */ { do: 'said'; id: string; n: number } | { do: 'stop'; playedMs: number }
  | { do: 'mic'; echoCancelled: boolean } | { do: 'listen' } | { do: 'state'; state: VoiceState } | { do: 'conversation'; id: string; incognito?: boolean });
/** Handed to createVoice by the UI. */
export interface VoiceLink {
  send(msg: unknown): void;
  sendBinary(channel: number, data: ArrayBuffer | Uint8Array, tag?: number): void;
  on<T extends import('./ws.ts').ServerEvent['type']>(type: T, fn: (e: Extract<import('./ws.ts').ServerEvent, { type: T }>) => void): () => void;
  onBinary(channel: number, fn: (data: Uint8Array, tag: number) => void): () => void;
}
