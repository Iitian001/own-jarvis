import type { VoiceControl, VoiceLink } from '../../../shared/index.ts';
/** Loads web/src/voice/index.ts (export function createVoice(link: VoiceLink): VoiceControl) only when wanted. Null when that part is not installed. */
const found = import.meta.glob<{ createVoice: (link: VoiceLink) => VoiceControl | Promise<VoiceControl> }>('../voice/index.ts');
export const voiceInstalled = Object.keys(found).length > 0;
export async function loadVoice(link: VoiceLink): Promise<VoiceControl | null> { const f = Object.values(found)[0]; return f ? (await f()).createVoice(link) : null; }
