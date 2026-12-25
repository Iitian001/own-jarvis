/** The page's side of talking: loads the voice part once, keeps its state in the store, and starts it from a real click. */
import type { VoiceControl, VoiceLink } from '../../../shared/index.ts';
import { inApp } from './app.ts';
import { link } from './link.ts';
import { fail, openConversation, setStore, store, useStore } from './store.ts';
import { loadVoice, voiceInstalled } from './voice-slot.ts';

let voice: VoiceControl | null = null, loading: Promise<VoiceControl | null> | null = null;
export const theVoice = (): VoiceControl | null => voice;
/** Spoken words belong to the conversation that is open. */
const voiceLink: VoiceLink = { send: (m) => { const x = m as { type?: string }; link.send(x?.type === 'chat.send' ? { ...x, conversationId: store().conversationId } : m); }, sendBinary: (c, d, tag) => link.sendBinary(c, d, tag), on: (t, f) => link.on(t, f), onBinary: (c, f) => link.onBinary(c, f) };

export function ensureVoice(): Promise<VoiceControl | null> {
  return (loading ??= loadVoice(voiceLink).then((v) => {
    voice = v; setStore({ voiceHere: !!v }); if (!v) return null;
    v.useConversation?.(store().conversationId, store().incognito); useStore.subscribe((s, o) => { if (s.conversationId !== o.conversationId) v.useConversation?.(s.conversationId, s.incognito); }); setStore({ voice: v.status }); v.onChange((s) => setStore((x) => ({ voice: s, ...(s.state === 'listening' && x.voice?.state !== 'listening' ? { heard: null } : {}), ...(s.state === 'speaking' || x.caption?.who === 'owner' ? {} : { caption: null }) })));
    v.onCaption((text, who) => setStore({ caption: text ? { text, who } : null })); return v;
  }, (e: unknown) => { loading = null; setStore({ voiceHere: false }); throw e; }));
}
/** The microphone button. Off: turn on and listen. Waiting for the wake word: listen now. Speaking: be quiet. Listening: turn off. */
export async function micButton(tell?: (why: string) => void): Promise<void> {
  try {
    const v = await ensureVoice(); if (!v) return tell?.('The voice part is not here.'); const s = v.status.state;
    if (s === 'speaking') return v.hush(); if (s === 'listening' || s === 'hearing') return v.stop(); if (s === 'loading') return tell?.('The voice is still loading. Try again in a moment.');
    if (s === 'off' || s === 'error') await v.start(); if (v.status.state !== 'off' && v.status.state !== 'error') { if (v.status.muted) v.mute(false); v.listenNow(); }
  } catch (e) { const x = explain(e); fail(x); tell?.(x.message); }
}
/** The microphone key of the command bar: the same as the button here, for the conversation of the bar. An old message that arrives after a break never opens the microphone. */
link.on('ui', (e) => { if (e.do !== 'talk' || !inApp || !e.value) return; const [id, at] = e.value.split(' '); if (!id || Date.now() - Number(at) > 10_000) return; if (id !== store().conversationId) openConversation(id); void micButton((text) => { link.send({ type: 'overlay.trouble', text: text.slice(0, 500) }); }); });
export async function voiceOn(): Promise<void> { try { const v = await ensureVoice(); if (v && (v.status.state === 'off' || v.status.state === 'error')) await v.start(); } catch (e) { fail(explain(e)); } }
export const voiceOff = (): void => voice?.stop();
const explain = (e: unknown): Error => { const n = (e as { name?: string })?.name; return n === 'NotAllowedError' ? new Error(inApp ? 'Windows blocked the microphone. Open Windows Settings, Privacy, Microphone, and allow desktop apps. Then try again.' : 'The browser blocked the microphone. Click the icon left of the address, allow the microphone, then try again.') : n === 'NotFoundError' ? new Error('No microphone was found on this computer.') : e instanceof Error ? e : new Error(String(e)); };
/** With "keep listening" on, voice starts at the first click: browsers allow sound only after one. In the Jarvis program it starts by itself, so "Hey Jarvis" works right after Windows starts. */
export function autoVoice(): () => void {
  if (!voiceInstalled) { setStore({ voiceHere: false }); return () => {}; } setStore({ voiceHere: true });
  if (inApp) { let done = false; const look = (s = store()) => { if (done || !s.settings) return; done = true; if (s.settings.voice.enabled && !voice) void voiceOn(); }, end = useStore.subscribe(look); look(); return end; }
  const f = () => { if (store().settings?.voice.enabled && !voice) void voiceOn(); off(); }, off = () => removeEventListener('pointerdown', f); addEventListener('pointerdown', f); return off;
}
