/**
 * "click X" waits about a second for a control of that name before it gives up. The pick starts during that wait, so that its time is not added to it. It only prepares: nothing is pressed here, and
 * before its answer counts, the window is looked at once more. Another window or page, or the control is gone: the pick is made again for what stands there now.
 */
import type { Control, Look } from '../../shared/index.ts';
import type { Act } from '../fastlane/grammar.ts';
import { sleep } from '../screen/types.ts';
export type Near = { look: Look; control: Control };
/** The step for a picked control, and what the owner hears. */
export const button = (c: Control): Act => ({ do: 'press', at: { ref: c.ref }, is: { name: c.name } }), took = (c: Control): string => `I took this as the button "${c.name.slice(0, 80)}".`;
/** A control that is there at once is pressed within this time, and then the model is never asked. */
const FIRST = 200;
export function early(look: (signal: AbortSignal) => Promise<Look | undefined>, choose: (l: Look, signal: AbortSignal) => Promise<Control | undefined>, signal: AbortSignal): { take(): Promise<Near | undefined>; stop(): void } {
  const ctl = new AbortController(), both = AbortSignal.any([signal, ctl.signal]), first = (async () => { await sleep(FIRST, both); const l = await look(both); return l && { l, c: await choose(l, both) }; })().catch(() => undefined);
  return {
    stop: () => ctl.abort(),
    async take() {
      const f = await first; signal.throwIfAborted(); const now = await look(signal); if (!now) return undefined;
      const same = !!f && now.windowId === f.l.windowId && now.app === f.l.app && now.title === f.l.title && now.url === f.l.url && (f.c ? now.controls.some((x) => x.ref === f.c!.ref && x.name === f.c!.name && x.role === f.c!.role) && now.controls.filter((x) => x.name === f.c!.name && x.role === f.c!.role).length === 1 : now.controls.length === f.l.controls.length), c = same ? f.c : await choose(now, signal); return c && { look: now, control: c };
    },
  };
}
