/** Small helpers used on both sides. No node or DOM imports here. */
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** Stable JSON: object keys sorted, so equal values always give the same text (used for approval hashes). */
export function canon(v: unknown): string {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}';
}

/** Removes characters that can hide or reorder text (zero-width, bidi, control). Newlines and tabs stay. */
export const visible = (s: string): string =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu, '');

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
