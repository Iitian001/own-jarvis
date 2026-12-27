/**
 * The player of the video in front, worked with its own keys: f for full screen, m for its sound, j and l for ten seconds back and ahead, 0 for its beginning.
 * These letters mean that only on a YouTube video page, so the real address is looked at first. A key that switches something is never
 * pressed blind: the names of the player's own buttons tell how it stands now, and afterwards whether the key did its work. Those names
 * are compared with fixed words and nothing else is done with them. Elsewhere: F11 for a browser, the window itself for other programs,
 * the laptop's own sound. Skipping has no other meaning, and says so.
 */
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { norm, VIDEO } from '../screen/review.ts';
import { BROWSERS, Refused, Replan, sleep, type Step } from '../screen/types.ts';
import type { PlayerAct } from './everyday.ts';
import { page } from './web.ts';
import { barOf, bars, type Bar } from './any-player.ts';

type Deps = { control: ScreenControl; signal: AbortSignal; /** one screen step, through review and the gate like every other */ step(s: Step): Promise<unknown>; tool(name: string, input: unknown): Promise<{ ok: boolean; text: string }> };
const FIELD = /^(edit|combo|combobox|textbox|searchbox|spinner)\b/, is = (role: string, what: string): boolean => role.split(' ')[0] === what;
/** Two buttons of the player, by what they would do next. Both or none: it does not say. */
const either = (l: Look, on: RegExp, off: RegExp): boolean | undefined => { const b = page(l).all.filter((c) => is(c.role, 'button')).map((c) => norm(c.name)), a = b.some((n) => on.test(n)), z = b.some((n) => off.test(n)); return a === z ? undefined : a; };
const full = (l: Look): boolean | undefined => either(l, /^exit full ?screen\b/i, /^full ?screen\b/i), muted = (l: Look): boolean | undefined => either(l, /^unmute\b/i, /^mute\b/i);
/** Seconds from the start, where the page tells them as a plain number. */
const spot = (l: Look): number | undefined => { const v = page(l).all.find((c) => is(c.role, 'slider') && /^seek\b/i.test(norm(c.name)))?.value?.trim(); return v && /^\d+(\.\d+)?$/.test(v) ? +v : undefined; };

export async function player(d: Deps, a: PlayerAct): Promise<string> {
  const look = (): Promise<Look> => d.control.look('desktop', { signal: d.signal, bare: true }), l = await look();
  const until = async (ok: (l: Look) => boolean | Promise<boolean>, ms = 3000): Promise<boolean> => { for (const end = Date.now() + ms; ; await sleep(120, d.signal)) { if (await ok(await look())) return true; if (Date.now() > end) return false; await d.control.clear(d.signal); } };
  // A page that just opened still changes its title, and a key is refused then ("the target changed"). That try pressed nothing, so it is tried again, judged anew each time.
  const key = async (chord: string): Promise<void> => { for (let n = 0; ; n++) try { await d.step({ do: 'keys', chord }); return; } catch (e) { if (!(e instanceof Replan) || n > 4 || !/^The target changed/.test(e.message)) throw e; await sleep(150, d.signal); } };
  if (!VIDEO.test(l.url ?? '')) {
    const other = bars(l), bar = other.length === 1 ? other[0] : undefined; if (other.length > 1) throw new Refused('now', 'I see several players on this page, so I pressed nothing. Click on the video you mean.');
    if (bar) { // another site: its own buttons, no keys
      const press = async (c: Control): Promise<void> => { for (let n = 0; ; n++) try { await d.step({ do: 'press', at: { ref: c.ref }, is: { name: c.name } }); return; } catch (e) { if (!(e instanceof Replan) || n > 2) throw e; await sleep(150, d.signal); } };
      if (a.what === 'full' || a.what === 'window') { const want = a.what === 'full'; if (!bar.full === !bar.window) throw new Refused('now', 'I cannot see how the full screen button of this player stands, so I pressed nothing.'); if (!!bar.window === want) return want ? 'The video is in full screen already.' : 'The video is not in full screen.';
        if (want) await press(bar.full!); else await key('esc'); if (!(await until((x) => { const b = barOf(x); return want ? !!b?.window && !b.full : !!b?.full && !b.window; }))) throw new Refused('now', want ? 'I pressed the full screen button, but the video did not go to full screen.' : 'I pressed Esc, but the video is still in full screen.'); return want ? 'The video is in full screen.' : 'Left full screen.'; }
      if ((a.what === 'mute' || a.what === 'unmute') && !bar.mute !== !bar.unmute) { const want = a.what === 'mute'; if (!!bar.unmute === want) return want ? 'The video is muted already.' : 'The video is not muted.'; await press((want ? bar.mute : bar.unmute)!); if (!(await until((x) => { const b = barOf(x); return want ? !!b?.unmute : !!b?.mute; }))) throw new Refused('now', `I pressed the button for the sound, but the video is ${want ? 'not muted' : 'still muted'}.`); return want ? 'Muted the video.' : 'The video has its sound again.'; }
    }
    if (a.what === 'mute' || a.what === 'unmute') { const r = await d.tool('volume', { mute: a.what === 'mute' }); if (!r.ok) throw new Refused('now', r.text); return a.what === 'mute' ? 'Muted the laptop.' : 'The sound of the laptop is on again.'; }
    if (a.what === 'ahead' || a.what === 'back' || a.what === 'start') throw new Refused('now', a.what === 'start' ? 'I can go to the beginning only in a YouTube video, and none is in front.' : 'I can skip only in a YouTube video, and none is in front.');
    const want = a.what === 'full', front = async (): Promise<{ app: string; rect: number[] } | undefined> => { const w = await d.control.desktop.windows(); return w.windows.find((x) => x.hwnd === w.front); }, f = await front();
    if (!f || !BROWSERS.test(f.app)) { await d.step({ do: 'window', what: want ? 'max' : 'restore' }); return want ? 'Made the window as big as the screen.' : 'Made the window smaller again.'; }
    // The browser's own full screen has no tabs and no address line: the page begins where the window begins. F11 switches it, so how it stands is looked at first.
    const big = async (x: Look): Promise<boolean | undefined> => { const r = (await front())?.rect, at = page(x).at; return r && r.length >= 4 && at[2] < 1e9 ? Math.abs(at[1] - r[1]!) <= 4 && at[3] >= r[3]! - 8 : undefined; }, now = await big(l);
    if (now === undefined) throw new Refused('now', 'I cannot tell whether the browser is in full screen, so I pressed nothing. F11 switches it.'); if (now === want) return want ? 'The browser is in full screen already.' : 'The browser is not in full screen.';
    await key('f11'); if (!(await until(async (x) => (await big(x)) === want))) throw new Refused('now', want ? 'I pressed F11, but the browser did not go to full screen.' : 'I pressed F11, but the browser is still in full screen.');
    return want ? 'The browser is in full screen. Say "exit full screen" to leave it.' : 'Left full screen.';
  }
  // A letter that lands in a text field is written there. Review refuses that too; here the owner hears why, before anything is asked.
  if (l.controls.some((c) => c.focused && FIELD.test(c.role))) throw new Refused('now', 'The cursor is in a text field of this page, so a key would be written there. Click on the video, then ask me again.');
  if (a.what === 'full' || a.what === 'window') {
    const want = a.what === 'full', now = full(l); if (now === want) return want ? 'The video is in full screen already.' : 'The video is not in full screen.';
    if (now === undefined) throw new Refused('now', 'I cannot see the full screen button of the player on this page, so I pressed nothing.');
    await key(want ? 'f' : 'esc'); // Esc only ever leaves
    if (!(await until((x) => full(x) === want))) throw new Refused('now', want ? 'I pressed the key for full screen, but the video did not go to full screen.' : 'I pressed Esc, but the video is still in full screen.');
    return want ? 'The video is in full screen.' : 'Left full screen.';
  }
  if (a.what === 'mute' || a.what === 'unmute') {
    const want = a.what === 'mute', now = muted(l); if (now === undefined) throw new Refused('now', 'I cannot see the sound button of the player on this page, so I pressed nothing.');
    if (now === want && want) return 'The video is muted already.';
    if (now === want) { const r = await d.tool('volume', { mute: false }); if (!r.ok) throw new Refused('now', r.text); return 'The video was not muted. The sound of the laptop is on.'; }
    await key('m'); if (!(await until((x) => muted(x) === want))) throw new Refused('now', `I pressed the key for the sound, but the video is ${want ? 'not muted' : 'still muted'}.`);
    return want ? 'Muted the video.' : 'The video has its sound again.';
  }
  const n = a.times ?? 1, ahead = a.what === 'ahead', was = spot(l); if (!ahead && was !== undefined && was < 1) return 'The video is at its beginning already.'; // nothing can move, so no movement is claimed
  if (a.what === 'start') { await key('0'); if (was === undefined) return 'I pressed the key for the beginning of the video.'; if (!(await until((x) => { const s = spot(x); return s !== undefined && s < Math.min(was, 5); }, 2500))) throw new Refused('now', 'I pressed the key for the beginning, but I cannot see that the video moved.'); return 'The video starts again from the beginning.'; }
  for (let i = 0; i < n; i++) await key(ahead ? 'l' : 'j');
  const said = `${n * 10} seconds ${ahead ? 'ahead' : 'back'}`; if (was === undefined) return `I pressed the key for ${said}.`; // this page does not tell where the video is, so nothing more is claimed
  const moved = await until((x) => { const s = spot(x); return s !== undefined && (ahead ? s >= was + n * 10 - 2 : s <= Math.max(0, was - n * 10) + 5 && s < was); }, 2500);
  if (!moved) throw new Refused('now', `I pressed the key for ${said}, but I cannot see that the video moved.`); return ahead ? `Skipped ${said}.` : `Went ${said}.`;
}

/** "Pause" and "play" where the media keys of Windows found nothing: the button of the one player on the page in front. */
export async function playButton(d: Deps, what: 'play' | 'pause'): Promise<boolean> {
  const look = async (): Promise<Bar | undefined> => { const l = await d.control.look('desktop', { signal: d.signal, bare: true }).catch(() => undefined); return l?.url && !VIDEO.test(l.url) ? barOf(l) : undefined; }, b = await look(), c = b?.[what], over = what === 'play' ? 'pause' : 'play'; if (!b) return false; if (!c) return !!b[over];
  await d.step({ do: 'press', at: { ref: c.ref }, is: { name: c.name } }); for (const end = Date.now() + 2500; Date.now() < end; await sleep(120, d.signal)) { const n = await look(); if (n?.[over] && !n[what]) return true; } throw new Refused('now', `I pressed ${what === 'play' ? 'Play' : 'Pause'} on the page, but nothing changed.`);
}
