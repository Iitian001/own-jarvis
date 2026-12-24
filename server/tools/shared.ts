import type { ModuleContext } from '../core/module.ts';
import type { Calendars } from './calendar.ts';
import type { Heavy } from './heavy.ts';
import type { Home } from './home.ts';
import type { Places } from './places.ts';

/** What the tools part lends to the schedule part (same owner). One set per running app. */
export type Lent = { cals: Calendars; heavy: Heavy; home: Home; places: Places };
const by = new WeakMap<object, Lent>();
export const shareTools = Object.assign((ctx: ModuleContext, l: Lent): void => { by.set(ctx.db, l); }, { get: (ctx: ModuleContext): Lent => { const l = by.get(ctx.db); if (!l) throw new Error('The tools part is not running.'); return l; } });
