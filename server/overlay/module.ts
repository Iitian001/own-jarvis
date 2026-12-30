/** The other half of native/windows-app/src/top.rs: the command bar and the glass display on top of Windows. They come in through the same door as the page (session key first), and can do nothing a page cannot do. */
import * as z from 'zod';
import { barKeys, type OverlayStatus, type Settings } from '../../shared/index.ts';
import { defineModule } from '../core/module.ts';
import type { ApprovalDisplay, DisplayState, KeyQuestion } from '../core/approval-keys.ts';
import type { Conn } from '../core/ws.ts';
import { command } from '../fastlane/text.ts';

export type Wish = { do: 'show' } | { do: 'switch'; what: ('bar' | 'glass' | 'pal')[]; on: boolean } | { do: 'small' | 'big' } | { do: 'keys'; keys: string | undefined };
const BAR = '(?:the |my |your )?(?:command|jarvis) bar', GLASS = '(?:the |my |your )?(?:glass(?: display| overlay)?|overlay)';
const SHOW = new RegExp(`^(?:open|show|show me|bring up) ${BAR}$`), KEYS = new RegExp(`^(?:change|set|make) (?:the )?(?:shortcut|hotkey|keys?) (?:of|for) ${BAR} (?:to |into )?(.+)$|^(?:change|set|make) ${BAR} (?:shortcut|hotkey|keys?) (?:to |into )?(.+)$`);
const SWITCH = new RegExp(`^(?:(?:turn|switch) (on|off) (${BAR}|${GLASS})|(?:turn|switch) (${BAR}|${GLASS}) (on|off)|(hide|disable|enable|show) (${GLASS})|(disable|enable|hide) (${BAR}))$`);
const YOU = '(?:yourself|the (?:small|little|mini) (?:jarvis|brain|you)|the (?:character|desktop (?:brain|character|buddy)))', PAL = new RegExp(`^(?:(hide|show) ${YOU}|(?:turn|switch) (on|off) ${YOU}|(?:turn|switch) ${YOU} (on|off))$`);
const SMALL = /^(?:(?:go|get|be|become|stay|make yourself) (?:small|little|tiny|mini)|(?:minimi[sz]e|shrink)(?: yourself| jarvis)?|(?:close|hide|minimi[sz]e) (?:the |your )?(?:big|main|jarvis) window)$/, BIG = /^(?:(?:go|get|be|become|make yourself) (?:big|large)|(?:open|show)(?: me)? (?:the |your )?(?:big|main|jarvis|full) window)$/;
/** Whole sentences only. */
export function overlayWish(text: string): Wish | undefined {
  const t = command(text); if (SHOW.test(t)) return { do: 'show' };
  const k = KEYS.exec(t); if (k) return { do: 'keys', keys: barKeys((k[1] ?? k[2])!.replace(/\b(plus|and|then)\b/g, ' ').replace(/space ?bar/g, 'space').split(/[\s+]+/).filter(Boolean).join('+')) };
  if (SMALL.test(t)) return { do: 'small' }; if (BIG.test(t)) return { do: 'big' };
  const p = PAL.exec(t); if (p) return { do: 'switch', what: ['pal'], on: /^(on|show)$/.test((p[1] ?? p[2] ?? p[3])!) };
  const s = SWITCH.exec(t); if (!s) return undefined; const verb = s[1] ?? s[4] ?? s[5] ?? s[7]!, thing = s[2] ?? s[3] ?? s[6] ?? s[8]!;
  return { do: 'switch', what: [/ bar$/.test(thing) ? 'bar' : 'glass'], on: /^(on|enable|show)$/.test(verb) };
}

const AWAY = 'The command bar is part of the Jarvis window on Windows, and that is not running right now. Start it with "npm run app".', talk = z.string().min(1).max(100);
export default defineModule({
  id: 'overlay',
  register(ctx) {
    const here = new Map<Conn, boolean>(); /* connection -> the owner types there now */ const signs = new Set<Conn>(), eyed = new Set<() => void>(); let eyes = false; /* a version of jarvis.exe that can show that the camera is on */ let last = { keys: '', why: '' };
    const now = (): Settings['overlay'] => ctx.settings.get().overlay;
    const health = (): void => ctx.health.set({ part: 'overlay', label: 'Command bar', ...(!here.size ? { status: 'off', detail: 'Only in the Jarvis window on Windows.' } : !now().bar ? { status: 'off', detail: 'Switched off in Settings.' } : last.why ? { status: last.keys ? 'ok' : 'needs-setup', detail: last.why, fix: 'Settings, On top' } : { status: 'ok', detail: last.keys ? `${last.keys} opens it from anywhere.` : 'Starting.' }) });
    const eyesNow = (): void => { const n = signs.size > 0 && now().glass; if (n === eyes) return; eyes = n; for (const f of eyed) f(); };
    ctx.bus.on('settings', () => { eyesNow(); health(); });
    // Questions on the glass display: core/approval-keys.ts decides, this only carries the words of both sides.
    const says = new Map<Conn, DisplayState>(); let allowed: KeyQuestion | undefined, changed = (): void => {}, pressed: Parameters<ApprovalDisplay['listen']>[0] = () => {}; const which = { id: z.string().min(1).max(100), digest: z.string().length(64) };
    const keysMay = () => ({ type: 'overlay.keys' as const, id: allowed?.id ?? '', digest: allowed?.digest ?? '' });
    ctx.bindApprovalDisplay?.({
      showing: () => (here.size && now().glass ? [...here.keys()].map((c) => says.get(c) ?? 'nothing').at(-1) : undefined), changed: (fn) => { changed = fn; }, listen: (fn) => { pressed = fn; },
      allow: (q) => { allowed = q; ctx.ws.toAsides(keysMay()); }, more: (q) => ctx.ws.toAsides({ type: 'overlay.read', id: q.id, digest: q.digest }),
    });
    ctx.bus.on('settings', () => changed());
    ctx.ws.onCustom('overlay.ask', z.object({ type: z.literal('overlay.ask'), ...which, state: z.enum(['read', 'unread', 'failed']) }), (m, c) => { if (!here.has(c)) return; says.set(c, { id: m.id, digest: m.digest, state: m.state }); changed(); });
    ctx.ws.onCustom('overlay.key', z.object({ type: z.literal('overlay.key'), ...which, yes: z.boolean() }), (m, c) => { if (here.has(c)) pressed({ id: m.id, digest: m.digest, yes: m.yes }); });
    const show = (): { ok: boolean; why?: string } => { if (!here.size) return { ok: false, why: AWAY }; ctx.bus.emit({ type: 'overlay', do: 'bar' }); return { ok: true }; };
    ctx.ws.onCustom('overlay.here', z.object({ type: z.literal('overlay.here') }), (_, c) => { ctx.ws.aside(c); here.set(c, false); health(); c.send(keysMay()); changed(); });
    ctx.ws.onCustom('overlay.status', z.object({ type: z.literal('overlay.status'), keys: z.string().max(60), why: z.string().max(300), bar: z.boolean(), glass: z.boolean(), eyes: z.boolean().optional() }), (m, c) => { if (!here.has(c)) return; last = { keys: m.keys, why: m.why }; if (m.eyes && m.glass) signs.add(c); else signs.delete(c); eyesNow(); health(); });
    ctx.ws.onCustom('overlay.pal', z.object({ type: z.literal('overlay.pal'), on: z.boolean() }), (m, c) => { if (here.has(c)) ctx.settings.patch({ overlay: { pal: m.on } }); });
    ctx.ws.onCustom('overlay.typing', z.object({ type: z.literal('overlay.typing'), on: z.boolean() }), (m, c) => { if (here.has(c)) here.set(c, m.on); });
    ctx.ws.onCustom('overlay.open', z.object({ type: z.literal('overlay.open'), conversationId: talk }), (m, c) => { if (here.has(c)) ctx.bus.emit({ type: 'ui', do: 'open-conversation', value: m.conversationId }); });
    ctx.ws.onCustom('overlay.talk', z.object({ type: z.literal('overlay.talk'), conversationId: talk }), (m, c) => {
      if (!here.has(c)) return; if (!ctx.ws.pages) throw new Error('The Jarvis window is still loading. Try the microphone again in a moment.');
      ctx.bus.emit({ type: 'ui', do: 'talk', value: `${m.conversationId} ${Date.now()}` }); // the microphone belongs to the page in the Jarvis window
    });
    // The page says why the microphone of the bar did not start: its own message would stand in a window nobody looks at.
    ctx.ws.onCustom('overlay.trouble', z.object({ type: z.literal('overlay.trouble'), text: z.string().min(1).max(500) }), (m) => ctx.ws.toAsides({ type: 'error', message: m.text }));
    ctx.ws.onClose((c) => { says.delete(c); if (signs.delete(c)) eyesNow(); if (here.delete(c)) { changed(); if (!here.size) last = { keys: '', why: '' }; health(); } });
    ctx.http.route('GET /api/overlay', {}, (): OverlayStatus => ({ here: here.size > 0, ...last }));
    ctx.http.route('POST /api/overlay/show', {}, show);
    ctx.services.provide('overlay', {
      get typing() { for (const on of here.values()) if (on) return true; return false; },
      get eyes() { return eyes; }, onEyes: (fn) => void eyed.add(fn),
      heard(text) {
        const w = overlayWish(text); if (!w) return undefined;
        if (w.do === 'show') { const r = show(); return { ok: r.ok, say: r.why ?? 'Here it is.' }; }
        if (w.do === 'keys') { if (!w.keys) return { ok: false, say: 'I cannot use that shortcut. Take two of Ctrl, Alt, Shift and Windows and one more key, for example Ctrl Alt Space. Ctrl Alt J, Y and N are mine already.' }; ctx.settings.patch({ overlay: { keys: w.keys } }); return { ok: true, say: here.size ? `Done. ${w.keys} opens the command bar, if no other program uses it.` : `Saved: ${w.keys}. ${AWAY}` }; }
        if (w.do !== 'switch') { if (!here.size) return { ok: false, say: AWAY.replace('The command bar', 'That') }; if (w.do === 'small' && !now().pal) ctx.settings.patch({ overlay: { pal: true } }); ctx.bus.emit({ type: 'overlay', do: w.do }); return { ok: true, say: w.do === 'small' ? 'I am on your desktop.' : 'Here it is.' }; }
        if (w.what[0] === 'pal') { ctx.settings.patch({ overlay: { pal: w.on } }); return { ok: true, say: !w.on ? 'I am out of sight. Say "show yourself" and I come back.' : here.size ? 'Here I am.' : AWAY.replace('The command bar', 'The small Jarvis') }; }
        const name = w.what[0] === 'bar' ? 'command bar' : 'glass display'; ctx.settings.patch({ overlay: { [w.what[0]!]: w.on } }); return { ok: true, say: `The ${name} is ${w.on ? 'on' : 'off'}.${w.on && !here.size ? ` ${AWAY}` : ''}` };
      },
    });
  },
  start(ctx) { ctx.health.set({ part: 'overlay', label: 'Command bar', status: 'off', detail: 'Only in the Jarvis window on Windows.' }); },
});
