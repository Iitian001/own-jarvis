/** Sounds and the light pulses of the core. Every one answers a real event. */
import type { JarvisCore } from '../core/core.ts';
import { inApp, notice } from './app.ts';
import { onBeat, store, themeNow, useStore } from './store.ts';
import { Sound, type Cue } from './sound.ts';
import { placeOf } from './thoughts.ts';

let sound: Sound | null = null, ctx: AudioContext | null = null;
export function cue(c: Cue): void {
  const s = store(); if (!s.settings?.look.sounds || !navigator.userActivation?.hasBeenActive) return;
  if (s.voice?.state === 'speaking' && !['attention', 'approve', 'deny', 'error'].includes(c)) return; // never talk over the voice
  if (!sound) { ctx = new AudioContext(); sound = new Sound(ctx, themeNow(s)); } if (ctx!.state === 'suspended') void ctx!.resume(); sound.theme = themeNow(s); sound.play(c);
}
export function feel(core: () => JarvisCore | null): () => void {
  const agents = new Set<string>();
  const offBeat = onBeat((e) => {
    const c = core();
    switch (e.type) {
      case 'chat.message': if (e.message.role === 'user') { cue('send'); c?.pulse(1, -1); } break;
      case 'tool.start': c?.think(placeOf(e.name)); break;
      case 'tool.end': c?.pulse(.7, -1, e.ok ? 'accent' : 'attn'); cue(e.ok ? 'tick' : e.refused === 'owner' ? 'deny' : 'error'); break;
      case 'approval.request': cue('attention'); break;
      case 'approval.resolved': if (e.status === 'approved' || e.status === 'used') { cue('approve'); c?.pulse(1, 1); } else if (e.status === 'denied') cue('deny'); break;
      case 'agent': if (e.agent.state === 'running' && !agents.has(e.agent.id)) { agents.add(e.agent.id); cue('spawn'); } break;
      case 'mission': if (e.mission.state === 'done') { cue('done'); c?.pulse(1, -1); } else if (e.mission.state === 'failed') cue('error'); break;
      case 'turn.end': if (e.reason === 'error') cue('error'); else if (document.hidden || (e.totalMs ?? 0) > 8000) cue('done'); break;
      case 'memory.changed': if (e.action === 'saved') c?.pulse(.6, -1, 'alt'); break;
      case 'reminder': cue('attention'); c?.pulse(1, -1, 'attn'); break;
      default: break;
    }
  });
  const offStore = useStore.subscribe((s, o) => {
    if (s.voice?.state !== o.voice?.state) { if (s.voice?.state === 'listening') cue('listen'); else if (o.voice?.state === 'hearing') cue('release'); }
    if (s.safety.mode === 'auto' && o.safety.mode !== 'auto' && o.everOpen) cue('autonomy');
  });
  return () => { offBeat(); offStore(); };
}
/** A Windows notification when something needs the owner and this page is not in front. Only if the owner allowed it; the Jarvis program always shows it. */
export function notices(): () => void {
  const show = (title: string, body: string) => { if (inApp) { if (document.hidden || !document.hasFocus()) notice(title, body); } else if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { const n = new Notification(title, { body, tag: title }); n.onclick = () => { window.focus(); n.close(); }; } };
  return onBeat((e) => { if (e.type === 'approval.request') show('Jarvis needs your OK', e.approval.title); else if (e.type === 'reminder') show(e.title, e.text); else if (e.type === 'mission' && e.mission.state === 'done') show('A mission is finished', e.mission.goal); });
}
