import type { Effort } from '../../shared/index.ts';
import type { Quirk } from './wire.ts';

export const EFFORTS: Effort[] = ['none', 'low', 'medium', 'high'];

/** Read the efforts a live model listed. Unknown shapes are ignored. */
export function parseEfforts(m: Record<string, unknown>): Effort[] | undefined {
  const raw = m.supported_reasoning_efforts ?? m.supportedReasoningEfforts ?? m.reasoning_efforts ?? m.efforts;
  if (!Array.isArray(raw) || !raw.length) return undefined;
  const out: Effort[] = [];
  for (const x of raw) {
    const o = x && typeof x === 'object' ? x as { reasoningEffort?: string; effort?: string; id?: string } : undefined;
    const s = String(typeof x === 'string' ? x : o?.reasoningEffort ?? o?.effort ?? o?.id ?? '').toLowerCase();
    const e: Effort | undefined = s === 'none' || s === 'low' || s === 'medium' || s === 'high' ? s : s === 'minimal' || s === 'min' ? 'low' : undefined;
    if (e && !out.includes(e)) out.push(e);
  }
  return out.length ? out : undefined;
}

/** Lowest effort this model accepts. Spoken turns use this. Unknown models try none; a later refusal is remembered as a quirk. */
export function lowestEffort(accepted?: readonly Effort[], quirks?: ReadonlySet<Quirk>): Effort {
  if (accepted?.length) { for (const e of EFFORTS) if (accepted.includes(e)) return e; }
  if (quirks?.has('no-effort')) return 'low';
  if (quirks?.has('no-none')) return 'low';
  return 'none';
}
