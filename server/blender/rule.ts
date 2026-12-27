/** Which orders with lines for Blender's console are our own tool, and not code that somebody wrote. The rule is the coordinator's decision of 27 Dec 2026, see docs/research/blender.md. */
import { buildOnly } from './build.ts';
import { render } from './lines.ts';
import type { Order } from './seat.ts';

/** Only the owner's own order, and only values that pass every check of lines.ts: a text comes out of them only through our own templates. Anything else stays kind "shell" and asks. */
export const ours = (o: Order, by: string): boolean => (by === 'model' && buildOnly(o)) /* a scene the model thought out: only new parts, light, camera and a picture (build.ts); the gate still asks when a web page or a mail is part of this work */ || by === 'owner' && !o.ask && o.moves.every((m) => { if (m.do !== 'line') return true; try { render(m.line, '000000000000'); return true; } catch { return false; } });
