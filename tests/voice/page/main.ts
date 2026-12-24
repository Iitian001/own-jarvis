/** Smallest page that uses the real link and the real voice part. For the voice tests only. */
import { link, pair } from '../../../web/src/lib/link.ts';
import { loadVoice } from '../../../web/src/lib/voice-slot.ts';
await pair(); await new Promise<void>((ok) => { const off = link.on('hello', () => { off(); ok(); }); const early = loadVoice(link); link.connect(); Object.assign(window, { jarvisVoice: () => early }); });
document.title = 'ready';
